# ORACLE V0.1
## 全球信息采集与智能摘要系统

**Version:** 0.1.0  
**Status:** Development  
**Development Strategy:** Local First → Cloudflare Later  
**Primary Runtime:** Cloudflare Workers  
**Primary Database:** Cloudflare D1  
**Primary Data Source:** GDELT  
**Primary Language:** TypeScript

---

# 1. 项目定位

ORACLE 是一个长期运行的全球信息观察系统。

最终目标：

> 持续采集全球发生的事件，从大量信息中提取高价值内容，长期积累世界状态数据，并最终利用这些历史数据发现趋势、识别变化、进行未来预测。

但是：

## V0.1 不做预测。

V0.1 只解决：

```text
全球信息
    ↓
持续采集
    ↓
数据标准化
    ↓
去重
    ↓
基础过滤
    ↓
AI 内容总结
    ↓
重点提炼
    ↓
关键词提取
    ↓
实体提取
    ↓
分类
    ↓
重要度评分
    ↓
数据库
    ↓
Dashboard
```

V0.1 的核心目标：

> **建立一个稳定运行的全球信息数据管道。**

---

# 2. 产品目标

V0.1 必须能够回答：

### 今天世界发生了什么？

### 哪些信息值得关注？

### 发生了什么？

### 为什么值得关注？

### 涉及哪些人物、组织、国家、地点？

### 属于什么领域？

### 原始信息来自哪里？

系统不回答：

> “未来一定会发生什么。”

---

# 3. 开发最高原则：Local First

这是本项目最高级别的开发约束。

> **必须先在本地完成开发、调试、测试和稳定性验证，确认系统可以正常运行后，才允许部署到 Cloudflare。**

Cloudflare 是：

> **最终部署平台。**

不是第一阶段开发平台。

---

# 4. 开发流程

必须严格按照：

```text
本地开发
    ↓
本地 Mock 测试
    ↓
本地真实 GDELT
    ↓
本地真实 AI
    ↓
本地 24 小时稳定运行
    ↓
本地 3～7 天稳定运行
    ↓
Cloudflare Staging
    ↓
Cloudflare Production
```

禁止跳过本地环境直接开发生产版本。

---

# 5. V0.1 技术架构

```text
                         Internet
                            │
                            ▼
                       GDELT
                            │
                            ▼
                  ┌─────────────────┐
                  │   Collector     │
                  │    Worker       │
                  └────────┬────────┘
                           │
                           ▼
                     Raw Document
                           │
                           ▼
                      Normalize
                           │
                           ▼
                       Dedup
                           │
                           ▼
                        Filter
                           │
                           ▼
                    AI Processing
                    /     |      \
                   /      |       \
             Summary   KeyPoints  Keywords
                   \      |       /
                    \     |      /
                      Entities
                           │
                           ▼
                      Importance
                           │
                           ▼
                       D1 Database
                           │
                           ▼
                          API
                           │
                           ▼
                       Dashboard
```

---

# 6. 本地架构

本地必须能够完整模拟生产环境。

```text
Local Machine
│
├── Node.js
├── TypeScript
├── Wrangler
│
├── Worker
│
├── Local D1
│
├── Local Dashboard
│
├── Mock GDELT
│
└── Mock / Real AI
```

本地必须支持：

```text
GDELT
 ↓
Collector
 ↓
Normalize
 ↓
Dedup
 ↓
AI
 ↓
Local D1
 ↓
API
 ↓
Dashboard
```

---

# 7. Cloudflare 架构

最终部署：

```text
                 Cloudflare
                     │
            ┌────────┴────────┐
            │                 │
         Worker              D1
            │
        Cron Trigger
            │
          GDELT
            │
            AI
            │
            ▼
         Database
            │
            ▼
           API
            │
            ▼
        Dashboard
```

---

# 8. 技术栈

## Runtime

- TypeScript
- Cloudflare Workers
- Wrangler

## Database

- Cloudflare D1
- SQLite

## AI

使用 Provider Adapter。

必须支持：

```text
MockAIProvider
RealAIProvider
```

