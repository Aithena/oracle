export type AiBackendId = "mock" | "deepseek" | "zhipu" | "siliconflow";

export interface AiModelOption {
  id: string;
  label: string;
}

export interface AiBackendDefinition {
  id: AiBackendId;
  label: string;
  defaultModel: string;
  models: AiModelOption[];
  /** OpenAI-compatible chat base; unused for mock. */
  defaultBaseUrl?: string;
}

export const AI_BACKENDS: AiBackendDefinition[] = [
  {
    id: "mock",
    label: "Mock（不花费用）",
    defaultModel: "mock",
    models: [{ id: "mock", label: "Mock" }],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    defaultModel: "deepseek-v4-flash",
    models: [
      { id: "deepseek-v4-flash", label: "deepseek-v4-flash" },
      { id: "deepseek-v4-pro", label: "deepseek-v4-pro" },
    ],
    defaultBaseUrl: "https://api.deepseek.com/v1",
  },
  {
    id: "zhipu",
    label: "智谱",
    defaultModel: "glm-4.7-flash",
    models: [{ id: "glm-4.7-flash", label: "GLM-4.7-Flash" }],
    defaultBaseUrl: "https://open.bigmodel.cn/api/paas/v4",
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    defaultModel: "Qwen/Qwen2.5-7B-Instruct",
    models: [
      { id: "Qwen/Qwen2.5-7B-Instruct", label: "Qwen2.5-7B-Instruct" },
    ],
    defaultBaseUrl: "https://api.siliconflow.cn/v1",
  },
];

export function getBackendDefinition(
  id: string
): AiBackendDefinition | undefined {
  return AI_BACKENDS.find((b) => b.id === id);
}

export function isAiBackendId(value: string): value is AiBackendId {
  return AI_BACKENDS.some((b) => b.id === value);
}

export function resolveModelForBackend(
  backend: AiBackendDefinition,
  model: string | undefined
): string {
  if (model && backend.models.some((m) => m.id === model)) {
    return model;
  }
  return backend.defaultModel;
}
