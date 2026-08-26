import type { RawDocument } from "../base/DataSourceAdapter";
import { parseTsvLines, type GdeltClient, type GdeltFileRef } from "./GdeltClient";

/**
 * Event export columns (tab-separated). Indexes we care about:
 * 0 GLOBALEVENTID, 1 SQLDATE, 57 SOURCEURL (GDELT 2.0 has 61 columns; SOURCEURL is last)
 * Actor1Name=6, Actor2Name=16, EventCode=26, GoldsteinScale=30, AvgTone=34
 */
export function mapEventRowToRaw(row: string[]): RawDocument | null {
  const sourceId = row[0]?.trim();
  const sqlDate = row[1]?.trim();
  const actor1 = row[6]?.trim();
  const actor2 = row[16]?.trim();
  const eventCode = row[26]?.trim();
  const goldstein = row[30]?.trim();
  const avgTone = row[34]?.trim();
  const url = (row[57] ?? row[row.length - 1])?.trim();

  if (!sourceId || !url || url === "SOURCEURL") return null;

  const actors = [actor1, actor2].filter(Boolean).join(" / ");
  const title = actors
    ? `${actors} (CAMEO ${eventCode || "n/a"})`
    : `GDELT Event ${sourceId}`;

  const contentParts: string[] = [];
  if (actors) contentParts.push(`Actors: ${actors}`);
  if (eventCode) contentParts.push(`Event: CAMEO:${eventCode}`);

  // SQLDATE is YYYYMMDD — expand to sortable timestamp mid-day UTC.
  const publishedAt =
    sqlDate && /^\d{8}$/.test(sqlDate)
      ? `${sqlDate}120000`
      : sqlDate;

  return {
    source: "gdelt_events",
    sourceId,
    title,
    url,
    publishedAt,
    language: "und",
    rawPayload: {
      actor1,
      actor2,
      eventCode,
      goldstein,
      avgTone,
      content: contentParts.join(" | "),
    },
  };
}

export class EventCollector {
  constructor(private readonly client: GdeltClient) {}

  async collect(options: {
    cursor?: string | null;
    maxRecords?: number;
    maxFiles?: number;
  }): Promise<{ records: RawDocument[]; latestCursor: string | null; files: GdeltFileRef[] }> {
    const files = await this.client.listFilesAfterCursor({
      kind: "export",
      cursor: options.cursor,
      maxFiles: options.maxFiles ?? 1,
    });

    const maxRecords = options.maxRecords ?? 200;
    const records: RawDocument[] = [];
    let latestCursor: string | null = options.cursor ?? null;

    for (const file of files) {
      const csv = await this.client.downloadAndExtractCsv(file.url);
      const rows = parseTsvLines(csv);
      for (const row of rows) {
        const mapped = mapEventRowToRaw(row);
        if (!mapped) continue;
        records.push(mapped);
        if (records.length >= maxRecords) break;
      }
      latestCursor = file.timestamp;
      if (records.length >= maxRecords) break;
    }

    return { records, latestCursor, files };
  }
}