以后可以扩展：

```text
OpenAIProvider
AnthropicProvider
LocalAIProvider
```

## Storage

V0.1：

> 不需要 R2。

如果以后需要保存：

- 原始 JSON
- HTML
- 原始文件

再增加 R2。

---

# 9. 数据源策略

V0.1 只使用：

# GDELT

暂时不要接：

- SEC
- FRED
- World Bank
- GitHub
- arXiv
- Reddit
- 社交媒体
- 其他新闻网站

原因：

> 第一阶段先验证数据管道，而不是同时解决多个数据源。

未来必须通过 Adapter 扩展。

---

# 10. GDELT 数据

V0.1 主要使用：

```text
GDELT GKG
GDELT Events
```

GDELT 是全球新闻和事件数据的重要入口。

V0.1 不建立完整 GDELT 镜像。

不要下载并永久保存全部原始 GDELT 数据。

只处理当前需要的数据。

---

# 11. Collector 设计

目录：

```text
src/
└── collectors/
    ├── base/
    │   └── DataSourceAdapter.ts
    │
    └── gdelt/
        ├── GdeltAdapter.ts
        ├── GdeltClient.ts
        ├── GkgCollector.ts
        └── EventCollector.ts
```

统一接口：

```typescript
interface DataSourceAdapter {
  sourceId: string;
  name: string;

  fetch(options: FetchOptions): Promise<RawDocument[]>;

  normalize(record: RawDocument): NormalizedDocument;
}
```

---

# 12. Collector 工作流程

```text
Cron
 ↓
读取 Cursor
 ↓
请求 GDELT
 ↓
下载数据
 ↓
验证
 ↓
Normalize
 ↓
Deduplicate
 ↓
Filter
 ↓
写入数据库
 ↓
AI Queue
 ↓
更新 Cursor
```

---

# 13. 增量采集

必须实现 Cursor。

数据库：

```sql
source_state
```

字段：

```text
source_id
last_cursor
last_success_at
last_record_count
last_error
status
updated_at
```

示例：

```text
source_id:
gdelt_gkg

last_cursor:
2026-08-25T19:15:00

status:
healthy
```

---

# 14. 断点恢复

如果：

```text
17:30 成功
17:45 成功
18:00 失败
18:15 失败
18:30 服务器恢复
```

系统必须从：

```text
18:00
```

继续处理。

不能：

```text
直接跳到 18:30
```

也不能：

```text
重新从头抓全部数据。
```

---

# 15. Retry

网络错误必须自动重试。

建议：

```text
Attempt 1
↓
10 seconds

Attempt 2
↓
30 seconds

Attempt 3
↓
2 minutes
```

3 次失败后：

```text
记录错误
标记 source degraded
等待下一次 Cron
```

---

# 16. Cron

生产环境：

```text
每 15 分钟
```

本地开发不能依赖真实 Cron。

必须提供：

```bash
npm run collector:run
```

立即运行一次采集。

---

# 17. Local GDELT Mode

必须支持：

```text
LOCAL_GDELT_MODE=mock
```

以及：

```text
LOCAL_GDELT_MODE=real
```

---

# 18. Mock GDELT

目录：

```text
tests/
└── fixtures/
    └── gdelt/
        ├── normal.json
        ├── empty.json
        ├── duplicate.json
        ├── invalid.json
        └── large.json
```

用于测试：

- 正常数据
- 空数据
- 重复数据
- 非法数据
- 大数据量

---

# 19. Raw Document

原始数据进入系统后，首先形成：

```typescript
interface RawDocument {
  source: string;
  sourceId: string;

  title?: string;
  url?: string;

  publishedAt?: string;
  language?: string;

  rawPayload?: unknown;
}
```

---

# 20. Normalized Document

统一结构：

```typescript
interface NormalizedDocument {
  source: string;
  sourceDocumentId: string;

  title: string;
  url: string;

  publishedAt: string;
  collectedAt: string;

  language: string;

  sourceName?: string;
  sourceCountry?: string;

  content?: string;

  contentHash: string;
}
```

