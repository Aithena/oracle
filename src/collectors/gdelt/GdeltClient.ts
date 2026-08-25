import { unzipSync } from "fflate";
import { withRetry } from "../../utils/retry";
import type { Logger } from "../../utils/logger";

export interface GdeltFileRef {
  size: number;
  hash: string;
  url: string;
  /** YYYYMMDDHHMMSS */
  timestamp: string;
  kind: "export" | "mentions" | "gkg" | "unknown";
}

const LAST_UPDATE_URL =
  "http://data.gdeltproject.org/gdeltv2/lastupdate.txt";
const MASTER_FILE_LIST_URL =
  "http://data.gdeltproject.org/gdeltv2/masterfilelist.txt";

const FETCH_HEADERS = {
  "user-agent": "oracle-local/0.1 (+https://localhost)",
  accept: "*/*",
} as const;

function classifyUrl(url: string): GdeltFileRef["kind"] {
  if (url.includes(".gkg.")) return "gkg";
  if (url.includes(".export.")) return "export";
  if (url.includes(".mentions.")) return "mentions";
  return "unknown";
}

function extractTimestamp(url: string): string | null {
  const match = url.match(/\/(\d{14})\./);
  return match?.[1] ?? null;
}

export function toHttpsUrl(url: string): string {
  return url.replace(/^http:\/\//i, "https://");
}

/** Shift a GDELT timestamp by N fifteen-minute steps (negative = older). */
export function shiftGdeltTimestamp(timestamp: string, steps: number): string {
  const y = Number(timestamp.slice(0, 4));
  const m = Number(timestamp.slice(4, 6));
  const d = Number(timestamp.slice(6, 8));
  const hh = Number(timestamp.slice(8, 10));
  const mm = Number(timestamp.slice(10, 12));
  const ss = Number(timestamp.slice(12, 14));
  const date = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  date.setUTCMinutes(date.getUTCMinutes() + steps * 15);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}` +
    `${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}`
  );
}

export function buildGdeltFileUrl(
  timestamp: string,
  kind: "gkg" | "export"
): string {
  const file =
    kind === "gkg"
      ? `${timestamp}.gkg.csv.zip`
      : `${timestamp}.export.CSV.zip`;
  return `https://data.gdeltproject.org/gdeltv2/${file}`;
}

export function parseGdeltFileList(text: string): GdeltFileRef[] {
  const files: GdeltFileRef[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 3) continue;
    const size = Number.parseInt(parts[0] ?? "", 10);
    const hash = parts[1] ?? "";
    const url = toHttpsUrl(parts[2] ?? "");
    const timestamp = extractTimestamp(url);
    if (!Number.isFinite(size) || !url || !timestamp) continue;
    files.push({
      size,
      hash,
      url,
      timestamp,
      kind: classifyUrl(url),
    });
  }
  return files;
}

export function parseTsvLines(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .map((line) => line.split("\t"));
}

export class GdeltClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly logger: Logger, fetchImpl?: typeof fetch) {
    // Workers: bare `fetch` loses `this` → Illegal invocation; wrap it.
    this.fetchImpl =
      fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async fetchLastUpdate(): Promise<GdeltFileRef[]> {
    const text = await this.fetchText(LAST_UPDATE_URL);
    return parseGdeltFileList(text);
  }

