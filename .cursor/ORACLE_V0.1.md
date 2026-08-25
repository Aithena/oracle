# ORACLE V0.1 — Cursor 工作笔记

> 来源：`.codex/ORACLE V0.1 — 全球信息采集与智能摘要系统完整技术规范.md`  
> 本文是精简可执行版；冲突时以产品意图为准，细节可回查原规范。

---

## 一句话

**本地先跑通的全球信息管道**：GDELT → 标准化/去重/过滤 → AI 摘要 → D1 → API → 简易 Dashboard。  
V0.1 **不做预测**；最终部署平台是 Cloudflare，但开发必须 Local First。

---

## 产品边界

| 要回答 | 不要做 |
|--------|--------|
| 今天世界发生了什么？ | 预测未来 |
| 哪些值得关注？为什么？ | 多数据源（SEC/FRED/社交等） |
| 人物/组织/国家/地点？领域？来源？ | 完整 Event Clustering / 向量库 |
| 稳定 24×7 数据管道 | 一上来就上 Production |

长期愿景：世界状态 → 趋势 → 可校准的概率预测。V0.1 只铺管道。

---

## 硬约束（违反即错）

1. **Local First**：本地 Mock → 真实 GDELT → 真实 AI → 本地稳定（24h，再 3–7 天）→ Staging → Production。禁止跳过本地直接写生产。
2. **一次只做一个 Phase**；做完报告并等待确认，再进下一 Phase。
3. **不擅自加**：预测、Redis、Postgres、ES、Kafka、K8s、向量库、R2、额外数据源、不必要功能。
4. **Secret** 只走环境变量 / Cloudflare Secret；禁止进源码、Git、前端。
5. **业务逻辑与 Cloudflare API 解耦**（Database / AIProvider / DataSourceAdapter 抽象）；Local 与 CF 共用同一套逻辑。
6. **Collector 不等 AI**：先入库 `ai_status=pending`，另进程/任务处理 AI。
7. **不镜像全量 GDELT**；只处理当前需要的数据。不为 AI 大量抓取受版权保护全文。

---

## 技术栈

- TS + Cloudflare Workers + Wrangler
- DB：Cloudflare D1（本地 Local D1 / SQLite）
- 数据源 V0.1：**仅 GDELT**（GKG + Events）
- AI：Provider Adapter（`MockAIProvider` / `RealAIProvider`）
- V0.1 不需要 R2

---

## 管道（心智模型）

```
Cron / npm run collector:run
  → 读 source_state.cursor
  → 拉 GDELT → 校验
  → Normalize → Dedup(URL / contentHash / 标题近似) → Filter
  → 写 articles (ai_status=pending) → 更新 cursor
独立：AI Worker 取 pending → summarize → 校验 schema → completed|failed
API → Dashboard
```

断点：失败后从**失败点 cursor**继续，不跳到“现在”，不从头全量重抓。  
网络 Retry：约 10s → 30s → 2min；3 次失败则记错、source degraded，等下次 Cron。  
生产 Cron：**每 15 分钟**；本地用手动命令，不依赖真实 Cron。

---

## 核心类型（摘要）

**RawDocument**：source, sourceId, title?, url?, publishedAt?, language?, rawPayload?

**NormalizedDocument**：source, sourceDocumentId, title, url, publishedAt, collectedAt, language, sourceName?, sourceCountry?, content?, contentHash

**AIResult（严格 JSON，禁止 Markdown）**：
- summary：中文 1–2 句，只陈述来源事实
- key_points：3–5 条，尽量 <40 汉字
- keywords：5–10
- entities：`{name, type}` — PERSON | ORGANIZATION | COMPANY | COUNTRY | LOCATION | PRODUCT | TECHNOLOGY | POLICY
- category：固定枚举（politics/economy/finance/technology/science/business/energy/military/geopolitics/society/health/environment/natural_disaster/other）
- importance：0.0–1.0（对世界状态潜在影响，非媒体热度）

AI 输入优先：标题、来源、时间、语言、正文/摘要（无正文则用 GDELT 可得文本）。

**ai_status**：pending → processing → completed | failed

**Article ≠ Event**：多篇报道可对应同一事件；V0.1 表结构预留 `articles` / `events`，不实现完整聚类。

---

## 数据库（最小）

**articles**：id, source, source_document_id, title, url, published_at, collected_at, language, summary, key_points, keywords, entities, category, importance, content_hash, ai_status, created_at, updated_at  
（JSON 字段暂用 TEXT）

**source_state**：source_id PK, last_cursor, last_success_at, last_record_count, last_error, status, updated_at