---

# 21. 数据去重

V0.1 必须支持三层去重。

## 第一层：URL

相同 URL：

```text
→ duplicate
```

## 第二层：Content Hash

对标准化后的：

```text
title + content
```

计算 SHA-256。

## 第三层：标题近似去重

处理：

```text
NVIDIA announces AI investment

NVIDIA announces new AI investment

NVIDIA announces major AI investment plan
```

这种近似重复。

V0.1 可以使用简单文本相似度。

暂时不要求 Embedding。

---

# 22. Article ≠ Event

必须保留这个概念。

例如：

```text
Reuters
BBC
AP
CNN
```

可能全部报道：

```text
同一事件
```

因此：

```text
4 Articles
    ↓
1 Event
```

V0.1 不要求实现完整 Event Clustering。

但是数据库设计必须预留：

```text
articles
events
```

未来扩展。

---

# 23. Article 数据表

建议：

```sql
CREATE TABLE articles (
  id TEXT PRIMARY KEY,

  source TEXT NOT NULL,
  source_document_id TEXT,

  title TEXT NOT NULL,
  url TEXT NOT NULL,

  published_at TEXT NOT NULL,
  collected_at TEXT NOT NULL,

  language TEXT,

  summary TEXT,
  key_points TEXT,
  keywords TEXT,
  entities TEXT,

  category TEXT,

  importance REAL,

  content_hash TEXT NOT NULL,

  ai_status TEXT DEFAULT 'pending',

  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

JSON 数据暂时使用 TEXT 存储。

---

# 24. Source State

```sql
CREATE TABLE source_state (
  source_id TEXT PRIMARY KEY,

  last_cursor TEXT,

  last_success_at TEXT,

  last_record_count INTEGER DEFAULT 0,

  last_error TEXT,

  status TEXT DEFAULT 'healthy',

  updated_at TEXT NOT NULL
);
```

---

# 25. AI Queue

不要让 Collector 等待 AI。

Collector：

```text
采集
 ↓
保存 Article
 ↓
ai_status = pending
 ↓
结束
```

AI Worker：

```text
读取 pending
 ↓
AI
 ↓
保存
 ↓
completed
```

---

# 26. AI 状态

```text
pending
processing
completed
failed
```

---

# 27. AI Provider

统一：

```typescript
interface AIProvider {
  summarize(
    document: NormalizedDocument
  ): Promise<AIResult>;
}
```

业务层不能直接调用具体 AI SDK。

---

# 28. Mock AI

默认开发模式：

```text
AI_PROVIDER=mock
```

Mock 返回：

```json
{
  "summary": "测试摘要",
  "key_points": [
    "测试重点一",
    "测试重点二",
    "测试重点三"
  ],
  "keywords": [
    "AI",
    "Technology"
  ],
  "entities": [
    {
      "name": "NVIDIA",
      "type": "COMPANY"
    }
  ],
  "category": "technology",
  "importance": 0.82
}
```

---

# 29. Real AI

切换：

```text
AI_PROVIDER=real
```

API Key 必须通过：

```text
环境变量
Cloudflare Secret
```

禁止：

```text
写入源码
写入 Git
写入前端
```

---

# 30. AI 输入

不要把所有原始数据无脑发送给 AI。

优先输入：

```text
标题
来源
发布时间
语言
正文/摘要
```

如果正文不可用：

```text
使用 GDELT 可获得的文本信息
```

禁止为了 AI 分析而大量抓取受版权保护的全文内容。

---

# 31. AI 输出 Schema

必须严格 JSON：

```json
{
  "summary": "一句话总结事件",

  "key_points": [
    "重点一",
    "重点二",
    "重点三"
  ],

  "keywords": [
    "关键词1",
    "关键词2",
    "关键词3"
  ],

  "entities": [
    {
      "name": "NVIDIA",
      "type": "COMPANY"
    }
  ],

  "category": "technology",

  "importance": 0.86
}
```

禁止 Markdown。

---

# 32. Summary 规则

Summary：

- 中文
- 1～2 句话
- 客观
- 简洁
- 只陈述来源中存在的事实
- 不添加推测
- 不预测未来
- 不夸张
- 不制造情绪

---

# 33. Key Points

数量：

```text
3～5
```

每个重点：

- 一个事实
- 简洁
- 尽量少于 40 个中文字符

---

# 34. Keywords

数量：

```text
5～10
```

优先提取：

```text
人物
组织
公司
国家
地点
技术
行业
产品
政策
事件
```

---

# 35. Entity

支持：

```text
PERSON
ORGANIZATION
COMPANY
COUNTRY
LOCATION
PRODUCT
TECHNOLOGY
POLICY
```

---

# 36. Category

固定枚举：

```text
politics
economy
finance
technology
science
business
energy
military
geopolitics
society
health
environment
natural_disaster
other
```

模型不能返回其他值。

---

# 37. Importance

范围：

```text
0.0 ～ 1.0
```

基础定义：

```text
0.0～0.2   普通
0.2～0.4   一般
0.4～0.6   值得关注
0.6～0.8   重要
0.8～1.0   高影响
```

注意：

> Importance 是“对世界状态潜在影响”的估计，不是媒体热度。

V0.1 只使用基础模型。

以后再加入：

```text
impact
novelty
persistence
reliability
trend_relevance
```

---

# 38. AI 输出验证

AI 返回：

```text
JSON
 ↓
