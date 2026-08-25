import type { ChatMessage } from "../ai/types";
import type { Database } from "./Database";
import type { AiCallRow } from "./types";

const CHAT_ROLES = new Set(["system", "user", "assistant"]);

export interface AiCallInput {
  id: string;
  articleId?: string | null;
  articleTitle?: string | null;
  provider: string;
  model?: string | null;
  status: "ok" | "error";
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  messages: ChatMessage[];
  responseText?: string | null;
  errorMessage?: string | null;
  processRunId?: string | null;
  httpStatus?: number | null;
  finishReason?: string | null;
}

export interface AiCallView {
  id: string;
  articleId: string | null;
  articleTitle: string | null;
  provider: string;
  model: string | null;
  status: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  messages: ChatMessage[];
  responseText: string | null;
  errorMessage: string | null;
  processRunId: string | null;
  httpStatus: number | null;
  finishReason: string | null;
}

export interface AiCallSummary {
  total: number;
  okCount: number;
  errorCount: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export function parseChatMessages(raw: string | null | undefined): ChatMessage[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const rec = item as Record<string, unknown>;
      const role = rec.role;
      const content = rec.content;
      if (typeof role !== "string" || !CHAT_ROLES.has(role)) return [];
      if (typeof content !== "string") return [];
      return [{ role: role as ChatMessage["role"], content }];
    });
  } catch {
    return [];
  }
}

export function toAiCallView(row: AiCallRow): AiCallView {
  return {
    id: row.id,
    articleId: row.article_id,
    articleTitle: row.article_title,
    provider: row.provider,
    model: row.model,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    durationMs: row.duration_ms,
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    totalTokens: row.total_tokens,
    messages: parseChatMessages(row.messages_json),
    responseText: row.response_text,
    errorMessage: row.error_message,
    processRunId: row.process_run_id,
    httpStatus: row.http_status,
    finishReason: row.finish_reason,
  };
}

export async function insertAiCall(
  db: Database,
  call: AiCallInput
): Promise<void> {
  await db.execute(
    `INSERT INTO ai_calls (
      id, article_id, article_title, provider, model, status,
      started_at, finished_at, duration_ms,
      prompt_tokens, completion_tokens, total_tokens,
      messages_json, response_text, error_message,
      process_run_id, http_status, finish_reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    call.id,
    call.articleId ?? null,
    call.articleTitle ?? null,
    call.provider,
    call.model ?? null,
    call.status,
    call.startedAt,
    call.finishedAt,
    call.durationMs,
    call.promptTokens ?? null,
    call.completionTokens ?? null,
    call.totalTokens ?? null,
    JSON.stringify(call.messages),
    call.responseText ?? null,
    call.errorMessage ?? null,
    call.processRunId ?? null,
    call.httpStatus ?? null,
    call.finishReason ?? null
  );
}

export async function listAiCalls(
  db: Database,
  options: {
    status?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<AiCallRow[]> {
  const limit = options.limit ?? 20;
  const offset = options.offset ?? 0;
  if (options.status) {
    return db.query<AiCallRow>(
      `SELECT * FROM ai_calls
       WHERE status = ?
       ORDER BY started_at DESC
       LIMIT ? OFFSET ?`,
      options.status,
      limit,
      offset
    );
  }
  return db.query<AiCallRow>(
    `SELECT * FROM ai_calls
     ORDER BY started_at DESC
     LIMIT ? OFFSET ?`,
    limit,
    offset
  );
}

export async function countAiCalls(
  db: Database,
  status?: string
): Promise<number> {
  if (status) {
    const row = await db.queryFirst<{ count: number }>(
      "SELECT COUNT(*) AS count FROM ai_calls WHERE status = ?",
      status
    );
    return row?.count ?? 0;
  }
  const row = await db.queryFirst<{ count: number }>(
    "SELECT COUNT(*) AS count FROM ai_calls"
  );
  return row?.count ?? 0;
}

export async function summarizeAiCalls(
  db: Database,
  status?: string
): Promise<AiCallSummary> {
  const sql = status
    ? `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_count,
         SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error_count,
         SUM(COALESCE(prompt_tokens, 0)) AS prompt_tokens,
         SUM(COALESCE(completion_tokens, 0)) AS completion_tokens,
         SUM(COALESCE(total_tokens, 0)) AS total_tokens
       FROM ai_calls
       WHERE status = ?`
    : `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_count,
         SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error_count,
         SUM(COALESCE(prompt_tokens, 0)) AS prompt_tokens,
         SUM(COALESCE(completion_tokens, 0)) AS completion_tokens,
         SUM(COALESCE(total_tokens, 0)) AS total_tokens
       FROM ai_calls`;
  const row = status
    ? await db.queryFirst<{
        total: number;
        ok_count: number | null;
        error_count: number | null;
        prompt_tokens: number | null;
        completion_tokens: number | null;
        total_tokens: number | null;
      }>(sql, status)
    : await db.queryFirst<{
        total: number;
        ok_count: number | null;
        error_count: number | null;
        prompt_tokens: number | null;
        completion_tokens: number | null;
        total_tokens: number | null;
      }>(sql);

  return {
    total: row?.total ?? 0,
    okCount: row?.ok_count ?? 0,
    errorCount: row?.error_count ?? 0,
    promptTokens: row?.prompt_tokens ?? 0,
    completionTokens: row?.completion_tokens ?? 0,
    totalTokens: row?.total_tokens ?? 0,
  };
}
