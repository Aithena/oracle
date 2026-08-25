import { getPlatformProxy } from "wrangler";
import { loadConfig, type EnvBindings } from "../src/config";
import { D1DatabaseAdapter } from "../src/db/d1";
import { createLogger } from "../src/utils/logger";
import { runAiProcess } from "../src/processors/ai/processAiQueue";

async function main(): Promise<void> {
  const batchArg = process.argv.find((a) => a.startsWith("--batch="));
  const batchSize = batchArg
    ? Number.parseInt(batchArg.slice("--batch=".length), 10)
    : undefined;

  const proxy = await getPlatformProxy({ persist: true });
  try {
    const env = proxy.env as unknown as EnvBindings;
    const config = loadConfig(env);
    const db = new D1DatabaseAdapter(env.DB);
    const logger = createLogger({ service: "oracle-ai-cli" });

    logger.info("ai.cli.start", {
      aiProvider: config.aiProvider,
      batchSize: batchSize ?? config.aiBatchSize,
    });

    const stats = await runAiProcess(db, config, logger, {
      batchSize: Number.isFinite(batchSize) ? batchSize : undefined,
    });

    console.log(JSON.stringify(stats, null, 2));
    if (stats.status === "error") {
      process.exitCode = 1;
    }
  } finally {
    await proxy.dispose();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