Parse
 ↓
Schema Validation
 ↓
字段验证
 ↓
类型验证
 ↓
范围验证
 ↓
Save
```

例如：

```text
importance < 0
```

或者：

```text
category = "xxx"
```

必须拒绝。

---

# 39. AI Retry

AI 失败：

```text
第一次失败
↓
Retry

第二次失败
↓
Retry

仍失败
↓
ai_status = failed
```

不能阻塞整个采集系统。

---

# 40. AI 成本控制

禁止：

```text
每条原始新闻
↓
直接 AI
```

必须：

```text
原始数据
 ↓
URL Dedup
 ↓
Hash Dedup
 ↓
基础 Filter
 ↓
AI
```

以后增加：

```text
标题相似度
Event Clustering
Embedding
```

---

# 41. Filter

V0.1 可以优先处理：

```text
politics
economy
finance
technology
science
business
energy
military
geopolitics
society
health
environment
natural_disaster
```

娱乐等低预测价值内容降低优先级。

不要一开始绝对删除。

可以：

```text
priority = low
```

方便未来重新分析。

---

# 42. API

必须提供：

```text
GET /api/articles
GET /api/articles/:id

GET /api/categories
GET /api/keywords

GET /api/stats

GET /api/sources
GET /api/sources/:id/status

POST /api/admin/source/:id/run
```

---

# 43. Articles API

支持：

```text
page
pageSize
category
keyword
importanceMin
from
to
source
```

例如：

```text
/api/articles?
category=technology
&importanceMin=0.6
&page=1
&pageSize=20
```

---

# 44. Dashboard

V0.1 UI 不追求复杂。

首页：

```text
WORLD INTELLIGENCE

今日信息
12,483

高价值信息
328

AI处理成功率
98.7%

数据源
1 / 1 HEALTHY
```

下面：

```text
最新重点信息
```

---

# 45. 信息列表

每条显示：

```text
标题
来源
时间
分类
摘要
关键词
重要度
```

排序：

```text
importance DESC
published_at DESC
```

---

# 46. 信息详情

显示：

```text
标题

来源
发布时间

一句话摘要

重点
• ...
• ...
• ...

关键词
[AI] [NVIDIA] [GPU]

实体

分类

重要度

原文链接
```

---

# 47. Source Monitor

显示：

```text
GDELT GKG

Status:
HEALTHY

Last Success:
2026-08-25 19:15

Records:
42,183

Errors:
0

Latency:
2m 13s
```

如果超过正常更新时间：

```text
DEGRADED
```

如果长期没有数据：

```text
DOWN
```

---

# 48. Stats

至少统计：

```text
今日采集数量
今日去重数量
今日保存数量
AI成功数量
AI失败数量
各分类数量
高重要度数量
数据源状态
```

---

# 49. 数据库索引

至少：

```sql
CREATE INDEX idx_articles_published_at
ON articles(published_at);

