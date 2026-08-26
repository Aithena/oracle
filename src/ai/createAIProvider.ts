import type { AppConfig } from "../config";
import type { Logger } from "../utils/logger";
import type { Database } from "../db/Database";
import { getSetting, setSetting } from "../db/settings";
import type { AIProvider } from "./AIProvider";
import { MockAIProvider } from "./MockAIProvider";
import { RealAIProvider } from "./RealAIProvider";
import {
  type AiBackendId,
  getBackendDefinition,
  isAiBackendId,
  resolveModelForBackend,
  AI_BACKENDS,
} from "./backends";

export const AI_SETTING_BACKEND = "ai.backend";
export const AI_SETTING_MODEL = "ai.model";

export interface AiRuntimeSelection {
  backend: AiBackendId;
  model: string;
}

export interface AiBackendStatus {
  id: AiBackendId;
  label: string;
  configured: boolean;
  models: Array<{ id: string; label: string }>;
  defaultModel: string;
}

export interface AiSettingsView {
  backend: AiBackendId;
  model: string;
  backends: AiBackendStatus[];
}

function envDefaultBackend(config: AppConfig): AiBackendId {
  if (config.aiProvider === "mock") return "mock";
  if (config.siliconflowApiKey?.trim() && !config.aiApiKey?.trim() && !config.zhipuApiKey?.trim()) {
    return "siliconflow";
  }
  if (config.zhipuApiKey?.trim() && !config.aiApiKey?.trim()) return "zhipu";
  if (config.aiApiKey?.trim()) return "deepseek";
  if (config.zhipuApiKey?.trim()) return "zhipu";
  if (config.siliconflowApiKey?.trim()) return "siliconflow";
  return config.aiProvider === "real" ? "deepseek" : "mock";
}

function envDefaultModel(config: AppConfig, backend: AiBackendId): string {
  const def = getBackendDefinition(backend);
  if (!def) return "mock";
  if (backend === "deepseek" && config.aiModel) {
    return resolveModelForBackend(def, config.aiModel);
  }
  if (backend === "zhipu" && config.zhipuModel) {
    return resolveModelForBackend(def, config.zhipuModel);
  }
  if (backend === "siliconflow" && config.siliconflowModel) {
    return resolveModelForBackend(def, config.siliconflowModel);
  }
  return def.defaultModel;
}

export async function loadAiSelection(
  db: Database,
  config: AppConfig
): Promise<AiRuntimeSelection> {
  const storedBackend = await getSetting(db, AI_SETTING_BACKEND);
  const storedModel = await getSetting(db, AI_SETTING_MODEL);

  const backend: AiBackendId =
    storedBackend && isAiBackendId(storedBackend)
      ? storedBackend
      : envDefaultBackend(config);

  const def = getBackendDefinition(backend)!;
  const model = resolveModelForBackend(
    def,
    storedModel ?? envDefaultModel(config, backend)
  );

  return { backend, model };
}

export async function saveAiSelection(
  db: Database,
  selection: AiRuntimeSelection
): Promise<AiRuntimeSelection> {
  if (!isAiBackendId(selection.backend)) {
    throw new Error(`Unknown AI backend: ${selection.backend}`);
  }
  const def = getBackendDefinition(selection.backend)!;
  const model = resolveModelForBackend(def, selection.model);
  await setSetting(db, AI_SETTING_BACKEND, selection.backend);
  await setSetting(db, AI_SETTING_MODEL, model);
  return { backend: selection.backend, model };
}

function isBackendConfigured(config: AppConfig, id: AiBackendId): boolean {
  if (id === "mock") return true;
  if (id === "deepseek") return Boolean(config.aiApiKey?.trim());
  if (id === "zhipu") return Boolean(config.zhipuApiKey?.trim());
  if (id === "siliconflow") return Boolean(config.siliconflowApiKey?.trim());
  return false;
}

export async function getAiSettingsView(
  db: Database,
  config: AppConfig
): Promise<AiSettingsView> {
  const selection = await loadAiSelection(db, config);
  return {
    backend: selection.backend,
    model: selection.model,
    backends: AI_BACKENDS.map((b) => ({
      id: b.id,
      label: b.label,
      configured: isBackendConfigured(config, b.id),
      models: b.models.map((m) => ({ id: m.id, label: m.label })),
      defaultModel: b.defaultModel,
    })),
  };
}

export function createAIProvider(
  config: AppConfig,
  logger?: Logger,
  selection?: AiRuntimeSelection
): AIProvider {
  const backend = selection?.backend ?? envDefaultBackend(config);
  const def = getBackendDefinition(backend);
  if (!def) {
    throw new Error(`Unknown AI backend: ${backend}`);
  }
  const model = resolveModelForBackend(def, selection?.model);

  if (backend === "mock") {
    return new MockAIProvider();
  }

  if (backend === "deepseek") {
    if (!config.aiApiKey?.trim()) {
      throw new Error(
        "DeepSeek 需要 AI_API_KEY：写入项目根目录 .dev.vars 后重启 npm run dev"
      );
    }
    return new RealAIProvider({
      name: "deepseek",
      apiKey: config.aiApiKey,
      model,
      baseUrl: config.aiBaseUrl ?? def.defaultBaseUrl,
      logger,
    });
  }

  if (backend === "zhipu") {
    if (!config.zhipuApiKey?.trim()) {
      throw new Error(
        "智谱需要 ZHIPU_API_KEY：写入项目根目录 .dev.vars 后重启 npm run dev"
      );
    }
    return new RealAIProvider({
      name: "zhipu",
      apiKey: config.zhipuApiKey,
      model,
      baseUrl: config.zhipuBaseUrl ?? def.defaultBaseUrl,
      logger,
    });
  }

  if (backend === "siliconflow") {
    if (!config.siliconflowApiKey?.trim()) {
      throw new Error(
        "硅基流动需要 SILICONFLOW_API_KEY：写入项目根目录 .dev.vars 后重启 npm run dev"
      );
    }
    return new RealAIProvider({
      name: "siliconflow",
      apiKey: config.siliconflowApiKey,
      model,
      baseUrl: config.siliconflowBaseUrl ?? def.defaultBaseUrl,
      jsonMode: false,
      logger,
    });
  }

  return new MockAIProvider();
}
