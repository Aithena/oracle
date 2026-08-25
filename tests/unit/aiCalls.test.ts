import { describe, expect, it } from "vitest";
import {
  parseChatMessages,
  toAiCallView,
} from "../../src/db/aiCalls";
import type { AiCallRow } from "../../src/db/types";
import { estimateTokens } from "../../src/ai/prompts";

describe("parseChatMessages", () => {
  it("keeps valid roles and drops junk", () => {
    const messages = parseChatMessages(
      JSON.stringify([
        { role: "system", content: "sys" },
        { role: "user", content: "hi" },
        { role: "assistant", content: "ok" },
        { role: "tool", content: "nope" },
        { role: "user" },
      ])
    );
    expect(messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "hi" },
      { role: "assistant", content: "ok" },
    ]);
  });

  it("returns empty for invalid json", () => {
    expect(parseChatMessages("not-json")).toEqual([]);
  });
});

describe("toAiCallView", () => {
  it("maps row fields to api view", () => {
    const row: AiCallRow = {
      id: "c1",
      article_id: "a1",
      article_title: "Hello",
      provider: "real",
      model: "deepseek-chat",
      status: "ok",
      started_at: "2026-08-26T00:00:00.000Z",
      finished_at: "2026-08-26T00:00:01.000Z",
      duration_ms: 1000,
      prompt_tokens: 12,
      completion_tokens: 34,
      total_tokens: 46,
      messages_json: JSON.stringify([{ role: "user", content: "hi" }]),
      response_text: "{}",
      error_message: null,
      process_run_id: "ai_1",
      http_status: 200,
      finish_reason: "stop",
    };
    const view = toAiCallView(row);
    expect(view.articleId).toBe("a1");
    expect(view.promptTokens).toBe(12);
    expect(view.messages).toEqual([{ role: "user", content: "hi" }]);
  });
});

describe("estimateTokens", () => {
  it("estimates from character length", () => {
    expect(estimateTokens("abcd")).toBe(1);
    expect(estimateTokens("abcdefgh")).toBe(2);
  });
});