CREATE INDEX idx_articles_category
ON articles(category);

CREATE INDEX idx_articles_importance
ON articles(importance);

CREATE INDEX idx_articles_content_hash
ON articles(content_hash);

CREATE INDEX idx_articles_ai_status
ON articles(ai_status);
```

---

# 50. 环境变量

必须支持：

```text
ENVIRONMENT=local

GDELT_MODE=mock
AI_PROVIDER=mock

AI_API_KEY=
AI_MODEL=

MAX_AI_CONCURRENCY=3
AI_BATCH_SIZE=20
```

生产环境：

```text
ENVIRONMENT=production

GDELT_MODE=real
AI_PROVIDER=real
```

---

# 51. 项目结构

推荐：

```text
oracle/
│
├── src/
│   ├── index.ts
│   │
│   ├── collectors/
│   │   ├── base/
│   │   │   └── DataSourceAdapter.ts
│   │   │
│   │   └── gdelt/
│   │       ├── GdeltAdapter.ts
│   │       ├── GdeltClient.ts
│   │       ├── GkgCollector.ts
│   │       └── EventCollector.ts
│   │
│   ├── processors/
│   │   ├── normalizer/
│   │   ├── dedup/
│   │   ├── filter/
│   │   └── ai/
│   │
│   ├── ai/
│   │   ├── AIProvider.ts
│   │   ├── MockAIProvider.ts
│   │   └── RealAIProvider.ts
│   │
│   ├── db/
│   │   ├── articles.ts
│   │   ├── sourceState.ts
│   │   └── migrations/
│   │
│   ├── api/
│   │
│   ├── scheduler/
│   │
│   └── utils/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
│       ├── gdelt/
│       └── ai/
│
├── migrations/
│
├── public/
│
├── package.json
├── tsconfig.json
├── wrangler.toml
└── ORACLE_V0.1_SPEC.md
```

---

# 52. Runtime 解耦

业务代码不能大量直接依赖 Cloudflare 特有 API。

应该使用抽象：

```typescript
interface Database {
  query(...): Promise<unknown>;
}

interface AIProvider {
  summarize(...): Promise<AIResult>;
}

interface DataSourceAdapter {
  fetch(...): Promise<RawDocument[]>;
}
```

Local 和 Cloudflare 使用同一套业务逻辑。

---

# 53. 本地数据库

开发阶段：

```text
Local D1
```

必须可以执行：

```text
migration
insert
update
delete
select
index
```

---

# 54. Local Commands

至少提供：

```bash
npm install

npm run dev

npm run test

npm run test:unit

npm run test:integration

npm run db:migrate

npm run collector:run

npm run ai:process
```

具体命令可以根据项目实现调整。

但是必须提供等价能力。

---

# 55. Local 测试模式

## 模式 A

```text
Mock GDELT
+
Mock AI
+
Local D1
```

用于快速测试。

---

## 模式 B

```text
Real GDELT
+
Mock AI
+
Local D1
```

用于测试真实采集。

---

## 模式 C

```text
Real GDELT
+
Real AI
+
Local D1
```

用于完整真实测试。

---

# 56. 本地真实数据测试

必须支持：

```text
npm run collector:run
```

立即执行一次真实 GDELT Collector。

不要要求开发者等待 Cron。

---

# 57. 本地稳定性测试

必须进行：

## 第一阶段

```text
连续运行 1 小时
```

## 第二阶段

```text
连续运行 24 小时
```

## 第三阶段

```text
连续运行 3～7 天
```

观察：

```text
采集成功率
数据增长
重复率
AI 成功率
错误率
数据库大小
Worker 稳定性
API 稳定性
```

---

# 58. Cloudflare 部署前检查

只有全部满足才允许部署：

```text
[ ] Local Worker 正常
[ ] Local D1 正常
[ ] Mock GDELT 正常
[ ] Real GDELT 正常
[ ] Mock AI 正常
[ ] Real AI 正常
[ ] Dedup 正常
[ ] Cursor 正常
[ ] Retry 正常
[ ] AI Queue 正常
[ ] API 正常
[ ] Dashboard 正常
[ ] Source Monitor 正常
[ ] 关键测试通过
[ ] 本地运行 24 小时以上
```

推荐：

> 本地稳定运行 3～7 天后再正式部署。

---

# 59. Cloudflare 部署原则

部署时：

```text
Local
 ↓
