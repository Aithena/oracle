import type { ArticleRow } from "../db/types";

/**
 * When DB has no GDELT metadata (legacy rows), derive radar hints from title + URL.
 */
export function buildRadarContentFallback(article: ArticleRow): string | undefined {
  const stored = article.content?.trim();
  if (stored) return stored;

  const parts: string[] = [];

  const title = article.title.trim();
  const dash = title.match(/^(.+?)\s*[—–-]\s*(.+)$/);
  if (dash) {
    parts.push(`Source: ${dash[1]!.trim()}`);
    parts.push(`Themes: ${dash[2]!.trim()}`);
  } else if (title) {
    parts.push(`Title: ${title}`);
  }

  try {
    const url = new URL(article.url);
    const slug = url.pathname.split("/").filter(Boolean).pop();
    if (slug) {
      parts.push(
        `URL context: ${decodeURIComponent(slug).replace(/[-_+.]/g, " ").trim()}`
      );
    }
  } catch {
    // ignore bad URL
  }

  return parts.length > 0 ? parts.join(" | ") : undefined;
}
