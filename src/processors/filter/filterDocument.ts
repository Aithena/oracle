import type { NormalizedDocument } from "../../collectors/base/DataSourceAdapter";

export type FilterPriority = "high" | "normal" | "low";

export interface FilterDecision {
  /** When false, skip save (missing required fields). */
  accept: boolean;
  priority: FilterPriority;
  reason?: string;
}

export interface FilterSignals {
  title: string;
  url?: string;
  content?: string | null;
  sourceName?: string | null;
  themes?: string | null;
  goldstein?: number | null;
  eventCode?: string | null;
}

const LOW_PRIORITY_HINTS = [
  "entertainment",
  "celebrity",
  "sports",
  "football",
  "movie",
  "music",
  "gossip",
  "hollywood",
];

/** Topic tokens that count as high-value for AI (word / theme fragment). */
const HIGH_PRIORITY_HINTS = [
  "politics",
  "political",
  "election",
  "geopolit",
  "diplomacy",
  "sanction",
  "economy",
  "econ_",
  "epu_",
  "finance",
  "financial",
  "monetary",
  "central bank",
  "inflation",
  "tariff",
  "market",
  "trade",
  "technology",
  "semiconductor",
  "cyber",
  "science",
  "business",
  "military",
  "armedconflict",
  "war",
  "terror",
  "nuclear",
  "energy",
  "opec",
  "climate",
  "environment",
  "health",
  "pandemic",
  "epidemic",
  "disaster",
  "earthquake",
  "protest",
  "nato",
  "treaty",
  "ai",
];

/** CAMEO root codes with material geopolitical impact (threaten → mass violence). */
const HIGH_IMPACT_CAMEO_ROOTS = new Set([13, 14, 15, 16, 17, 18, 19, 20]);

function haystack(signals: FilterSignals): string {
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

function hasHint(text: string, hint: string): boolean {
  const needle = hint.toLowerCase();
  if (needle.includes("_") || needle.includes(" ")) {
    return text.includes(needle);
  }
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(text);
}

function cameoRoot(code?: string | null): number | undefined {
  if (!code) return undefined;
  const digits = code.trim().match(/^\d{2}/);
  if (!digits) return undefined;
  const n = Number.parseInt(digits[0], 10);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Soft filter: never hard-deletes by default; marks low-priority entertainment-like content.
 * Only `priority === "high"` should enter the AI queue.
 */
export function filterSignals(signals: FilterSignals): FilterDecision {
  if (!signals.title.trim()) {
    return { accept: false, priority: "low", reason: "missing_required_fields" };
  }
  if (signals.url !== undefined && !signals.url.trim()) {
    return { accept: false, priority: "low", reason: "missing_required_fields" };
  }

  const text = haystack(signals);
  if (LOW_PRIORITY_HINTS.some((h) => hasHint(text, h))) {
    return { accept: true, priority: "low", reason: "low_priority_topic" };
  }

  const eventCode =
    signals.eventCode ??
    signals.title.match(/cameo[:\s]+(\d+)/i)?.[1];

  const goldstein = signals.goldstein;
  if (
    typeof goldstein === "number" &&
    Number.isFinite(goldstein) &&
    Math.abs(goldstein) >= 4
  ) {
    return { accept: true, priority: "high", reason: "goldstein" };
  }

  const root = cameoRoot(eventCode);
  if (root !== undefined && HIGH_IMPACT_CAMEO_ROOTS.has(root)) {
    return { accept: true, priority: "high", reason: "cameo_impact" };
  }

  if (HIGH_PRIORITY_HINTS.some((h) => hasHint(text, h))) {
    return { accept: true, priority: "high", reason: "high_priority_topic" };
  }

  return { accept: true, priority: "normal" };
}

export function filterDocument(doc: NormalizedDocument): FilterDecision {
  return filterSignals({
    title: doc.title,
    url: doc.url,
    content: doc.content,
    sourceName: doc.sourceName,
    themes: doc.themes,
    goldstein: doc.goldstein,
    eventCode: doc.eventCode,
  });
}

export function shouldEnqueueForAi(decision: FilterDecision): boolean {
  return decision.accept && decision.priority === "high";
}
