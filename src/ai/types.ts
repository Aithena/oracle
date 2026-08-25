export const ENTITY_TYPES = [
  "PERSON",
  "ORGANIZATION",
  "COMPANY",
  "COUNTRY",
  "LOCATION",
  "PRODUCT",
  "TECHNOLOGY",
  "POLICY",
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export const CATEGORIES = [
  "politics",
  "economy",
  "finance",
  "technology",
  "science",
  "business",
  "energy",
  "military",
  "geopolitics",
  "society",
  "health",
  "environment",
  "natural_disaster",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export interface AiEntity {
  name: string;
  type: EntityType;
}

export interface AIResult {
  /** Short Chinese headline for UI display. */
  title_zh: string;
  summary: string;
  key_points: string[];
  keywords: string[];
  entities: AiEntity[];
  category: Category;
  importance: number;
}

/** Minimal document payload passed into AI providers. */
export interface AIDocumentInput {
  id: string;
  source: string;
  title: string;
  url: string;
  publishedAt: string;
  language: string;
  sourceName?: string;
  content?: string;
}

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface AICallMeta {
  model: string | null;
  messages: ChatMessage[];
  responseText: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  durationMs: number;
  finishReason: string | null;
  httpStatus: number | null;
}

export interface AISummarizeOutcome {
  result: AIResult;
  call: AICallMeta;
}
