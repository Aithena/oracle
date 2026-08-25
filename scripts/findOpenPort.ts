import { createServer } from "node:net";

export const DEFAULT_DEV_PORT = 18803;

export function canListen(port: number, host = "127.0.0.1"): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen(port, host, () => {
      server.close(() => resolve(true));
    });
  });
}

/** Find first free TCP port starting at `start` (inclusive), walking upward. */
export async function findOpenPort(
  start: number,
  maxTries = 50,
  host = "127.0.0.1"
): Promise<number> {
  for (let port = start; port < start + maxTries; port++) {
    if (await canListen(port, host)) return port;
  }
  throw new Error(
    `No free port found in range ${start}–${start + maxTries - 1}`
  );
}

export function resolvePreferredPort(envPort?: string): number {
  const preferred = Number.parseInt(envPort ?? "", 10);
  return Number.isFinite(preferred) && preferred > 0
    ? preferred
    : DEFAULT_DEV_PORT;
}
