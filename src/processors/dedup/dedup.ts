import type { Database } from "../../db/Database";
import type { NormalizedDocument } from "../../collectors/base/DataSourceAdapter";

export type DedupReason = "url" | "content_hash" | "title_similar" | "same_event";

export interface DedupResult {
  duplicate: boolean;
  reason?: DedupReason;
}

export interface StorySignals {
  title: string;
  titleZh?: string | null;
  content?: string | null;
  themes?: string | null;
  publishedAt: string;
  keywords?: string[] | null;
  entities?: Array<{ name: string; type?: string }> | null;
}

export const TITLE_JACCARD_THRESHOLD = 0.72;
export const TITLE_CONTAINMENT_THRESHOLD = 0.62;
export const EVENT_WINDOW_MS = 36 * 60 * 60 * 1000;
export const RECENT_STORY_LIMIT = 150;
export const COLLAPSE_WINDOW = 200;

/** GDELT taxonomy tokens that are not event-specific names. */
const GENERIC_THEME_TOKENS = new Set([
  "tax",
  "fnact",
  "crisislex",
  "crisislexrec",
  "human",
  "rights",
  "abuses",
  "torture",
  "group",
  "terror",
  "conflict",
  "violence",
  "fragility",
  "national",
  "security",
  "public",
  "sector",
  "management",
  "justice",
  "operations",
  "peace",
  "criminal",
  "digital",
  "government",
  "policy",
  "economy",
  "historic",
  "cats",
  "migration",
  "fear",
  "implied",
  "manmade",
  "disaster",
  "military",
  "trial",
  "death",
  "penalty",
  "epu",
  "uspec",
  "soc",
  "general",
  "worldlanguages",
  "ethnicity",
  "media",
  "msm",
  "armedconflict",
  "delay",
  "victims",
  "victim",
  "children",
  "education",
  "logistics",
  "transport",
  "uncertainty",
  "prosecutor",
  "prosecutors",
  "judge",
  "president",
  "secretary",
  "agent",
  "special",
  "airport",
  "airports",
  "points",
  "interest",
  "safety",
  "arrest",
  "leader",
  "negotiations",
  "kill",
  "dead",
  "injured",
  "missing",
  "found",
  "trapped",
  "people",
  "crime",
  "piracy",
  "trade",
  "detention",
  "prison",
  "corrections",
  "reform",
  "protection",
  "violations",
  "affect",
  "traffic",
  "maritime",
  "incident",
  "ceasefire",
  "alliance",
  "protest",
  "strike",
  "sanctions",
  "historian",
  "spokesman",
  "central",
  "banks",
  "financial",
  "worldcurrencies",
  "dollar",
  "regulation",
  "generalcrime",
  "pointsofinterest",
  "ussecurityagencies",
  "and",
  "the",
  "for",
  "with",
]);

const CJK_CHAR = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/u;

function isCjk(ch: string): boolean {
  return CJK_CHAR.test(ch);
}

/** Drop GKG `domain.com — THEME` prefix so outlet names don't hide same-event titles. */
export function stripSourcePrefix(title: string): string {
  return title.replace(/^[\w.-]+\.[a-z]{2,}\s*[—–\-]\s*/i, "").trim();
}