索引：published_at, category, importance, content_hash, ai_status

去重三层：URL → SHA-256(title+content) → 标题近似（简单相似度即可，不要 Embedding）

Filter：高价值领域优先；娱乐等可标 low priority，**不要一开始硬删**。

---

## API（必须）

```
GET  /api/articles          # page, pageSize, category, keyword, importanceMin, from, to, source
GET  /api/articles/:id
GET  /api/categories
GET  /api/keywords
GET  /api/stats
GET  /api/sources
GET  /api/sources/:id/status
POST /api/admin/source/:id/run
```

列表排序：importance DESC, published_at DESC

---

## Dashboard（够用即可）

首页：WORLD INTELLIGENCE + 今日信息 / 高价值 / AI 成功率 / 数据源健康 + 最新重点列表  
详情：摘要、重点、关键词、实体、分类、重要度、原文链接  
Source Monitor：HEALTHY / DEGRADED / DOWN + last success / records / errors / latency

---

## 环境变量

本地默认：`ENVIRONMENT=local`，`GDELT_MODE=mock`，`AI_PROVIDER=mock`  
另：`AI_API_KEY`，`AI_MODEL`，`MAX_AI_CONCURRENCY=3`，`AI_BATCH_SIZE=20`  
生产：`ENVIRONMENT=production`，`GDELT_MODE=real`，`AI_PROVIDER=real`

测试模式：A Mock+Mock | B Real GDELT+Mock AI | C Real+Real（皆 Local D1）

Fixtures：`tests/fixtures/gdelt/{normal,empty,duplicate,invalid,large}.json`

---

## 目录骨架

```
src/
  index.ts
  collectors/base/DataSourceAdapter.ts
  collectors/gdelt/{GdeltAdapter,GdeltClient,GkgCollector,EventCollector}.ts
  processors/{normalizer,dedup,filter,ai}/
  ai/{AIProvider,MockAIProvider,RealAIProvider}.ts
  db/{articles,sourceState,migrations}/
  api/  scheduler/  utils/
tests/{unit,integration,fixtures/{gdelt,ai}}/
migrations/  public/
package.json  tsconfig.json  wrangler.toml
```

## 必备 npm 能力（名可变，能力要有）

`dev` | `test` | `test:unit` | `test:integration` | `db:migrate` | `collector:run` | `ai:process`

---

## 分阶段（严格顺序）

| Phase | 内容 | 验收要点 |
|-------|------|----------|
| 1 Infrastructure | Worker、D1、migration、logger、config、测试框架、基础 API | `npm run dev` / migrate / test |
| 2 GDELT | Adapter、GKG/Events、cursor、retry、normalize、dedup、save | `collector:run` 真数据 |
| 3 AI | Mock/Real、queue、校验、全字段输出 | pending→completed |
| 4 API | articles/stats/categories/keywords/sources/admin run | 查询与过滤可用 |
| 5 Dashboard | 首页、列表、详情、monitor、stats | 本地可看 |
| 6 Stability | 本地 24h → 3–7 天 | 成功率/重复率/错误/体积 |
| 7 Cloudflare | Staging → Production | 仅 checklist 全过之后 |

**Phase 完成后报告模板**：完成内容 / 改动与新增文件 / 测试命令与结果 / 已知问题 / 下一阶段计划。然后 **停，等确认**。

---

## 部署前 Checklist（全勾才允许 Staging）

Local Worker/D1、Mock+Real GDELT、Mock+Real AI、Dedup、Cursor、Retry、AI Queue、API、Dashboard、Source Monitor、自动化测试、本地 ≥24h。

生产安全：HTTPS、API 鉴权、Secret、Rate Limit、参数化 SQL、输入与 AI 输出校验、管理接口保护。

---

## 日志 / Metrics（Collector 每次 run）

runId, source, started/finished, fetched, normalized, duplicates, filtered, saved, aiPending, errors, duration  
指标同名：articles_* / ai_processed|failed / source_errors / processing_latency

---

## 质量底线

TS strict；少用 `any`；输入/Schema 校验；参数化 SQL；Timeout + Retry + Error Handling；Unit + Integration。

---

## 当前执行指令

**现在只做 Phase 1 — Infrastructure。**  
不要实现 GDELT / AI / Dashboard / Phase 2+。  
做完按报告模板停止，等待用户下一步指令。

---

## 路线图（勿提前实现）

V0.2 多源 → V0.3 事件聚类/实体对齐 → V0.4 世界状态与趋势 → V0.5 预测 → V1.0 回测与校准