  /**
   * Returns GKG/export files with timestamp strictly greater than cursor,
   * oldest-first, capped by maxFiles. Skips not-yet-published snapshots.
   */
  async listFilesAfterCursor(options: {
    kind: "gkg" | "export";
    cursor?: string | null;
    maxFiles?: number;
  }): Promise<GdeltFileRef[]> {
    const maxFiles = options.maxFiles ?? 1;
    const cursor = options.cursor ?? null;

    const latest = (await this.fetchLastUpdate()).filter(
      (f) => f.kind === options.kind
    );
    const latestFile = latest[0];
    if (!latestFile) return [];

    // Probe a few recent 15-min slots; lastupdate can point at a not-ready zip.
    const candidates: GdeltFileRef[] = [];
    for (let step = 0; step < 6; step++) {
      const timestamp = shiftGdeltTimestamp(latestFile.timestamp, -step);
      if (cursor && timestamp <= cursor) continue;
      candidates.push({
        size: latestFile.size,
        hash: latestFile.hash,
        timestamp,
        kind: options.kind,
        url: buildGdeltFileUrl(timestamp, options.kind),
      });
    }

    if (candidates.length === 0 && cursor && latestFile.timestamp > cursor) {
      // Fall back to master list for gap recovery.
      try {
        const master = await this.fetchText(MASTER_FILE_LIST_URL);
        return parseGdeltFileList(master)
          .filter((f) => f.kind === options.kind && f.timestamp > cursor)
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
          .slice(0, maxFiles)
          .map((f) => ({ ...f, url: toHttpsUrl(f.url) }));
      } catch (error) {
        this.logger.warn("gdelt.masterfilelist_failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const available: GdeltFileRef[] = [];
    for (const candidate of candidates) {
      if (await this.urlExists(candidate.url)) {
        available.push(candidate);
        if (available.length >= maxFiles) break;
      } else {
        this.logger.warn("gdelt.snapshot_not_ready", {
          url: candidate.url,
          timestamp: candidate.timestamp,
        });
      }
    }

    // Oldest-first among selected (for cursor resume friendliness).
    return available.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }

  async downloadAndExtractCsv(fileUrl: string): Promise<string> {
    const url = toHttpsUrl(fileUrl);
    const bytes = await withRetry(
      async () => {
        const res = await this.fetchImpl(url, {
          headers: FETCH_HEADERS,
          redirect: "follow",
        });
        if (!res.ok) {
          throw new Error(`GDELT download failed: ${res.status} ${url}`);
        }
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength < 64) {
          throw new Error(
            `GDELT download too small (${buf.byteLength} bytes): ${url}`
          );
        }
        return buf;
      },
      {
        delaysMs: [1_000, 2_000, 3_000],
        onRetry: (attempt, error, delayMs) => {
          this.logger.warn("gdelt.download_retry", {
            attempt,
            delayMs,
            error: error instanceof Error ? error.message : String(error),
          });
        },
      }
    );

    const unzipped = unzipSync(bytes);
    const entryName = Object.keys(unzipped).find((name) =>
      name.toLowerCase().endsWith(".csv")
    );
    if (!entryName) {
      throw new Error(`No CSV entry in zip: ${url}`);
    }
    const csvBytes = unzipped[entryName];
    if (!csvBytes) {
      throw new Error(`Empty CSV entry in zip: ${url}`);
    }
    return new TextDecoder("utf-8").decode(csvBytes);
  }

  private async urlExists(url: string): Promise<boolean> {
    try {
      const head = await this.fetchImpl(url, {
        method: "HEAD",
        headers: FETCH_HEADERS,
        redirect: "follow",
      });
      if (head.ok) return true;
      // Some CDNs reject HEAD; fall back to a ranged GET.
      if (head.status === 403 || head.status === 405) {
        const get = await this.fetchImpl(url, {
          method: "GET",
          headers: { ...FETCH_HEADERS, range: "bytes=0-0" },
          redirect: "follow",
        });
        return get.ok || get.status === 206;
      }
      return false;
    } catch {
      return false;
    }
  }

  private async fetchText(url: string): Promise<string> {
    const target = toHttpsUrl(url);
    return withRetry(
      async () => {
        const res = await this.fetchImpl(target, {
          headers: FETCH_HEADERS,
          redirect: "follow",
        });
        if (!res.ok) {
          throw new Error(`GDELT list fetch failed: ${res.status} ${target}`);
        }
        return res.text();
      },
      {
        delaysMs: [1_000, 2_000, 3_000],
        onRetry: (attempt, error, delayMs) => {
          this.logger.warn("gdelt.list_retry", {
            attempt,
            delayMs,
            url: target,
            error: error instanceof Error ? error.message : String(error),
          });
        },
      }
    );
  }
}
