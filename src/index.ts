import { loadConfig, type EnvBindings } from "./config";
import { D1DatabaseAdapter } from "./db/d1";
import { handleApiRequest } from "./api/router";
import { createLogger } from "./utils/logger";
import { runAllGdeltCollectors } from "./collectors/runCollector";
import { runAiProcess } from "./processors/ai/processAiQueue";

const logger = createLogger({ service: "oracle" });

export type { EnvBindings };

export default {
  async fetch(request: Request, env: EnvBindings): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.redirect(
        new URL("/api/health", request.url).toString(),
        302
      );
    }

    if (url.pathname.startsWith("/api/")) {
      const config = loadConfig(env);
      const db = new D1DatabaseAdapter(env.DB);
      try {
        return await handleApiRequest(request, db, config, logger);
      } catch (error) {
        logger.error("api.unhandled", {
          error: error instanceof Error ? error.message : String(error),
        });
        return new Response(JSON.stringify({ error: "Internal Server Error" }), {
          status: 500,
          headers: { "content-type": "application/json; charset=utf-8" },
        });
      }
    }

    if (!env.ASSETS) {
      return new Response("ASSETS binding missing", { status: 500 });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(
    _controller: ScheduledController,
    env: EnvBindings,
    _ctx: ExecutionContext
  ): Promise<void> {
    const config = loadConfig(env);
    const db = new D1DatabaseAdapter(env.DB);
    const results = await runAllGdeltCollectors(db, config, logger);
    logger.info("cron.collector.finished", {
      results: results.map((r) => ({
        source: r.source,
        status: r.status,
        saved: r.saved,
        errors: r.errors,
      })),
    });

    const aiStats = await runAiProcess(db, config, logger);
    logger.info("cron.ai.finished", {
      status: aiStats.status,
      completed: aiStats.completed,
      failed: aiStats.failed,
    });
  },
};
