export type EnvironmentName = "local" | "staging" | "production";
export type GdeltMode = "mock" | "real";
export type AiProviderName = "mock" | "real";

export interface AppConfig {
  environment: EnvironmentName;
  gdeltMode: GdeltMode;
  aiProvider: AiProviderName;
  maxAiConcurrency: number;
  aiBatchSize: number;
  /** DeepSeek (or legacy primary) API key. */
  aiApiKey?: string;
  aiModel?: string;
  /** OpenAI-compatible base, e.g. https://api.deepseek.com/v1 */
  aiBaseUrl?: string;
  /** 智谱 BigModel API key. */
  zhipuApiKey?: string;
  zhipuModel?: string;
  /** e.g. https://open.bigmodel.cn/api/paas/v4 */
  zhipuBaseUrl?: string;
  /** 硅基流动 API key. */
  siliconflowApiKey?: string;
  siliconflowModel?: string;
  /** e.g. https://api.siliconflow.cn/v1 */
  siliconflowBaseUrl?: string;
  /** Auto-collect cadence; keep in sync with wrangler.toml crons. */
  collectorIntervalMinutes: number;
  /** Max AI-queue inserts per collector run (Top-K among score >= 80). */
  maxAiEnqueuePerRun: number;
}

export interface EnvBindings {
  DB: D1Database;
  ASSETS?: Fetcher;
  ENVIRONMENT?: string;
  GDELT_MODE?: string;
  AI_PROVIDER?: string;
  MAX_AI_CONCURRENCY?: string;
  AI_BATCH_SIZE?: string;
  AI_API_KEY?: string;
  AI_MODEL?: string;
  AI_BASE_URL?: string;
  ZHIPU_API_KEY?: string;
  ZHIPU_MODEL?: string;
  ZHIPU_BASE_URL?: string;
  SILICONFLOW_API_KEY?: string;
  SILICONFLOW_MODEL?: string;
  SILICONFLOW_BASE_URL?: string;
  COLLECTOR_INTERVAL_MINUTES?: string;
  MAX_AI_ENQUEUE_PER_RUN?: string;
}

function parseEnvironment(value: string | undefined): EnvironmentName {
  if (value === "staging" || value === "production" || value === "local") {
    return value;
  }
  return "local";
}

function parseGdeltMode(value: string | undefined): GdeltMode {
  return value === "real" ? "real" : "mock";
}

function parseAiProvider(value: string | undefined): AiProviderName {
  return value === "real" ? "real" : "mock";
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(env: EnvBindings): AppConfig {
  return {
    environment: parseEnvironment(env.ENVIRONMENT),
    gdeltMode: parseGdeltMode(env.GDELT_MODE),
    aiProvider: parseAiProvider(env.AI_PROVIDER),
    maxAiConcurrency: parsePositiveInt(env.MAX_AI_CONCURRENCY, 3),
    aiBatchSize: parsePositiveInt(env.AI_BATCH_SIZE, 20),
    aiApiKey: env.AI_API_KEY,
    aiModel: env.AI_MODEL,
    aiBaseUrl: env.AI_BASE_URL,
    zhipuApiKey: env.ZHIPU_API_KEY,
    zhipuModel: env.ZHIPU_MODEL,
    zhipuBaseUrl: env.ZHIPU_BASE_URL,
    siliconflowApiKey: env.SILICONFLOW_API_KEY,
    siliconflowModel: env.SILICONFLOW_MODEL,
    siliconflowBaseUrl: env.SILICONFLOW_BASE_URL,
    collectorIntervalMinutes: parsePositiveInt(
      env.COLLECTOR_INTERVAL_MINUTES,
      15
    ),
    maxAiEnqueuePerRun: parsePositiveInt(env.MAX_AI_ENQUEUE_PER_RUN, 20),
  };
}