Cloudflare Staging
 ↓
验证
 ↓
Production
```

禁止：

```text
Local
 ↓
Production
```

---

# 60. 生产环境安全

必须：

- HTTPS
- API Authentication
- Secret 管理
- Rate Limit
- 参数化 SQL
- 输入验证
- AI 输出验证
- 管理接口保护

---

# 61. 日志

Collector 必须输出：

```text
runId
source
startedAt
finishedAt

fetched
normalized
duplicates
filtered
saved

aiPending
errors

duration
```

示例：

```text
[GDELT]

Run:
2026-08-25T19:15

Fetched:
42,183

Duplicates:
8,421

Filtered:
17,234

Saved:
16,528

Errors:
0

Duration:
48s
```

---

# 62. Metrics

至少：

```text
articles_fetched
articles_normalized
articles_duplicate
articles_filtered
articles_saved

ai_processed
ai_failed

source_errors

processing_latency
```

---

# 63. 测试要求

## Collector

测试：

- API 正常
- API 超时
- API 错误
- 空数据
- 非法数据
- 重复数据
- Cursor 恢复
- Retry

## Normalizer

测试：

- 正常数据
- 缺失字段
- 时间格式
- URL
- Language

## Dedup

测试：

- 相同 URL
- 相同 Hash
- 相似标题

## AI

测试：

- 正常 JSON
- 非法 JSON
- 缺失字段
- category 错误
- importance 越界
- AI Timeout
- Rate Limit

## Database

测试：

- Insert
- Update
- Select
- Pagination
- Filter
- Search
- Duplicate

---

# 64. 代码质量要求

必须：

- TypeScript strict
- 类型安全
- 输入验证
- Schema Validation
- 参数化 SQL
- Timeout
- Retry
- Error Handling
- Unit Tests
- Integration Tests

禁止：

```text
any
```

的大量滥用。

---

# 65. 第一阶段开发计划

## Phase 1 — Infrastructure

完成：

```text
Worker
D1
Migration
Logger
Config
Local Dev
```

验收：

```text
npm run dev
```

可以运行。

---

# 66. Phase 2 — GDELT

完成：

```text
GDELT Adapter
GKG
Events
Cursor
Retry
Normalize
Dedup
Save
```

验收：

```text
npm run collector:run
```

可以获取真实数据。

---

# 67. Phase 3 — AI

完成：

```text
AI Provider
Mock AI
Real AI
Queue
Validation
Summary
Key Points
Keywords
Entities
Category
Importance
```

---

# 68. Phase 4 — API

完成：

```text
Articles API
Stats API
Category API
Keyword API
Source API
Admin Run API
```

---

# 69. Phase 5 — Dashboard

完成：

```text
首页
信息列表
分类
搜索
详情
Source Monitor
Stats
```

---

# 70. Phase 6 — Stability

本地运行：

```text
24 hours
```

然后：

```text
3～7 days
```

解决发现的问题。

---

# 71. Phase 7 — Cloudflare

最后才：

```text
Cloudflare Worker
Cloudflare D1
Cloudflare Cron
Secrets
Production Domain
```

---

# 72. Cursor 执行规则

Cursor 必须先完整阅读本文件。

然后：

> **一次只实现一个 Phase。**

禁止一次性完成整个项目。

执行：

```text
Phase 1
 ↓
测试
 ↓
报告
 ↓
等待确认

Phase 2
 ↓
测试
 ↓
报告
 ↓
