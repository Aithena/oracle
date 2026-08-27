import type { Database } from "../db/Database";
import { insertArticle } from "../db/articles";
import {
  insertCollectorRun,
  updateCollectorRun,
} from "../db/collectorRuns";
import {
  getSourceState,
  markSourceDegraded,
  upsertSourceState,
} from "../db/sourceState";
import type { AppConfig } from "../config";
import type { Logger } from "../utils/logger";
import type { DataSourceAdapter, NormalizedDocument } from "./base/DataSourceAdapter";
import { GdeltAdapter } from "./gdelt/GdeltAdapter";
import {
  isDuplicateDocument,
  rememberInBatch,
  type StorySignals,
} from "../processors/dedup/dedup";
import {
  filterDocument,
  shouldEnqueueForAi,
  type FilterDecision,
} from "../processors/filter/filterDocument";
import { selectTopKIndexes } from "../processors/filter/preScore";
import { GDELT_SOURCE_IDS } from "./schedule";

export interface CollectorRunStats {
  runId: string;
  source: string;
  startedAt: string;
  finishedAt: string;
  fetched: number;
  normalized: number;
  duplicates: number;
  filtered: number;
  saved: number;
  aiPending: number;
  aiCandidates: number;
  aiCapDropped: number;
  errors: number;
  durationMs: number;
  cursorBefore: string | null;
  cursorAfter: string | null;
  status: "ok" | "degraded" | "error" | "running";
  errorMessage?: string;
}

export interface RunCollectorOptions {
  sourceId: string;
  fixture?: string;
  maxRecords?: number;
  runId?: string;
  /** Remaining AI-queue slots for this run (shared across GKG+Events in cron). */
  enqueueBudget?: number;
}

