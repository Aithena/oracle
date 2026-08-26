export type ScorePriority = "high" | "normal" | "low";

export interface ScoreSignals {
  title: string;
  url?: string;
  content?: string | null;
  sourceName?: string | null;
  themes?: string | null;
  goldstein?: number | null;
  eventCode?: string | null;
  source?: string | null;
}

/** Product buckets: 0–49 low, 50–79 normal, 80–100 high. */
export const SCORE_NORMAL_MIN = 50;
export const SCORE_HIGH_MIN = 80;
export const AI_ENQUEUE_MIN_SCORE = SCORE_HIGH_MIN;

const VERY_STRONG_HINTS = [
  "armedconflict",
  "war",
  "terror",
  "nuclear",
  "sanction",
  "semiconductor",
  "cyber",
  "pandemic",
  "epidemic",
  "earthquake",
  "nato",
  "opec",
  "central bank",
];

const STRONG_HINTS = [
  "military",
  "geopolit",
  "diplomacy",
  "treaty",
  "inflation",
  "tariff",
  "monetary",
];

const WEAK_HINTS = [
  "politics",
  "political",
  "election",
  "economy",
  "econ_",
  "epu_",
  "finance",
  "financial",
  "market",
  "trade",
  "technology",
  "science",
  "business",
  "energy",
  "climate",
  "environment",
  "health",
  "disaster",
  "protest",
  "ai",
];

const GENERIC_FIRST_THEME =
  /^(TAX_|CRISISLEX_|UNGP_|SOC_|MEDIA_|GENERAL_|MANMADE_|ECON_STOCKMARKET|EDUCATION|LEADER|APPOINTMENT|KILL$)/i;

const QUALITY_HOSTS = [
  "reuters.com",
  "apnews.com",
  "bloomberg.com",
  "bbc.",
  "ft.com",
  "wsj.com",
  "nytimes.com",
  "theguardian.com",
  "aljazeera.com",
  "npr.org",
  "economist.com",
];

const MAJOR_ACTORS =
  /\b(united states|usa|u\.s\.|china|chn|russia|rus|nato|ukraine|israel|iran)\b/i;

