import type { NormalizedDocument, RawDocument } from "../../collectors/base/DataSourceAdapter";
import { sha256Hex } from "../../utils/hash";

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  return undefined;
}

function toIsoFromGdeltTimestamp(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (/^\d{14}$/.test(value)) {
    const y = value.slice(0, 4);
    const m = value.slice(4, 6);
    const d = value.slice(6, 8);
    const hh = value.slice(8, 10);
    const mm = value.slice(10, 12);
    const ss = value.slice(12, 14);
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}.000Z`;
  }
  const parsed = Date.parse(value);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  return undefined;
}

/**
 * Normalize a raw collector record into the shared document shape.
 * Returns null when required fields are missing/invalid.
 */
export async function normalizeRawDocument(
  record: RawDocument,
  collectedAt = new Date().toISOString()
): Promise<NormalizedDocument | null> {
  const url = asString(record.url);
  const title = asString(record.title) ?? asString(record.url);
  if (!url || !title) return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  const publishedAt =
    toIsoFromGdeltTimestamp(record.publishedAt) ?? collectedAt;
  const language = (asString(record.language) ?? "und").toLowerCase();
  const payload =
    typeof record.rawPayload === "object" && record.rawPayload !== null
      ? (record.rawPayload as Record<string, unknown>)
      : {};
  const content = asString(payload.content);
  const sourceName = asString(payload.sourceName);
  const sourceCountry = asString(payload.sourceCountry);
  const themes = asString(payload.themes);
  const eventCode = asString(payload.eventCode);
  const goldsteinRaw = asString(payload.goldstein) ?? payload.goldstein;
  const goldsteinParsed =
    typeof goldsteinRaw === "number"
      ? goldsteinRaw
      : typeof goldsteinRaw === "string"
        ? Number.parseFloat(goldsteinRaw)
        : Number.NaN;
  const goldstein = Number.isFinite(goldsteinParsed)
    ? goldsteinParsed
    : undefined;

  const contentHash = await sha256Hex(`${title}\n${content ?? ""}`);

  return {
    source: record.source,
    sourceDocumentId: record.sourceId,
    title,
    url,
    publishedAt,
    collectedAt,
    language,
    sourceName,
    sourceCountry,
    content,
    contentHash,
    themes,
    goldstein,
    eventCode,
  };
}