function createRunId(): string {
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createAdapterForSource(
  sourceId: string,
  config: AppConfig,
  logger: Logger
): DataSourceAdapter {
  if (sourceId === "gdelt_gkg") {
    return new GdeltAdapter("gkg", config.gdeltMode, logger);
  }
  if (sourceId === "gdelt_events") {
    return new GdeltAdapter("events", config.gdeltMode, logger);
  }
  throw new Error(`Unknown source: ${sourceId}`);
}

export async function runCollector(
  db: Database,
  config: AppConfig,
  logger: Logger,
  options: RunCollectorOptions
): Promise<CollectorRunStats> {
  const runId = options.runId ?? createRunId();
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const log = logger.child({ runId, source: options.sourceId });

  const adapter = createAdapterForSource(options.sourceId, config, log);
  const state = await getSourceState(db, options.sourceId);
  const cursorBefore = state?.last_cursor ?? null;

  const stats: CollectorRunStats = {
    runId,
    source: options.sourceId,
    startedAt,
    finishedAt: startedAt,
    fetched: 0,
    normalized: 0,
    duplicates: 0,
    filtered: 0,
    saved: 0,
    aiPending: 0,
    aiCandidates: 0,
    aiCapDropped: 0,
    errors: 0,
    durationMs: 0,
    cursorBefore,
    cursorAfter: cursorBefore,
    status: "running",
  };

  try {
    await insertCollectorRun(db, stats);
  } catch (error) {
    log.warn("collector.run_start_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    const rawDocs = await adapter.fetch({
      cursor: cursorBefore,
      maxRecords: options.maxRecords ?? 200,
      fixture: options.fixture,
    });
    stats.fetched = rawDocs.length;

    const batchSeen = {
      urls: new Set<string>(),
      hashes: new Set<string>(),
      stories: [] as StorySignals[],
    };

    const accepted: Array<{
      normalized: NormalizedDocument;
      decision: FilterDecision;
    }> = [];

    for (const raw of rawDocs) {
      try {
        const normalized = await adapter.normalize(raw);
        if (!normalized) {
          stats.filtered += 1;
          continue;
        }
        stats.normalized += 1;

        const dedup = await isDuplicateDocument(db, normalized, batchSeen);
        if (dedup.duplicate) {
          stats.duplicates += 1;
          continue;
        }

        const decision = filterDocument(normalized);
        if (!decision.accept) {
          stats.filtered += 1;
          continue;
        }
        if (decision.priority !== "high") {
          stats.filtered += 1;
        }

        accepted.push({ normalized, decision });
        rememberInBatch(batchSeen, normalized);
      } catch (error) {
        stats.errors += 1;
        log.warn("collector.record_error", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const cap = options.enqueueBudget ?? config.maxAiEnqueuePerRun;
    const eligibleIndexes = accepted
      .map((item, index) => (shouldEnqueueForAi(item.decision) ? index : -1))
      .filter((index) => index >= 0);
    stats.aiCandidates = eligibleIndexes.length;
    const enqueueIndexes = selectTopKIndexes(
      eligibleIndexes.map((index) => accepted[index]!),
      cap,
      (item) => item.decision.score
    );
    const enqueueSet = new Set(
      [...enqueueIndexes].map((rankIndex) => eligibleIndexes[rankIndex]!)
    );
    stats.aiCapDropped = Math.max(0, stats.aiCandidates - enqueueSet.size);

    for (let i = 0; i < accepted.length; i += 1) {
      const item = accepted[i]!;
      const eligible = shouldEnqueueForAi(item.decision);
      const enqueue = enqueueSet.has(i);
      const filterReason = enqueue
        ? item.decision.reason
        : eligible
          ? "ai_cap"
          : item.decision.reason;
      try {
        const { inserted } = await insertArticle(db, item.normalized, {
          aiStatus: enqueue ? "pending" : "skipped",
          aiPriority: enqueue
            ? item.decision.score
            : eligible
              ? item.decision.score
              : item.decision.priority === "low"
                ? -10
                : 0,
          preScore: item.decision.score,
          filterReason: filterReason ?? null,
        });
        if (inserted) {
          stats.saved += 1;
          if (enqueue) stats.aiPending += 1;
        } else {
          stats.duplicates += 1;
        }
      } catch (error) {
        stats.errors += 1;
        log.warn("collector.record_error", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const cursorAfter =
      adapter instanceof GdeltAdapter
        ? adapter.getLastCursorFromFetch() ?? cursorBefore
        : cursorBefore;

    // Only advance cursor on successful run (including zero new files).
    await upsertSourceState(db, {
      sourceId: options.sourceId,
      lastCursor: cursorAfter,
      lastSuccessAt: new Date().toISOString(),
      lastRecordCount: stats.saved,
      lastError: null,
      status: "healthy",
    });

    stats.cursorAfter = cursorAfter;
    stats.status = "ok";
    log.info("collector.completed", {
      fetched: stats.fetched,
      normalized: stats.normalized,
      duplicates: stats.duplicates,
      filtered: stats.filtered,
      saved: stats.saved,
      aiCandidates: stats.aiCandidates,
      aiEnqueued: stats.aiPending,
      aiCapDropped: stats.aiCapDropped,
      errors: stats.errors,
      cursorAfter,
    });
  } catch (error) {
    stats.errors += 1;
    stats.status = "error";
    stats.errorMessage =
      error instanceof Error ? error.message : String(error);
    await markSourceDegraded(db, options.sourceId, stats.errorMessage);
    // Do NOT advance cursor on failure — resume from cursorBefore next time.
    log.error("collector.failed", { error: stats.errorMessage });
  }

  stats.finishedAt = new Date().toISOString();
  stats.durationMs = Date.now() - startedMs;
  try {
    const updated = await updateCollectorRun(db, stats);
    if (updated === 0) {
      await insertCollectorRun(db, stats);
    }
  } catch (error) {
    log.warn("collector.run_history_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return stats;
}

export async function runAllGdeltCollectors(
  db: Database,
  config: AppConfig,
  logger: Logger,
  options: { fixture?: string; maxRecords?: number } = {}
): Promise<CollectorRunStats[]> {
  const results: CollectorRunStats[] = [];
  let remaining = config.maxAiEnqueuePerRun;
  for (const sourceId of GDELT_SOURCE_IDS) {
    const stats = await runCollector(db, config, logger, {
      sourceId,
      fixture: options.fixture,
      maxRecords: options.maxRecords,
      enqueueBudget: remaining,
    });
    remaining = Math.max(0, remaining - stats.aiPending);
    results.push(stats);
  }
  return results;
}
