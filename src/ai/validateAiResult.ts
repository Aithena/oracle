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

  const title_zh = asNonEmptyString(value.title_zh, "title_zh");
  const summary = asNonEmptyString(value.summary, "summary");
  const key_points = asStringArray(value.key_points, "key_points", 3, 5);
  const keywords = asStringArray(value.keywords, "keywords", 5, 10);

  if (!Array.isArray(value.entities) || value.entities.length < 1) {
    throw new AiValidationError("entities must be a non-empty array");
  }

  const entities = value.entities.map((entity, i) => {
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

  const category = asNonEmptyString(value.category, "category");
  if (!CATEGORIES.includes(category as Category)) {
    throw new AiValidationError(`category is invalid: ${category}`);
  }

  if (typeof value.importance !== "number" || Number.isNaN(value.importance)) {
    throw new AiValidationError("importance must be a number");
  }
  if (value.importance < 0 || value.importance > 1) {
    throw new AiValidationError("importance must be between 0.0 and 1.0");
  }

  return {
    title_zh,
    summary,
    key_points,
    keywords,
    entities,
    category: category as Category,
    importance: value.importance,
  };
}
