# 采集 → AI 队列：当前逻辑说明

> 用途：供 Codex 审阅并优化「进入 AI 队列」的数量。  
> 代码以仓库当前实现为准；冲突时以源码为准。  
> 相关精简笔记：`.cursor/ORACLE_V0.1.md`

---

## 1. 一句话

GDELT 采集后，经 **标准化 → 去重 → 优先级过滤** 写入 `articles` 表；**只有 `priority === "high"` 的记录**在入库时被标记为 `ai_status=pending`、`ai_priority=10`，即进入 AI 队列。AI 队列不是独立消息中间件，而是 D1 `articles` 表上的状态机。

---

## 2. 触发入口

| 入口 | 文件 | 行为 |
|------|------|------|
| Cron `*/15 * * * *` | `src/index.ts` → `scheduled()` | 先 `runAllGdeltCollectors()`，再 `runAiProcess()` |
| CLI | `scripts/collector-run.ts` | 手动采集，可选 `--source` / `--fixture` |
| API | `src/api/router.ts` | `POST /api/admin/collectors/run`、`POST /api/admin/source/{sourceId}/run` |
| AI 处理（消费队列） | `scripts/ai-process.ts`、API `POST /api/queue/process` | 与采集解耦，但 Cron 里串行自动执行 |

配置默认值（`src/config.ts`）：

- `COLLECTOR_INTERVAL_MINUTES` = 15
- `AI_BATCH_SIZE` = 20（每批最多处理 pending 条数）
- `MAX_AI_CONCURRENCY` = 3

---

## 3. 数据源

当前仅 GDELT 两个源（`src/collectors/schedule.ts`）：

| source_id | 说明 | 解析器 |
|-----------|------|--------|
| `gdelt_gkg` | Global Knowledge Graph | `src/collectors/gdelt/GkgCollector.ts` |
| `gdelt_events` | Event Export | `src/collectors/gdelt/EventCollector.ts` |

采集主编排：`src/collectors/runCollector.ts` → `runCollector()` / `runAllGdeltCollectors()`

### 3.1 单次采集规模

- 默认 `maxRecords = 200`（每个源、每次 run）
- GKG / Events 默认 `maxFiles = 1`（每次只拉 cursor 之后的一个 zip）
- cursor 存在 `source_state.last_cursor`；**采集成功才推进 cursor**，失败不跳游标

### 3.2 原始字段 → 过滤可用信号

**GKG**（`mapGkgRowToRaw`）：

- `title` = `sourceName — themes第一个分号段`（themes 为空则 fallback 为 record id）
- `content` = `Themes / Persons / Organizations` 拼接
- **无** `goldstein`、`eventCode`
- `themes` 写入 `NormalizedDocument.themes`

**Events**（`mapEventRowToRaw`）：

- `title` = `Actor1 / Actor2 (CAMEO xxx)`
- `content` = `Actors / Event: CAMEO:xxx`
- `eventCode`、`goldstein` 写入 NormalizedDocument
- `goldstein` 可用于数值阈值过滤

标准化：`src/processors/normalizer/normalizeDocument.ts`  
无效 URL / 缺 title → 丢弃，不计入 saved。

---

## 4. 采集流水线（逐条记录）

```
RawDocument
  → normalizeRawDocument()     无效则 filtered++
  → isDuplicateDocument()      重复则 duplicates++
  → filterDocument()           accept=false 则 filtered++，不写入
  → shouldEnqueueForAi()       决定 ai_status / ai_priority
  → insertArticle()            INSERT OR IGNORE
```

核心代码：`src/collectors/runCollector.ts` L122–157

```typescript
const decision = filterDocument(normalized);
if (!decision.accept) { stats.filtered++; continue; }
if (decision.priority !== "high") { stats.filtered++; }  // 统计用，normal/low 仍会保存

const enqueue = shouldEnqueueForAi(decision);
await insertArticle(db, normalized, {
  aiStatus: enqueue ? "pending" : "skipped",
  aiPriority: enqueue ? 10 : decision.priority === "low" ? -10 : 0,
});
```

