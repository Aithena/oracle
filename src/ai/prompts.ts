import type { AIDocumentInput, ChatMessage } from "./types";

export const SYSTEM_PROMPT = `你是 ORACLE 全球信息分析器。面向中文读者。只输出严格 JSON（不要 Markdown）。

所有面向用户的文字必须使用简体中文（title_zh、summary、key_points、keywords、entities.name）。
即使原文是英文或其他语言，也要翻译/改写成通顺中文；不要照抄外文标题或主题代码。

字段：
title_zh（必填：一句简短中文标题，不超过40字，让普通人一看就懂）,
summary（中文1-2句，客观陈述来源事实，不推测不预测）,
key_points（3-5条中文短句，每条尽量少于40字）,
keywords（5-10个中文关键词）,
entities（[{name,type}]，name 尽量用中文常用译名；type 只能是 PERSON|ORGANIZATION|COMPANY|COUNTRY|LOCATION|PRODUCT|TECHNOLOGY|POLICY）,
category（只能是 politics|economy|finance|technology|science|business|energy|military|geopolitics|society|health|environment|natural_disaster|other）,
importance（0到1的数字，表示对世界状态潜在影响，不是媒体热度）。`;

export function buildUserPayload(document: AIDocumentInput): Record<string, unknown> {
  return {
    title: document.title,
    source: document.source,
    sourceName: document.sourceName,
    publishedAt: document.publishedAt,
    language: document.language,
    url: document.url,
    content: document.content ?? "",
  };
}

export function buildAiMessages(document: AIDocumentInput): ChatMessage[] {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: `请分析以下信息并返回 JSON：\n${JSON.stringify(buildUserPayload(document))}`,
    },
  ];
}

/** Rough local estimate when the provider does not return usage. */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
