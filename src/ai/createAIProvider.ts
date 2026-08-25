import type { AppConfig } from "../config";
import type { Logger } from "../utils/logger";
import type { AIProvider } from "./AIProvider";
import { MockAIProvider } from "./MockAIProvider";
import { RealAIProvider } from "./RealAIProvider";

export function createAIProvider(
  config: AppConfig,
  logger?: Logger
): AIProvider {
  if (config.aiProvider === "real") {
    if (!config.aiApiKey) {
      throw new Error(
        "AI_PROVIDER=real 需要 AI_API_KEY：写入项目根目录 .dev.vars 后重启 npm run dev（勿打开旧端口上的残留进程）"
      );
    }
    return new RealAIProvider({
      apiKey: config.aiApiKey,
      model: config.aiModel ?? "deepseek-chat",
      baseUrl: config.aiBaseUrl ?? "https://api.deepseek.com/v1",
      logger,
    });
  }
  return new MockAIProvider();
}