### 4.1 去重（Dedup）

文件：`src/processors/dedup/dedup.ts`

三层，阈值 `titleSimilarity >= 0.85`（Jaccard on title tokens）：

1. **批次内**：URL、content_hash、标题相似
2. **库内**：`articles.url` 唯一、`content_hash` 索引
3. **同 source 最近 50 条标题**相似度

去重 **不影响** 是否入 AI 队列，只减少写入量。

---

## 5. 优先级过滤（决定是否入 AI 队列）

文件：`src/processors/filter/filterDocument.ts`

### 5.1 入队判定

```typescript
export function shouldEnqueueForAi(decision: FilterDecision): boolean {
  return decision.accept && decision.priority === "high";
}
```

**唯一自动入队条件：`priority === "high"`。**

### 5.2 过滤顺序（`filterSignals`）

对以下文本做 **小写 haystack** 拼接后匹配：

```
title + content + sourceName + themes + "cameo:{eventCode}"
```

| 步骤 | 条件 | 结果 | reason |
|------|------|------|--------|
| 1 | title 为空 | `accept=false`, `low` | missing_required_fields |
| 2 | url 传入且为空 | `accept=false`, `low` | missing_required_fields |
| 3 | 命中 LOW_PRIORITY_HINTS | `accept=true`, **`low`** | low_priority_topic |
| 4 | `\|goldstein\| >= 4` | `accept=true`, **`high`** | goldstein |
| 5 | CAMEO 根码 ∈ {13..20} | `accept=true`, **`high`** | cameo_impact |
| 6 | 命中 HIGH_PRIORITY_HINTS | `accept=true`, **`high`** | high_priority_topic |
| 7 | 其他 | `accept=true`, **`normal`** | — |

CAMEO 根码：取 eventCode 前两位数字；也可从 title 正则 `cameo[:\s]+(\d+)` 提取。

### 5.3 LOW_PRIORITY_HINTS（保存但 skipped，ai_priority=-10）

```
entertainment, celebrity, sports, football, movie, music, gossip, hollywood
```

### 5.4 HIGH_PRIORITY_HINTS（入队，ai_priority=10）

```
politics, political, election, geopolit, diplomacy, sanction,
economy, econ_, epu_, finance, financial, monetary, central bank,
inflation, tariff, market, trade, technology, semiconductor, cyber,
science, business, military, armedconflict, war, terror, nuclear,
energy, opec, climate, environment, health, pandemic, epidemic,
disaster, earthquake, protest, nato, treaty, ai
```

匹配规则（`hasHint`）：

- 含 `_` 或空格的 hint → 简单 `includes`
- 单词 hint → 正则 `(^|[^a-z0-9])hint([^a-z0-9]|$)`，避免部分子串误匹配（但 GDELT themes 仍可能大量命中）

### 5.5 入库后的 ai 字段映射

| filter 结果 | ai_status | ai_priority | ai_queued_at |
|-------------|-----------|-------------|--------------|
| high | `pending` | `10` | now |
| normal | `skipped` | `0` | null |
| low | `skipped` | `-10` | null |
| accept=false | 不写入 | — | — |

`insertArticle`：`src/db/articles.ts`  
文章 ID = `sha256(source|url)` 前 32 位；`INSERT OR IGNORE`。

---

## 6. AI 队列消费（采集之后）

文件：`src/processors/ai/processAiQueue.ts` → `runAiProcess()`

### 6.1 拉取

```sql
SELECT * FROM articles
WHERE ai_status = 'pending'
ORDER BY ai_priority DESC, collected_at ASC
LIMIT ?
```

索引：`migrations/0002_ai_queue.sql` → `idx_articles_ai_queue(ai_status, ai_priority DESC, collected_at ASC)`

### 6.2 二次过滤（处理前）