export interface PreScoreResult {
  score: number;
  reason: string;
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function priorityFromScore(score: number): ScorePriority {
  if (score >= SCORE_HIGH_MIN) return "high";
  if (score >= SCORE_NORMAL_MIN) return "normal";
  return "low";
}

export function haystack(signals: ScoreSignals): string {
  return [
    signals.title,
    signals.content ?? "",
    signals.sourceName ?? "",
    signals.themes ?? "",
    signals.eventCode ? `cameo:${signals.eventCode}` : "",
  ]
    .join("\n")
    .toLowerCase();
}

export function hasHint(text: string, hint: string): boolean {
  const needle = hint.toLowerCase();
  if (needle.includes("_") || needle.includes(" ")) {
    return text.includes(needle);
  }
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(text);
}

export function cameoRoot(code?: string | null): number | undefined {
  if (!code) return undefined;
  const digits = code.trim().match(/^\d{2}/);
  if (!digits) return undefined;
  const n = Number.parseInt(digits[0], 10);
  return Number.isFinite(n) ? n : undefined;
}

function themeSegments(signals: ScoreSignals): string[] {
  const fromField = signals.themes?.trim();
  const blob = fromField || signals.content || "";
  const themesPart = blob.match(/themes:\s*([^|]+)/i)?.[1] ?? blob;
  return themesPart
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
}

function firstTheme(signals: ScoreSignals): string {
  const segments = themeSegments(signals);
  if (segments[0]) return segments[0];
  const dash = signals.title.match(/\s+[—–-]\s+(.+)$/);
  return dash?.[1]?.trim() ?? "";
}

function hostFromUrl(url?: string): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isQualitySource(url?: string): boolean {
  const host = hostFromUrl(url);
  return QUALITY_HOSTS.some((item) => host.includes(item));
}

function isEvents(signals: ScoreSignals): boolean {
  if (signals.source === "gdelt_events") return true;
  return signals.goldstein != null || Boolean(signals.eventCode);
}

function firstMatching(text: string, hints: string[]): string | undefined {
  return hints.find((hint) => hasHint(text, hint));
}

function scoreGkg(signals: ScoreSignals): PreScoreResult {
  const text = haystack(signals);
  const first = firstTheme(signals).toLowerCase();
  const segments = themeSegments(signals).map((item) => item.toLowerCase());
  let score = 0;
  let reason = "weak_topic";

  const veryStrongFirst = firstMatching(first, VERY_STRONG_HINTS);
  const strongFirst = firstMatching(first, STRONG_HINTS);
  const weakFirst = firstMatching(first, WEAK_HINTS);
  const veryStrongTitle = firstMatching(signals.title.toLowerCase(), VERY_STRONG_HINTS);
  const veryStrongSegment = segments.some((seg) =>
    VERY_STRONG_HINTS.some((hint) => hasHint(seg, hint))
  );

  if (veryStrongFirst || veryStrongTitle) {
    score += SCORE_HIGH_MIN;
    reason = "high_priority_topic";
  } else if (veryStrongSegment) {
    score += 40;
    reason = "high_priority_topic";
  } else if (strongFirst) {
    score += 62;
    reason = "strong_topic";
  } else if (firstMatching(text, STRONG_HINTS)) {
    score += 36;
    reason = "strong_topic";
  } else if (weakFirst) {
    score += 28;
    reason = "weak_topic";
  } else if (firstMatching(text, WEAK_HINTS)) {
    score += 18;
    reason = "weak_topic";
  }

  if (isQualitySource(signals.url)) score += 8;
  const hasPersons = /persons:\s*\S/i.test(signals.content ?? "");
  const hasOrgs = /organizations:\s*\S/i.test(signals.content ?? "");
  if (hasPersons && hasOrgs) score += 4;

  if (GENERIC_FIRST_THEME.test(first.split(/[—–-]/)[0]?.trim() || first)) {
    if (!veryStrongFirst && !veryStrongTitle && !veryStrongSegment) {
      score = Math.min(score, 48);
      reason = "generic_theme";
    } else if (!veryStrongFirst && !veryStrongTitle) {
      score -= 12;
    }
  }

  return { score: clampScore(score), reason };
}

function scoreEvents(signals: ScoreSignals): PreScoreResult {
  const eventCode =
    signals.eventCode ?? signals.title.match(/cameo[:\s]+(\d+)/i)?.[1];
  const root = cameoRoot(eventCode);
  const goldstein = signals.goldstein;
  const absGold =
    typeof goldstein === "number" && Number.isFinite(goldstein)
      ? Math.abs(goldstein)
      : 0;

  let score = 0;
  let reason = "weak_topic";

  if (root !== undefined && root >= 18 && root <= 20) {
    score += SCORE_HIGH_MIN;
    reason = "cameo_impact";
  } else if (root !== undefined && root >= 13 && root <= 17) {
    score += 22;
    reason = "cameo_impact";
  }

  if (absGold >= 8) {
    score += 28;
    if (reason === "weak_topic") reason = "goldstein";
  } else if (absGold >= 6) {
    score += 18;
    if (reason === "weak_topic") reason = "goldstein";
  } else if (absGold >= 4) {
    score += 10;
    if (reason === "weak_topic") reason = "goldstein";
  }

  const actorText = `${signals.title}\n${signals.content ?? ""}`;
  if (MAJOR_ACTORS.test(actorText)) score += 8;

  const text = haystack(signals);
  if (firstMatching(text, VERY_STRONG_HINTS)) score += 8;

  return { score: clampScore(score), reason };
}

/** Rule score 0–100. Does not apply entertainment LOW short-circuit. */
export function scoreSignals(signals: ScoreSignals): PreScoreResult {
  if (isEvents(signals)) return scoreEvents(signals);
  return scoreGkg(signals);
}

export function selectTopKIndexes<T>(
  items: T[],
  cap: number,
  scoreOf: (item: T) => number
): Set<number> {
  const limit = Math.max(0, Math.floor(cap));
  const ranked = items
    .map((item, index) => ({ index, score: scoreOf(item) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((item) => item.index);
  return new Set(ranked);
}
