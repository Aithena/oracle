import { spawn } from "node:child_process";
import {
  canListen,
  findOpenPort,
  resolvePreferredPort,
} from "./findOpenPort";
import { msUntilNextCollectorRun } from "../src/collectors/schedule";

async function waitForHealth(origin: string, timeoutMs = 60_000): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${origin}/api/health`);
      if (res.ok) return true;
    } catch {
      // worker still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

function startLocalCollectorScheduler(origin: string): void {
  const tick = (): void => {
    const waitMs = Math.max(1000, msUntilNextCollectorRun());
    const next = new Date(Date.now() + waitMs).toLocaleTimeString();
    console.log(`[oracle] next auto collect at ${next}`);
    setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`${origin}/api/admin/collectors/run`, {
            method: "POST",
          });
          if (res.status === 409) {
            console.log("[oracle] auto collect skipped (already running)");
          } else if (!res.ok) {
            console.log(`[oracle] auto collect failed: ${res.status}`);
          } else {
            console.log("[oracle] auto collect finished");
          }
        } catch (error) {
          console.log(
            `[oracle] auto collect error: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
        } finally {
          tick();
        }
      })();
    }, waitMs);
  };
  tick();
}

async function resolveDevPort(startPort: number): Promise<number> {
  const strictPort = process.env.STRICT_PORT === "1";
  if (!strictPort) {
    const port = await findOpenPort(startPort);
    if (port !== startPort) {
      console.log(`[oracle] port ${startPort} is busy, using ${port} instead`);
    }
    return port;
  }

  const origin = `http://127.0.0.1:${startPort}`;
  if (!(await canListen(startPort))) {
    if (await waitForHealth(origin, 2_000)) {
      console.log(`[oracle] already running on ${origin}`);
      process.exit(0);
    }
    console.error(`[oracle] port ${startPort} is in use by another process`);
    process.exit(1);
  }
  return startPort;
}

async function main(): Promise<void> {
  const startPort = resolvePreferredPort(process.env.PORT);
  const port = await resolveDevPort(startPort);
  console.log(`[oracle] starting on http://127.0.0.1:${port}`);

  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(
    "npx",
    ["wrangler", "dev", "--port", String(port), "--ip", "127.0.0.1"],
    {
      stdio: "inherit",
      shell: true,
      env: process.env,
    }
  );

  void waitForHealth(origin).then((ready) => {
    if (!ready) {
      console.log("[oracle] worker did not become healthy; skip auto collect");
      return;
    }
    startLocalCollectorScheduler(origin);
  });

  const forward = (signal: NodeJS.Signals) => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGINT", () => forward("SIGINT"));
  process.on("SIGTERM", () => forward("SIGTERM"));

  child.on("exit", (code, signal) => {
    if (signal) process.exit(1);
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