对每条 pending：

- `ai_priority >= 10` → **直接 eligible**（不再用 title+url 重评，避免 GKG 标题 `"domain — THEME"` 被误判 skip）
- 否则 → 仅用 `{ title, url }` 调 `filterSignals()`，不满足 `shouldEnqueueForAi` 则 `skipArticleAi()`

> 注意：正常采集路径下，入队记录已是 `ai_priority=10`，二次过滤通常不会削减数量。  
> 压缩入队量应主要改 **采集阶段的 `filterDocument`**。

### 6.3 Claim 与处理

1. `claimArticlesForProcessing()`：`pending → processing`（乐观锁）
2. 并发 `MAX_AI_CONCURRENCY=3` 调 LLM
3. 成功 → `completed`，写入 summary / keywords / title_zh 等
4. 失败 → 未达 `ai_max_attempts=3` 回 `pending`，否则 `failed`
5. 每次调用记 `ai_calls` 表

---

## 7. 手动重入队路径（非主流程）

| 操作 | 函数 | 条件 |
|------|------|------|
| 单条 retry | `retryArticleAi()` | API `POST /api/queue/{id}/retry` |
| 全部 failed 重试 | `retryAllFailed()` | |
| skipped 高优先级重试 | `retrySkippedHighPriority()` | `ai_status=skipped AND ai_priority>=10` |
| 缺中文标题重入队 | `requeueMissingChineseTitles()` | completed 且无 title_zh |
| 卡住 processing 重置 | `resetStuckProcessing()` | processing 且 updated_at 过旧 |

这些路径可能 **增加** AI 调用量，与「压缩入队」无关，但运维时需知晓。

---

## 8. 端到端流程图

```
[Cron / CLI / API]
       │
       ▼
runAllGdeltCollectors()
  ├─ gdelt_gkg   (≤200 records / run)
  └─ gdelt_events (≤200 records / run)
       │
       ▼
fetch zip → parse TSV → RawDocument[]
       │
       ▼
normalizeRawDocument ──null──► filtered（丢弃）
       │
       ▼
isDuplicateDocument ──dup──► duplicates（跳过）
       │
       ▼
filterDocument / filterSignals
  ├─ accept=false ──► filtered（不保存）
  ├─ priority=high ──► insert(pending, ai_priority=10)  ★ 入 AI 队列
  ├─ priority=normal ► insert(skipped, ai_priority=0)
  └─ priority=low ──► insert(skipped, ai_priority=-10)
       │
       ▼
upsertSourceState(cursor)   // 采集完成
       │
       ▼
runAiProcess()              // Cron 自动 / 手动
  listPending → claim → LLM → completed|failed|requeued
```

---

## 9. 入队量驱动因素（优化关注点）

以下为 **当前实现下可能导致 AI 入队偏多** 的结构原因，供 Codex 针对性收紧：

### 9.1 GKG 对主题词匹配过宽

- GKG **没有** Goldstein / CAMEO，几乎完全依赖 `HIGH_PRIORITY_HINTS` 与 `themes` 字段。
- GDELT themes 命名空间极大（如 `ECON_*`、`EPU_*`、`TAX_*`），大量记录会命中 `econ_`、`market`、`trade`、`business` 等 hint。
- GKG title 常是 `"SourceName — 第一个 theme"`，单个 theme 片段即可触发 high。

### 9.2 Events 的 Goldstein / CAMEO 阈值较松

- `|goldstein| >= 4` 即 high（Events 规模下命中面可能较大）。
- CAMEO 根码 13–20 整段视为 high impact（威胁 → 大规模暴力），范围较宽。

### 9.3 高低优先级不对称

- LOW 仅 8 个娱乐/体育类 hint；未命中则默认 **normal 或 high**，不是 low。
- 缺少「明确低价值」兜底，normal 与 high 之间的边界完全靠 HIGH hints 是否命中。

### 9.4 采集量 × 频率

