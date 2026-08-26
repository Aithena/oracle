import type { Database } from "../../db/Database";
import {
  claimArticlesForProcessing,
  listPendingArticles,
  recordAiAttemptFailure,
  saveArticleAiResult,
  skipArticleAi,
} from "../../db/articles";
import { insertAiCall } from "../../db/aiCalls";
import type { AppConfig } from "../../config";
import type { Logger } from "../../utils/logger";
import { createAIProvider, loadAiSelection } from "../../ai/createAIProvider";
import type { AIProvider } from "../../ai/AIProvider";
import { articleToAiInput } from "../../ai/articleToAiInput";
import { AiProviderCallError } from "../../ai/AiProviderCallError";
import { buildAiMessages } from "../../ai/prompts";
import type { AICallMeta } from "../../ai/types";
import { AiValidationError } from "../../ai/validateAiResult";
import type { ArticleRow } from "../../db/types";
import {
  filterSignals,
  shouldEnqueueForAi,
} from "../filter/filterDocument";

export interface AiProcessStats {
  runId: string;
  startedAt: string;
  finishedAt: string;
  claimed: number;
  completed: number;
  failed: number;
  requeued: number;
  skipped: number;
  durationMs: number;
  provider: string;
  status: "ok" | "error";
  errorMessage?: string;
}

export interface RunAiProcessOptions {
  batchSize?: number;
  maxConcurrency?: number;
  runId?: string;
  provider?: AIProvider;
}

function createRunId(): string {
  return `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createCallId(): string {
  return `aicall_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function fallbackCallMeta(input: ReturnType<typeof articleToAiInput>): AICallMeta {
  return {
    model: null,
    messages: buildAiMessages(input),
    responseText: null,
    promptTokens: null,
    completionTokens: null,
    totalTokens: null,
    durationMs: 0,
    finishReason: null,
    httpStatus: null,
  };
}

async function mapPool(
  items: ArticleRow[],
  concurrency: number,
  worker: (item: ArticleRow) => Promise<void>
): Promise<void> {
  let next = 0;

  async function runWorker(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item !== undefined) {
        await worker(item);
      }
    }
  }

  const n = Math.min(concurrency, Math.max(items.length, 1));
  await Promise.all(Array.from({ length: n }, () => runWorker()));
}

/**
 * Process a batch of pending articles by queue priority.
 * Each claim counts as one attempt; after ai_max_attempts → failed library.
 */
export async function runAiProcess(
  db: Database,
  config: AppConfig,
  logger: Logger,
  options: RunAiProcessOptions = {}
): Promise<AiProcessStats> {
  const runId = options.runId ?? createRunId();
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const log = logger.child({ runId, component: "ai" });
  const batchSize = options.batchSize ?? config.aiBatchSize;
  const concurrency = options.maxConcurrency ?? config.maxAiConcurrency;

  const stats: AiProcessStats = {
    runId,
    startedAt,
    finishedAt: startedAt,
    claimed: 0,
    completed: 0,
    failed: 0,
    requeued: 0,
    skipped: 0,
    durationMs: 0,
    provider: config.aiProvider,
    status: "ok",
  };

  try {
    const selection = await loadAiSelection(db, config);
    const provider =
      options.provider ?? createAIProvider(config, log, selection);
    stats.provider = options.provider
      ? options.provider.name
      : `${provider.name}:${selection.model}`;

    const pending = await listPendingArticles(db, batchSize);
    if (pending.length === 0) {
      log.info("ai.queue.empty");
      stats.finishedAt = new Date().toISOString();
      stats.durationMs = Date.now() - startedMs;
      return stats;
    }

    const eligible: ArticleRow[] = [];
    for (const article of pending) {
      // Ingest already applied shouldEnqueueForAi using full GDELT
      // themes / Goldstein / CAMEO. Re-scoring with title+url only
      // falsely skips GKG rows whose title is "domain — THEME".
      if ((article.ai_priority ?? 0) >= 10) {
        eligible.push(article);
        continue;
      }
      const decision = filterSignals({
        title: article.title,
        url: article.url,
      });
      if (!shouldEnqueueForAi(decision)) {
        const skipped = await skipArticleAi(db, article.id);
        if (skipped) stats.skipped += 1;
        continue;
      }
      eligible.push(article);
    }

    if (eligible.length === 0) {
      log.info("ai.queue.no_high_value");
      stats.finishedAt = new Date().toISOString();
      stats.durationMs = Date.now() - startedMs;
      return stats;
    }

    const ids = eligible.map((a) => a.id);
    const claimedIds = await claimArticlesForProcessing(db, ids);
    stats.claimed = claimedIds.length;
    stats.skipped += eligible.length - claimedIds.length;

    const claimedSet = new Set(claimedIds);
    const toProcess = eligible.filter((a) => claimedSet.has(a.id));

    await mapPool(toProcess, concurrency, async (article) => {
      const input = articleToAiInput(article);
      const attempts = (article.ai_attempts ?? 0) + 1;
      const maxAttempts = article.ai_max_attempts ?? 3;
      const callStartedMs = Date.now();

      const persistCall = async (
        call: AICallMeta,
        status: "ok" | "error",
        errorMessage?: string
      ): Promise<void> => {
        const finishedAt = new Date().toISOString();
        const durationMs = call.durationMs || Date.now() - callStartedMs;
        try {
          await insertAiCall(db, {
            id: createCallId(),
            articleId: article.id,
            articleTitle: article.title,
            provider: provider.name,
            model: call.model,
            status,
            startedAt: new Date(Date.now() - durationMs).toISOString(),
            finishedAt,
            durationMs,
            promptTokens: call.promptTokens,
            completionTokens: call.completionTokens,
            totalTokens: call.totalTokens,
            messages: call.messages,
            responseText: call.responseText,
            errorMessage: errorMessage ?? null,
            processRunId: runId,
            httpStatus: call.httpStatus,
            finishReason: call.finishReason,
          });
        } catch (logError) {
          log.warn("ai.call.persist_failed", {
            articleId: article.id,
            error:
              logError instanceof Error ? logError.message : String(logError),
          });
        }
      };

      try {
        const outcome = await provider.summarize(input);
        await saveArticleAiResult(db, article.id, outcome.result);
        await persistCall(outcome.call, "ok");
        stats.completed += 1;
      } catch (error) {
        const message =
          error instanceof AiValidationError
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error);
        const call =
          error instanceof AiProviderCallError
            ? error.call
            : fallbackCallMeta(input);
        await persistCall(call, "error", message);
        const next = await recordAiAttemptFailure(
          db,
          article.id,
          message,
          attempts,
          maxAttempts
        );
        if (next === "failed") {
          stats.failed += 1;
          log.error("ai.article.failed", {
            articleId: article.id,
            attempts,
            maxAttempts,
            error: message,
          });
        } else {
          stats.requeued += 1;
          log.warn("ai.article.requeued", {
            articleId: article.id,
            attempts,
            maxAttempts,
            error: message,
          });
        }
      }
    });

    log.info("ai.queue.completed", {
      claimed: stats.claimed,
      completed: stats.completed,
      failed: stats.failed,
      requeued: stats.requeued,
      skipped: stats.skipped,
      provider: stats.provider,
    });
  } catch (error) {
    stats.status = "error";
    stats.errorMessage =
      error instanceof Error ? error.message : String(error);
    log.error("ai.queue.error", { error: stats.errorMessage });
  }

  stats.finishedAt = new Date().toISOString();
  stats.durationMs = Date.now() - startedMs;
  return stats;
}
