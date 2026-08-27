export type ArticleAiStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "skipped"
  | "dismissed";

export interface ArticleEntity {
  name: string;
  type: string;
}

export interface Article {
  id: string;
  source: string;
  sourceDocumentId: string | null;
  title: string;
  url: string;
  publishedAt: string;
  collectedAt: string;
  language: string | null;
  summary: string | null;
  keyPoints: string[] | null;
  keywords: string[] | null;
  entities: ArticleEntity[] | unknown[] | null;
  category: string | null;
  importance: number | null;
  contentHash: string;
  aiStatus: ArticleAiStatus;
  aiPriority: number;
  aiAttempts: number;
  aiMaxAttempts: number;
  aiLastError: string | null;
  aiQueuedAt: string | null;
  titleZh: string | null;
  displayTitle: string;
  preScore?: number | null;
  filterReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ArticleListResponse {
  page: number;
  pageSize: number;
  total: number;
  filter: Record<string, unknown>;
  items: Article[];
}

export interface ArticleListQuery {
  page?: number;
  pageSize?: number;
  category?: string;
  keyword?: string;
  importanceMin?: string | number;
  source?: string;
  aiSummary?: "summarized" | "unsummarized";
  excludeSkipped?: boolean;
}

export interface HealthResponse {
  status: string;
  environment: string;
  gdeltMode: string;
  aiProvider: string;
  aiBackend?: string;
  aiModel?: string;
  aiApiKeyConfigured: boolean;
  zhipuApiKeyConfigured?: boolean;
  siliconflowApiKeyConfigured?: boolean;
  activeBackendConfigured?: boolean;
  articleCount: number;
  aiPending: number;
  aiCompleted: number;
  aiFailed: number;
  time: string;
}

export interface AiBackendOption {
  id: string;
  label: string;
  configured: boolean;
  models: Array<{ id: string; label: string }>;
  defaultModel: string;
}

export interface AiSettingsResponse {
  backend: string;
  model: string;
  backends: AiBackendOption[];
}

export interface StatsSnapshot {
  articleCount: number;
  highImportanceCount: number;
  todayCollectedCount: number;
  aiPending: number;
  aiProcessing: number;
  aiCompleted: number;
  aiFailed: number;
  sourceCount: number;
  healthySourceCount: number;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface SourceState {
  source_id: string;
  last_cursor: string | null;
  last_success_at: string | null;
  last_record_count: number;
  last_error: string | null;
  status: string;
  updated_at: string;
}

export interface CollectorRun {
  runId: string;
  sourceId: string;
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
  status: string;
  errorMessage: string | null;
}

export interface CollectorRunListResponse {
  page: number;
  pageSize: number;
  total: number;
  source: string | null;
  items: CollectorRun[];
}

export interface QueueSummary {
  pending: number;
  processing: number;
  failed: number;
  skipped: number;
  completed: number;
}

export type QueueSort = "priority" | "score" | "time";

export interface QueueListResponse {
  page: number;
  pageSize: number;
  total: number;
  status: string;
  sort: QueueSort;
  summary: QueueSummary;
  items: Article[];
}

export interface AiProcessStats {
  claimed: number;
  completed: number;
  failed: number;
  requeued: number;
  skipped?: number;
  status: "ok" | "error" | string;
  errorMessage?: string;
}

export interface RequeueResult {
  requeued: number;
}

export interface CollectorStatus {
  running: boolean;
  sourceId: string | null;
  startedAt: string | null;
  intervalMinutes: number;
  nextRunAt: string;
  lastFinishedAt: string | null;
  lastStatus: string | null;
  lastSourceId: string | null;
}

export interface CollectorRunStats {
  runId: string;
  source: string;
  status: string;
  fetched: number;
  saved: number;
  errors: number;
  durationMs: number;
  errorMessage?: string;
}

export interface CollectorRunAllResponse {
  status: string;
  items: CollectorRunStats[];
}

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface AiCall {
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

export interface AiCallListResponse {
  page: number;
  pageSize: number;
  total: number;
  status: string;
  summary: AiCallSummary;
  items: AiCall[];
}
