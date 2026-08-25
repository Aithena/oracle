import { getPlatformProxy } from "wrangler";
import { loadConfig, type EnvBindings } from "../src/config";
import { D1DatabaseAdapter } from "../src/db/d1";
import { createLogger } from "../src/utils/logger";
import { runAllGdeltCollectors, runCollector } from "../src/collectors/runCollector";

async function main(): Promise<void> {
  const sourceArg = process.argv.find((a) => a.startsWith("--source="));
  const fixtureArg = process.argv.find((a) => a.startsWith("--fixture="));
  const sourceId = sourceArg?.slice("--source=".length);
  const fixture = fixtureArg?.slice("--fixture=".length);

  const proxy = await getPlatformProxy({ persist: true });
  try {
    const env = proxy.env as unknown as EnvBindings;
    const config = loadConfig(env);
    const db = new D1DatabaseAdapter(env.DB);
    const logger = createLogger({ service: "oracle-collector-cli" });

    logger.info("collector.cli.start", {
      gdeltMode: config.gdeltMode,
      sourceId: sourceId ?? "all",
      fixture: fixture ?? null,
    });

    const results = sourceId
      ? [
          await runCollector(db, config, logger, {
            sourceId,
            fixture,
          }),
        ]
      : await runAllGdeltCollectors(db, config, logger, { fixture });

    for (const stats of results) {
      console.log(
        JSON.stringify(
          {
            runId: stats.runId,
            source: stats.source,
            status: stats.status,
            fetched: stats.fetched,
            normalized: stats.normalized,
            duplicates: stats.duplicates,
            filtered: stats.filtered,
            saved: stats.saved,
            aiPending: stats.aiPending,
            errors: stats.errors,
            durationMs: stats.durationMs,
            cursorBefore: stats.cursorBefore,
            cursorAfter: stats.cursorAfter,
            errorMessage: stats.errorMessage,
          },
          null,
          2
        )
      );
    }

    if (results.some((r) => r.status === "error")) {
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
