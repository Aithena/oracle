import type { ArticleRow } from "../db/types";
import type { AIDocumentInput } from "../ai/types";
import { buildRadarContentFallback } from "./radarContent";

export function articleToAiInput(article: ArticleRow): AIDocumentInput {
  return {
    id: article.id,
    source: article.source,
    title: article.title,
    url: article.url,
    publishedAt: article.published_at,
    language: article.language ?? "und",
    content: buildRadarContentFallback(article),
  };
}