export function tokenizeText(text: string): Set<string> {
  const tokens = new Set<string>();
  const cleaned = stripSourcePrefix(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .trim();
  if (!cleaned) return tokens;

  for (const word of cleaned.split(/\s+/)) {
    if (!word) continue;
    let buf = "";
    const flushCjk = (): void => {
      if (!buf) return;
      if (buf.length === 1) tokens.add(buf);
      else {
        for (let i = 0; i < buf.length - 1; i += 1) {
          tokens.add(buf.slice(i, i + 2));
        }
      }
      buf = "";
    };
    let latin = "";
    const flushLatin = (): void => {
      if (latin.length > 1 || /^\d+$/.test(latin)) tokens.add(latin);
      latin = "";
    };
    for (const ch of word) {
      if (isCjk(ch)) {
        flushLatin();
        buf += ch;
      } else {
        flushCjk();
        latin += ch;
      }
    }
    flushCjk();
    flushLatin();
  }
  return tokens;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) {
    if (b.has(t)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function containment(a: Set<string>, b: Set<string>): number {
  const min = Math.min(a.size, b.size);
  if (min === 0) return 0;
  let inter = 0;
  for (const t of a) {
    if (b.has(t)) inter += 1;
  }
  return inter / min;
}

function intersectSize(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const t of a) {
    if (b.has(t)) n += 1;
  }
  return n;
}

/** Simple Jaccard similarity over title tokens (CJK bigrams + latin words). */
export function titleSimilarity(a: string, b: string): number {
  return jaccard(tokenizeText(a), tokenizeText(b));
}

function isGenericThemeTitle(title: string): boolean {
  const stripped = stripSourcePrefix(title).trim();
  if (!/^[A-Z][A-Z0-9_]{2,}$/i.test(stripped)) return false;
  return namedThemeKeys([stripped]).size === 0;
}

export function titlesNearDuplicate(a: string, b: string): boolean {
  if (isGenericThemeTitle(a) && isGenericThemeTitle(b)) return false;
  const ta = tokenizeText(a);
  const tb = tokenizeText(b);
  if (jaccard(ta, tb) >= TITLE_JACCARD_THRESHOLD) return true;
  const minSize = Math.min(ta.size, tb.size);
  return minSize >= 8 && containment(ta, tb) >= TITLE_CONTAINMENT_THRESHOLD;
}

function parseLabeledList(blob: string, label: string): string[] {
  const match = blob.match(new RegExp(`${label}:\\s*([^|]+)`, "i"));
  if (!match?.[1]) return [];
  return match[1]
    .split(/[;,/]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function themeList(story: StorySignals): string[] {
  const fromField = story.themes
    ?.split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (fromField && fromField.length > 0) return fromField;
  if (story.content) return parseLabeledList(story.content, "Themes");
  return [];
}

function personList(story: StorySignals): string[] {
  const fromContent = [
    ...(story.content ? parseLabeledList(story.content, "Persons") : []),
    ...(story.content ? parseLabeledList(story.content, "Actors") : []),
    ...(story.content ? parseLabeledList(story.content, "Organizations") : []),
  ];
  return fromContent;
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Named GDELT leftovers such as KHALID_SHEIKH_MOHAMMED. */
function namedThemeKeys(themes: string[]): Set<string> {
  const keys = new Set<string>();
  for (const theme of themes) {
    const parts = theme
      .toLowerCase()
      .split(/_+/)
      .filter(
        (part) =>
          part.length >= 4 &&
          !GENERIC_THEME_TOKENS.has(part) &&
          !/^\d+$/.test(part)
      );
    if (parts.length >= 2) keys.add(parts.join("_"));
  }
  return keys;
}

function distinctivePersons(persons: string[]): Set<string> {
  const keys = new Set<string>();
  for (const person of persons) {
    const normalized = normalizeName(person);
    const parts = normalized.split(" ").filter((part) => part.length >= 4);
    if (parts.length >= 2) keys.add(parts.join(" "));
  }
  return keys;
}

function keywordSet(story: StorySignals): Set<string> {
  const tokens = new Set<string>();
  for (const keyword of story.keywords ?? []) {
    const normalized = normalizeName(keyword);
    if (normalized.length >= 2) tokens.add(normalized);
    for (const t of tokenizeText(keyword)) tokens.add(t);
  }
  return tokens;
}

function entityNames(story: StorySignals): Set<string> {
  const names = new Set<string>();
  for (const entity of story.entities ?? []) {
    const normalized = normalizeName(entity.name);
    if (normalized.length >= 2) names.add(normalized);
  }
  return names;
}

interface Fingerprint {
  namedKeys: Set<string>;
  persons: Set<string>;
  themes: Set<string>;
}

function fingerprint(story: StorySignals): Fingerprint {
  const themes = themeList(story);
  return {
    namedKeys: namedThemeKeys(themes),
    persons: distinctivePersons(personList(story)),
    themes: new Set(themes.map((theme) => theme.toLowerCase())),
  };
}

function bestTitleScore(a: StorySignals, b: StorySignals): number {
  const pairs: Array<[string, string]> = [
    [a.title, b.title],
    [a.titleZh ?? "", b.titleZh ?? ""],
    [a.titleZh ?? "", b.title],
    [a.title, b.titleZh ?? ""],
  ];
  let best = 0;
  for (const [left, right] of pairs) {
    if (!left.trim() || !right.trim()) continue;
    best = Math.max(best, titleSimilarity(left, right));
  }
  return best;
}

function withinEventWindow(a: string, b: string): boolean {
  const da = Date.parse(a);
  const db = Date.parse(b);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return true;
  return Math.abs(da - db) <= EVENT_WINDOW_MS;
}

export function isSameStory(a: StorySignals, b: StorySignals): boolean {
  if (!withinEventWindow(a.publishedAt, b.publishedAt)) return false;

  const titleHit =
    titlesNearDuplicate(a.title, b.title) ||
    (!!a.titleZh &&
      !!b.titleZh &&
      titlesNearDuplicate(a.titleZh, b.titleZh)) ||
    (!!a.titleZh && titlesNearDuplicate(a.titleZh, b.title)) ||
    (!!b.titleZh && titlesNearDuplicate(a.title, b.titleZh));

  const fa = fingerprint(a);
  const fb = fingerprint(b);
  const namedHits = intersectSize(fa.namedKeys, fb.namedKeys);
  if (namedHits >= 1) return true;

  if (fa.namedKeys.size > 0 && fb.namedKeys.size > 0) {
    // Different named entities in the same window are different events,
    // unless the display titles themselves are near-duplicates.
    return titleHit;
  }

  if (titleHit) return true;

  const personHits = intersectSize(fa.persons, fb.persons);
  const themeHits = intersectSize(fa.themes, fb.themes);
  const titleScore = bestTitleScore(a, b);
  if (personHits >= 1 && (themeHits >= 3 || titleScore >= 0.35)) return true;

  const entityHits = intersectSize(entityNames(a), entityNames(b));
  const kw = jaccard(keywordSet(a), keywordSet(b));
  if (entityHits >= 1 && (titleScore >= 0.28 || kw >= 0.28)) return true;
  if (kw >= 0.45 && titleScore >= 0.28) return true;

  return false;
}

function parseJsonArray(value: string | null | undefined): unknown[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function storySignalsFromDocument(doc: NormalizedDocument): StorySignals {
  return {
    title: doc.title,
    content: doc.content ?? null,
    themes: doc.themes ?? null,
    publishedAt: doc.publishedAt,
  };
}

export function storySignalsFromArticle(row: {
  title: string;
  title_zh?: string | null;
  content?: string | null;
  published_at: string;
  keywords?: string | null;
  entities?: string | null;
}): StorySignals {
  const entities = parseJsonArray(row.entities).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const name = (item as { name?: unknown }).name;
    const type = (item as { type?: unknown }).type;
    if (typeof name !== "string" || !name.trim()) return [];
    return [
      {
        name,
        type: typeof type === "string" ? type : undefined,
      },
    ];
  });
  const keywords = parseJsonArray(row.keywords).filter(
    (item): item is string => typeof item === "string"
  );
  return {
    title: row.title,
    titleZh: row.title_zh ?? null,
    content: row.content ?? null,
    publishedAt: row.published_at,
    keywords,
    entities,
  };
}

/** Keep first item of each event cluster (caller should pre-sort by importance). */
export function collapseSimilarArticles<T extends {
  title: string;
  title_zh?: string | null;
  content?: string | null;
  published_at: string;
  keywords?: string | null;
  entities?: string | null;
}>(rows: T[]): T[] {
  const kept: T[] = [];
  const keptStories: StorySignals[] = [];
  for (const row of rows) {
    const story = storySignalsFromArticle(row);
    if (keptStories.some((seen) => isSameStory(story, seen))) continue;
    kept.push(row);
    keptStories.push(story);
  }
  return kept;
}

function windowStartIso(publishedAt: string): string {
  const t = Date.parse(publishedAt);
  const base = Number.isFinite(t) ? t : Date.now();
  return new Date(base - EVENT_WINDOW_MS).toISOString();
}

export async function isDuplicateDocument(
  db: Database,
  doc: NormalizedDocument,
  batchSeen: {
    urls: Set<string>;
    hashes: Set<string>;
    stories: StorySignals[];
  }
): Promise<DedupResult> {
  const urlKey = doc.url.toLowerCase();
  if (batchSeen.urls.has(urlKey)) {
    return { duplicate: true, reason: "url" };
  }

  if (batchSeen.hashes.has(doc.contentHash)) {
    return { duplicate: true, reason: "content_hash" };
  }

  const incoming = storySignalsFromDocument(doc);
  for (const seen of batchSeen.stories) {
    if (!isSameStory(incoming, seen)) continue;
    return {
      duplicate: true,
      reason: titlesNearDuplicate(incoming.title, seen.title)
        ? "title_similar"
        : "same_event",
    };
  }

  const byUrl = await db.queryFirst<{ id: string }>(
    "SELECT id FROM articles WHERE url = ? LIMIT 1",
    doc.url
  );
  if (byUrl) return { duplicate: true, reason: "url" };

  const byHash = await db.queryFirst<{ id: string }>(
    "SELECT id FROM articles WHERE content_hash = ? LIMIT 1",
    doc.contentHash
  );
  if (byHash) return { duplicate: true, reason: "content_hash" };

  const recent = await db.query<{
    title: string;
    title_zh: string | null;
    content: string | null;
    published_at: string;
    keywords: string | null;
    entities: string | null;
  }>(
    `SELECT title, title_zh, content, published_at, keywords, entities
     FROM articles
     WHERE published_at >= ?
     ORDER BY published_at DESC
     LIMIT ?`,
    windowStartIso(doc.publishedAt),
    RECENT_STORY_LIMIT
  );
  for (const row of recent) {
    const seen = storySignalsFromArticle(row);
    if (!isSameStory(incoming, seen)) continue;
    return {
      duplicate: true,
      reason: titlesNearDuplicate(incoming.title, seen.title)
        ? "title_similar"
        : "same_event",
    };
  }

  return { duplicate: false };
}

export function rememberInBatch(
  batchSeen: {
    urls: Set<string>;
    hashes: Set<string>;
    stories: StorySignals[];
  },
  doc: NormalizedDocument
): void {
  batchSeen.urls.add(doc.url.toLowerCase());
  batchSeen.hashes.add(doc.contentHash);
  batchSeen.stories.push(storySignalsFromDocument(doc));
}
