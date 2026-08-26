import {
  CATEGORIES,
  ENTITY_TYPES,
  type AIResult,
  type Category,
  type EntityType,
} from "./types";

export class AiValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiValidationError";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new AiValidationError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function asStringArray(
  value: unknown,
  field: string,
  min: number,
  max: number
): string[] {
  if (!Array.isArray(value)) {
    throw new AiValidationError(`${field} must be an array`);
  }
  if (value.length < min || value.length > max) {
    throw new AiValidationError(
      `${field} must contain ${min}–${max} items (got ${value.length})`
    );
  }
  return value.map((item, i) => asNonEmptyString(item, `${field}[${i}]`));
}

function normalizeImportance(value: unknown): number {
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    if (!Number.isNaN(parsed)) value = parsed;
  }
  if (typeof value !== "number" || Number.isNaN(value)) return 0.5;
  if (value > 1 && value <= 10) return value / 10;
  if (value > 10) return 1;
  if (value < 0) return 0;
  return value;
}

function flattenEntities(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [];
  const out: unknown[] = [];
  const walk = (items: unknown[]): void => {
    for (const item of items) {
      if (Array.isArray(item)) walk(item);
      else if (isObject(item)) out.push(item);
    }
  };
  walk(value);
  return out;
}

/** Fix common small-model typos before strict validation. */
export function coerceAiResultObject(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const coerced: Record<string, unknown> = { ...raw };

  if (coerced.title_zh == null) {
    const alt = coerced.title_z ?? coerced.titleZh;
    if (typeof alt === "string" && alt.trim()) coerced.title_zh = alt;
  }

  if (typeof coerced.category !== "string" || !coerced.category.trim()) {
    const alt = coerced.category_z ?? coerced.categoryZ;
    if (typeof alt === "string") {
      const cleaned = alt.replace(/[^a-z_]/gi, "").toLowerCase();
      if (cleaned) coerced.category = cleaned;
    }
  }

  coerced.importance = normalizeImportance(coerced.importance);
  coerced.entities = flattenEntities(coerced.entities);

  return coerced;
}

function resolveCategory(value: unknown): Category {
  const raw = asNonEmptyString(value, "category").toLowerCase();
  if (CATEGORIES.includes(raw as Category)) return raw as Category;
  return "other";
}

/**
 * Parse + validate AI JSON. Rejects Markdown wrappers and out-of-range fields.
 */
export function parseAndValidateAiResult(raw: unknown): AIResult {
  let value = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    const unfenced = trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    try {
      value = JSON.parse(unfenced) as unknown;
    } catch {
      throw new AiValidationError("AI output is not valid JSON");
    }
  }

  if (!isObject(value)) {
    throw new AiValidationError("AI output must be a JSON object");
  }

  const normalized = coerceAiResultObject(value);

  const title_zh = asNonEmptyString(normalized.title_zh, "title_zh");
  const summary = asNonEmptyString(normalized.summary, "summary");
  const key_points = asStringArray(normalized.key_points, "key_points", 3, 5);
  const keywords = asStringArray(normalized.keywords, "keywords", 5, 10);

  const entityList = flattenEntities(normalized.entities);
  if (entityList.length < 1) {
    throw new AiValidationError("entities must be a non-empty array");
  }

  const entities = entityList.map((entity, i) => {
    if (!isObject(entity)) {
      throw new AiValidationError(`entities[${i}] must be an object`);
    }
    const name = asNonEmptyString(entity.name, `entities[${i}].name`);
    const typeRaw = asNonEmptyString(entity.type, `entities[${i}].type`);
    if (!ENTITY_TYPES.includes(typeRaw as EntityType)) {
      throw new AiValidationError(
        `entities[${i}].type is invalid: ${typeRaw}`
      );
    }
    return { name, type: typeRaw as EntityType };
  });

  const category = resolveCategory(normalized.category);

  const importance = normalized.importance;
  if (typeof importance !== "number" || Number.isNaN(importance)) {
    throw new AiValidationError("importance must be a number");
  }
  if (importance < 0 || importance > 1) {
    throw new AiValidationError("importance must be between 0.0 and 1.0");
  }

  return {
    title_zh,
    summary,
    key_points,
    keywords,
    entities,
    category,
    importance,
  };
}