等待确认
```

每个 Phase 完成后必须输出：

```text
1. 完成内容
2. 修改文件
3. 新增文件
4. 测试命令
5. 测试结果
6. 已知问题
7. 下一阶段计划
```

---

# 73. Cursor 禁止事项

禁止：

- 自行增加 V0.2 功能
- 自行实现预测系统
- 自行增加复杂数据库
- 自行增加 Redis
- 自行增加 PostgreSQL
- 自行增加 Elasticsearch
- 自行增加 Kafka
- 自行增加 Kubernetes
- 自行增加向量数据库
- 自行部署 Cloudflare Production
- 自行产生云资源费用
- 将 Secret 写入代码
- 为了“看起来完整”而增加不必要功能

---

# 74. V0.1 成功标准

最终必须达到：

```text
[✓] 本地可以运行
[✓] Mock GDELT 可以运行
[✓] Real GDELT 可以运行
[✓] Mock AI 可以运行
[✓] Real AI 可以运行
[✓] Local D1 正常
[✓] 15分钟采集逻辑正常
[✓] 手动 Collector 正常
[✓] Cursor 正常
[✓] Retry 正常
[✓] 去重正常
[✓] AI Queue 正常
[✓] AI Summary 正常
[✓] Key Points 正常
[✓] Keywords 正常
[✓] Entity 正常
[✓] Category 正常
[✓] Importance 正常
[✓] API 正常
[✓] Dashboard 正常
[✓] Source Monitor 正常
[✓] 测试通过
[✓] 本地稳定运行
```

完成以后才进入 Cloudflare 部署。

---

# 75. 未来版本

## V0.2

增加：

```text
SEC
World Bank
FRED
```

形成多数据源。

---

## V0.3

增加：

```text
Event Clustering
Entity Resolution
Cross-source Verification
```

---

## V0.4

增加：

```text
World State
Trend Detection
Trend Acceleration
```

---

## V0.5

增加：

```text
Prediction
Probability
Scenario
```

---

## V1.0

增加：

```text
Prediction Backtest
Prediction Accuracy
Calibration
Future Signal Detection
```

最终：

```text
WORLD
  ↓
DATA
  ↓
EVENTS
  ↓
ENTITIES
  ↓
WORLD STATE
  ↓
TRENDS
  ↓
PREDICTIONS
  ↓
OUTCOMES
  ↓
CALIBRATION
  ↓
BETTER PREDICTIONS
```

---

# 76. 最终产品定义

ORACLE 不是新闻网站。

不是 ChatGPT 新闻总结器。

不是简单的 RSS Reader。

V0.1 是：

> **一个 24×7 自动观察全球信息、提炼重要内容、建立结构化世界信息数据库的基础设施。**

最终目标：

> **通过长期积累的世界状态变化，发现趋势，并逐渐具备对未来事件进行概率预测的能力。**

---

# 77. 最重要的开发原则

## 第一

> **先本地跑通，再上 Cloudflare。**

## 第二

> **先把数据管道做好，再做 AI。**

## 第三

> **先建立可靠的数据，再做趋势。**

## 第四

> **先做趋势，再做预测。**

## 第五

> **任何预测最终必须接受现实结果验证。**

---

# 78. Cursor 第一条执行指令

Cursor 阅读本文件后：

**不要立即开始实现全部系统。**

第一步只执行：

```text
Phase 1 — Infrastructure
```

要求：

1. 创建项目基础结构
2. 配置 TypeScript
3. 配置 Wrangler
4. 配置 Local Worker
5. 配置 Local D1
6. 创建数据库 Migration
7. 创建基础 Logger
8. 创建环境配置
9. 创建测试框架
10. 创建 `npm run dev`
11. 创建 `npm run test`
12. 创建 `npm run db:migrate`
13. 创建基础 API
14. 确认本地 Worker + D1 可以运行

完成后：

```text
停止开发。

不要实现 GDELT。
不要实现 AI。
不要实现 Dashboard。
不要实现 Phase 2+。

只报告：
- 完成内容
- 文件变化
- 如何本地运行
- 测试结果
- 当前问题
- 下一阶段计划
```

**等待下一步指令后再继续。**