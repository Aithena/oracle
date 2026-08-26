import type { RawDocument } from "../base/DataSourceAdapter";
import { parseTsvLines, type GdeltClient, type GdeltFileRef } from "./GdeltClient";

/**
 * GKG columns (V2, tab-separated). Indexes we care about:
 * 0 GKGRECORDID, 1 DATE, 2 SourceCollectionIdentifier,
 * 3 SourceCommonName, 4 DocumentIdentifier (URL),
 * 7 Themes, 11 Persons, 13 Organizations, 15 V2Tone
 */
export function mapGkgRowToRaw(row: string[]): RawDocument | null {
  const sourceId = row[0]?.trim();
  const date = row[1]?.trim();
  const sourceName = row[3]?.trim();
  const url = row[4]?.trim();
  const themes = row[7]?.trim();
  const persons = row[11]?.trim();
  const orgs = row[13]?.trim();
  const tone = row[15]?.trim();

  if (!sourceId || !url) return null;
  if (!/^https?:\/\//i.test(url)) return null;

  const titleBits = [sourceName, themes?.split(";")[0]].filter(Boolean);
  const title =
    titleBits.join(" — ") ||
    `GDELT GKG ${sourceId}`;

  const contentParts: string[] = [];
  if (themes) contentParts.push(`Themes: ${themes}`);
  if (persons) contentParts.push(`Persons: ${persons}`);
  if (orgs) contentParts.push(`Organizations: ${orgs}`);

  return {
    source: "gdelt_gkg",
    sourceId,
    title,
    url,
    publishedAt: date,
    language: "und",
    rawPayload: {
      sourceName,
      themes,
      persons,
      organizations: orgs,
      tone,
      content: contentParts.join(" | "),
    },
  };
}

export class GkgCollector {
  constructor(private readonly client: GdeltClient) {}

  async collect(options: {
    cursor?: string | null;
    maxRecords?: number;
    maxFiles?: number;
  }): Promise<{ records: RawDocument[]; latestCursor: string | null; files: GdeltFileRef[] }> {
    const files = await this.client.listFilesAfterCursor({
      kind: "gkg",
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
        const mapped = mapGkgRowToRaw(row);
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
