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
import type { DataSourceAdapter } from "./base/DataSourceAdapter";
import { GdeltAdapter } from "./gdelt/GdeltAdapter";
import {
  isDuplicateDocument,
  rememberInBatch,
} from "../processors/dedup/dedup";
import { filterDocument, shouldEnqueueForAi } from "../processors/filter/filterDocument";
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
      titles: [] as string[],
    };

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

        const enqueue = shouldEnqueueForAi(decision);
        const { inserted } = await insertArticle(db, normalized, {
          aiStatus: enqueue ? "pending" : "skipped",
          aiPriority: enqueue ? 10 : decision.priority === "low" ? -10 : 0,
        });
        if (inserted) {
          stats.saved += 1;
          if (enqueue) stats.aiPending += 1;
          rememberInBatch(batchSeen, normalized);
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
  for (const sourceId of GDELT_SOURCE_IDS) {
    results.push(
      await runCollector(db, config, logger, {
        sourceId,
        fixture: options.fixture,
        maxRecords: options.maxRecords,
      })
    );
  }
  return results;
}