- 每 15 分钟 × 2 源 × 最多 200 条/源 ≈ 理论上限 **400 条/run**（去重后更少）。
- 若 high 占比 30%，每 run 约 120 条 pending；AI 批大小 20，需多轮 `runAiProcess` 才能消化。

### 9.5 二次过滤几乎不削减

- 采集已打 `ai_priority=10` 的记录在处理阶段 **免复检**，process 阶段无额外 quota。

### 9.6 无全局限流 / 无每 run 入队上限

- 没有「每 cron 最多 N 条入 AI」的 cap。
- 没有按 source、按 theme、按域名分流配额。

---

## 10. 可调的优化杠杆（建议 Codex 评估）

以下仅为方向，**尚未实现**：

| 杠杆 | 说明 | 主要改动位置 |
|------|------|--------------|
| 收紧 HIGH hints | 缩小词表；`_` 类 hint 改为精确 theme 前缀匹配 | `filterDocument.ts` |
| 提高 Events 阈值 | 如 Goldstein ≥ 6；缩小 CAMEO 根码集合 | `filterDocument.ts` |
| GKG / Events 分策略 | GKG 更严（仅强 theme），Events 保留结构化信号 | `filterDocument.ts` 或分源 wrapper |
| 引入评分制 | high 改为 score ≥ T，而非任一 hint 命中 | 新模块 + `shouldEnqueueForAi` |
| 每 run 入队 cap | 按 score 排序取 top-K | `runCollector.ts` |
| 域名 / 来源过滤 | 低质量源直接 skipped | filter 或 normalize 阶段 |
| 时间窗 dedup | 同 theme/actor 24h 内只入队 1 条 | 新 dedup 或 DB 查询 |
| 处理阶段 quota | 即使 pending 很多，每批只处理 N 条 high | `processAiQueue.ts` + 配置 |
| 统计 reason 分布 | 采集时记录 `filter_reason`，便于量化哪条规则贡献最大 | `runCollector` stats / DB 字段 |

---

## 11. 关键文件索引

| 模块 | 路径 |
|------|------|
| Cron 编排 | `src/index.ts` |
| 采集主编排 | `src/collectors/runCollector.ts` |
| GKG 解析 | `src/collectors/gdelt/GkgCollector.ts` |
| Events 解析 | `src/collectors/gdelt/EventCollector.ts` |
| 标准化 | `src/processors/normalizer/normalizeDocument.ts` |
| 去重 | `src/processors/dedup/dedup.ts` |
| **优先级过滤（核心）** | `src/processors/filter/filterDocument.ts` |
| AI 消费 | `src/processors/ai/processAiQueue.ts` |
| 文章 / 队列 DB | `src/db/articles.ts` |
| AI 队列 schema | `migrations/0002_ai_queue.sql` |
| 单元测试（过滤行为） | `tests/unit/processors.test.ts` |

---

## 12. 测试用例（当前预期行为）

`tests/unit/processors.test.ts`：

- 娱乐 celebrity → `low`，不入队
- technology semiconductor → `high`，入队
- CAMEO 193 + goldstein -10 → `high`，入队
- 普通社区公告 → `normal`，不入队

优化后应同步更新这些测试及集成测试 `tests/integration/collector.test.ts`、`tests/integration/aiProcess.test.ts`。

---

## 13. 给 Codex 的任务表述（可直接复制）

> 在 **不破坏**「Collector 与 AI 解耦、Local First、仅 GDELT 数据源」前提下，审阅 `.cursor/AI_QUEUE_INGEST_LOGIC.md` 与 `src/processors/filter/filterDocument.ts`，提出并实现方案 **压缩进入 AI 队列（`ai_status=pending`）的数量**，优先改采集阶段过滤；给出改动前后预估、必要 metrics（如按 `filter reason` 分布），并更新相关测试。

---

*文档生成依据：仓库当前源码。最后对照 commit 时间：2026-08-26。*
