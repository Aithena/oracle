import type { NormalizedDocument } from "../../collectors/base/DataSourceAdapter";
import {
  AI_ENQUEUE_MIN_SCORE,
  hasHint,
  haystack,
  priorityFromScore,
  scoreSignals,
  type ScoreSignals,
} from "./preScore";

export type FilterPriority = "high" | "normal" | "low";

export interface FilterDecision {
  /** When false, skip save (missing required fields). */
  accept: boolean;
  priority: FilterPriority;
  reason?: string;
  /** 0–100 pre-score. */
  score: number;
}

export interface FilterSignals extends ScoreSignals {}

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

/**
 * Score-based filter. Articles are still saved unless required fields are missing.
 * Only score >= 80 (high) is eligible for the AI queue.
 */
export function filterSignals(signals: FilterSignals): FilterDecision {
  if (!signals.title.trim()) {
    return {
      accept: false,
      priority: "low",
      reason: "missing_required_fields",
      score: 0,
    };
  }
  if (signals.url !== undefined && !signals.url.trim()) {
    return {
      accept: false,
      priority: "low",
      reason: "missing_required_fields",
      score: 0,
    };
  }

  const text = haystack(signals);
  if (LOW_PRIORITY_HINTS.some((h) => hasHint(text, h))) {
    return {
      accept: true,
      priority: "low",
      reason: "low_priority_topic",
      score: 20,
    };
  }

  const scored = scoreSignals(signals);
  return {
    accept: true,
    priority: priorityFromScore(scored.score),
    reason: scored.reason,
    score: scored.score,
  };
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
    source: doc.source,
  });
}

export function shouldEnqueueForAi(decision: FilterDecision): boolean {
  return decision.accept && decision.score >= AI_ENQUEUE_MIN_SCORE;
}
