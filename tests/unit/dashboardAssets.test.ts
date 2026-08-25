import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("dashboard frontend", () => {
  it("ships vue app shell and routes against worker assets", () => {
    const home = readFileSync(resolve("web/src/views/HomeView.vue"), "utf8");
    const queue = readFileSync(resolve("web/src/views/QueueView.vue"), "utf8");
    const history = readFileSync(resolve("web/src/views/HistoryView.vue"), "utf8");
    const sources = readFileSync(resolve("web/src/views/SourcesView.vue"), "utf8");
    const layout = readFileSync(resolve("web/src/layouts/AppLayout.vue"), "utf8");
    const client = readFileSync(resolve("web/src/api/client.ts"), "utf8");
    const html = readFileSync(resolve("web/index.html"), "utf8");
    const wrangler = readFileSync(resolve("wrangler.toml"), "utf8");
    const styles = readFileSync(resolve("web/src/styles/global.less"), "utf8");

    expect(html).toContain("ORACLE");
    expect(html).toContain("World Intelligence");
    expect(styles).toContain("--accent");
    expect(home).toContain("WORLD INTELLIGENCE");
    expect(client).toContain("/api/stats");
    expect(client).toContain("/api/articles");
    expect(client).toContain("excludeSkipped");
    expect(queue).toContain("AI 处理队列");
    expect(queue).toContain("重置卡住的处理中任务");
    expect(history).toContain("拉取历史");
    expect(sources).toContain("立即拉取");
    expect(sources).not.toContain("拉取历史");
    expect(layout).toContain('label: "拉取历史"');
    expect(layout).toContain("collect-strip");
    expect(client).toContain("/api/queue");
    expect(client).toContain("/api/collector-runs");
    expect(client).toContain("/api/collector-status");
    expect(client).toContain("/api/admin/collectors/run");
    expect(wrangler).toContain("./web/dist");
  });
});
