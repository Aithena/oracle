# ORACLE V0.1 — AI 队列逻辑优化实施规范

**文档类型：** 代码逻辑优化任务  
**目标：** 在不推翻现有架构的前提下，显著降低进入 AI 队列的数据量，同时保持真正高价值全球事件的召回率。  
**开发原则：** Local First → 本地验证 → 再部署 Cloudflare

---

# 1. 背景

当前 ORACLE 已经完成 GDELT 数据采集、标准化、去重、优先级过滤、AI Queue 和 AI 消费流程。

当前主流程：

```text
GDELT
  ↓
标准化
  ↓
去重
  ↓
filterDocument()
  ↓
high → ai_status=pending → AI
normal → skipped
low → skipped
```

当前实现中，`ai_status=pending` 的唯一自动入队条件是：

```ts
decision.accept && decision.priority === "high"
```

当前 GDELT 包含：

- `gdelt_gkg`
- `gdelt_events`

当前采集规模默认：

- 每个 source 每次最多 200 records
- 每 15 分钟执行
- 理论最大约 400 records/run

当前 AI：

- `AI_BATCH_SIZE = 20`
- `MAX_AI_CONCURRENCY = 3`

当前问题：

> AI 队列增长过快，AI 成本过高。

当前页面已经出现约 4024 条待处理数据。

---

# 2. 优化目标

本次任务不是简单地“把阈值调高”。

目标是重新优化：

```text
GDELT
 ↓
Normalize
 ↓
Dedup
 ↓
PreFilter
 ↓
PreScore
 ↓
AI Queue
 ↓
AI
```

核心原则：

> **AI 不是数据过滤器，而是最后的精加工器。**

必须尽可能使用 0 成本或极低成本规则，在进入 AI 之前完成大规模筛选。

---

# 3. 非目标

本次优化禁止：

- 重写整个项目
- 更换 Cloudflare 架构
- 更换 D1
- 引入 Redis
- 引入 Kafka
- 引入 Elasticsearch
- 引入 PostgreSQL
- 引入向量数据库
- 引入 Embedding
- 引入复杂 Agent
- 引入预测模型
- 实现未来趋势预测
- 增加新的数据源

仍然保持：

```text
Local First
GDELT
Cloudflare Workers
D1
AI Provider Adapter
```

---

# 4. 第一原则：先审计，再修改

**不要直接修改代码。**

第一阶段必须先完成只读审计。

审计：

```text
GDELT
 ↓
normalize
 ↓
dedup
 ↓
filter
 ↓
articles
 ↓
AI queue
```

回答：

1. 当前每一个进入 `ai_status=pending` 的条件是什么？
2. GKG 有哪些入队路径？
3. Events 有哪些入队路径？
4. 每个 HIGH_PRIORITY_HINT 的实际命中数量是多少？
5. `goldstein >= 4` 命中多少？
6. CAMEO 13~20 命中多少？
7. 哪个规则贡献了最多 AI pending？
8. GKG / Events 各自产生多少 pending？
9. 当前每 15 分钟理论产生多少 pending？
10. AI 每 15 分钟理论最多消费多少？
11. 是否存在同一事件重复进入 AI？
12. 哪些规则最值得收紧？

**第一阶段禁止修改代码。**

只输出：

- 审计结果
- 数据统计
- 问题定位
- 优化建议

---

# 5. 当前逻辑中的已知问题

根据当前代码审查文档，存在以下风险。

## 5.1 GKG HIGH 判断过宽

GKG 没有 Goldstein / eventCode。

当前主要依赖：

```text
title
content
sourceName
themes
```

HIGH_PRIORITY_HINTS 包含：

```text
economy
econ_
finance
financial
market
trade
business
technology
semiconductor
cyber
science
ai
energy
health
environment
climate
...
```

问题：

> GDELT Themes 命名空间很大，很多普通新闻天然会命中这些主题。

尤其：

```text
econ_
market
business
trade
```

容易造成大量误判 HIGH。

---

# 6. GKG 与 Events 必须分策略

禁止继续使用“一套规则处理两个数据源”的简单逻辑。

建议：

## GKG

主要依靠：

```text
Theme
Entity
Source
Title
Novelty
Topic
```

进行预评分。

## Events

主要依靠：

```text
Goldstein
CAMEO
Actor
Event type
Source
```

进行预评分。

---

# 7. 从 HIGH/LOW 二元判断升级为 Score

当前：

```text
HIGH
NORMAL
LOW
```

优化为：

```text
PreScore = 0 ~ 100
```

建议建立：

```text
PreScoreEngine
```

示意：

```text
source_score
topic_score
event_score
entity_score
novelty_score
impact_score
duplicate_penalty
```

最终：

```text
PreScore = weighted score
```

具体权重必须通过当前数据审计后确定，不允许凭感觉直接写死。

---

# 8. 推荐的 Score 分层

初始建议：

```text
0～29
低价值
不进入 AI

30～49
普通
保存，不进入 AI

50～69
候选
保存，不进入 AI

70～84
重要
进入 AI

85～100
高价值
进入 AI，并提高 AI 优先级
```

注意：

> 70 不是最终固定阈值。

必须先使用当前真实数据进行分布统计，再确定最终阈值。

---

# 9. AI Queue 必须增加全局 Cap

当前缺少：

> 每个采集周期最多允许多少条进入 AI Queue。

必须增加：

```text
MAX_AI_ENQUEUE_PER_RUN
```

例如：

```text
MAX_AI_ENQUEUE_PER_RUN = 30
```

但是这个值不能直接作为最终值。

要求：

1. 先统计当前 PreScore 分布
2. 再确定合理值
3. 配置化
4. Local 可调整
5. Cloudflare 可通过环境变量调整

---

# 10. Top-K 策略

如果某一次采集得到：

```text
200 articles
```

经过 PreScore：

```text
95
92
89
87
85
...
```

而本轮最多允许：

```text
30
```

则：

```text
按 PreScore DESC
↓
Top 30
↓
AI Queue
```

而不是：

```text
前 30 条采集数据
↓
AI
```

必须优先处理真正高分的数据。

---

# 11. AI Queue 应该表达“值得分析”

AI Queue 不应该理解为：

> “所有重要新闻。”

而应该理解为：

> “当前系统认为值得消耗 AI 成本进行分析的信息候选。”

因此：

```text
Article
 ↓
PreScore
 ↓
AI Eligibility
 ↓
AI Queue
```

---

# 12. 同一事件重复调用 AI

当前系统需要重点检查：

```text
Reuters
BBC
CNN
AP
Bloomberg
```

同时报道：

```text
同一个事件
```

是否会：

```text
5 articles
 ↓
5 AI calls
```

如果存在，这是重大成本问题。

---

# 13. Event Clustering

V0.1 本次不要求实现复杂事件聚类。

但必须：

> **审计当前是否存在明显的同事件重复 AI 调用。**

如果可以用简单规则低成本解决，可以实现第一版：

```text
normalized title similarity
+
same actors/entities
+
time window
+
topic/theme
```

例如：

```text
24 小时
+
标题相似度 >= 0.85
+
主题相近
```

可以认为是潜在同一事件。

---

# 14. 如果实现 Event Cluster

不要直接删除 Article。

应该：

```text
articles
   ↓
event_candidates
   ↓
cluster
   ↓
AI
```

原始 Article 仍然保存。

AI 只分析 Cluster。

---

# 15. AI 处理层级

建议增加三层：

## Level 0

不调用 AI。

普通数据：

```text
保存
```

---

## Level 1

普通重要事件：

```text
摘要
重点
关键词
```

使用低成本模型。

---

## Level 2

真正高价值事件：

```text
摘要
重点
关键词
实体
影响分析
```

使用更强模型。

V0.1 可以先实现 Level 1 / Level 2 的架构，不要求一次完成复杂模型路由。

---

# 16. 不要通过提高并发解决问题

禁止仅通过：

```text
MAX_AI_CONCURRENCY
3 → 10
```

解决队列堆积。

也禁止仅通过：

```text
AI_BATCH_SIZE
20 → 100
```

解决问题。

因为这只是：

> 更快、更贵地调用 AI。

真正目标是：

```text
减少进入 AI 的数量
```

---

# 17. Filter Reason Metrics

必须增加统计：

```text
filter_reason
```

至少记录：

```text
missing_required_fields
low_priority_topic
goldstein
cameo_impact
high_priority_topic
pre_score
duplicate
source_filter
event_cluster
ai_cap
```

统计：

```text
每个 reason
命中数量
占比
```

---

# 18. 重点指标

每次 Collector 运行必须输出：

```text
fetched
normalized
duplicates
filtered
accepted
high
normal
low

pre_score_distribution

ai_candidates
ai_enqueued
ai_cap_dropped

gkg_enqueued
events_enqueued

estimated_ai_calls
```

示例：

```text
GDELT Run

Fetched: 400

Normalized: 392

Duplicates: 71

Filtered: 201

Candidates: 120

PreScore >= 70: 43

AI Cap: 30

AI Enqueued: 30

GKG: 18
Events: 12

Estimated AI Calls: 30
```

---

# 19. 必须支持成本估算

不要只统计：

```text
AI calls
```

还要尽可能统计：

```text
estimated_input_tokens
estimated_output_tokens
estimated_cost
```

如果当前 Provider 无法获得真实 token 数据：

> 可以先通过字符数/估算 token 数进行近似统计。

但必须明确标记：

```text
estimated
```

不能伪装成真实账单。

---

# 20. AI 成本 Dashboard

队列页面建议增加：

```text
今日 AI 调用
今日预计 Token
今日预计成本
本周期 AI 入队
AI 队列增长率
AI 消费率
```

以及：

```text
生产速度
vs
消费速度
```

---

# 21. 队列健康指标

必须计算：

```text
queue_in_rate
queue_out_rate
queue_depth
```

例如：

```text
入队：
30 / 15 min

消费：
25 / 15 min

Queue:
120
```

如果：

```text
queue_in_rate > queue_out_rate
```

持续存在：

```text
status = growing
```

如果：

```text
queue_in_rate < queue_out_rate
```

则：

```text
status = draining
```

---

# 22. 目标

优化后希望达到：

```text
AI 入队数量
<<
原始采集数量
```

建议 V0.1：

```text
每 15 分钟
AI Queue 新增控制在 10～30 条左右
```

最终值必须根据真实数据调整。

---

# 23. 数据质量优先

不能为了降低成本：

```text
把所有东西都过滤掉
```

必须关注：

```text
Precision
Recall
```

目标：

> 在大幅减少 AI 调用的同时，尽量保留真正具有全球影响力的重要事件。

---

# 24. 必须建立 Golden Test Dataset

不要只测试：

```text
technology → high
celebrity → low
```

需要建立一组具有代表性的测试数据：

### 应进入 AI

```text
重大战争升级
重大国际制裁
央行重大政策变化
重大金融危机
重大科技突破
重大 AI 基础设施投资
重大自然灾害
重大能源供应变化
重大国际协议
重大选举结果
```

### 不应该进入 AI

```text
普通娱乐新闻
普通体育比赛
普通明星新闻
普通公司日常新闻
普通产品发布
普通社区活动
普通天气报道
普通重复转载
```

---

# 25. 测试要求

修改后必须更新：

```text
tests/unit/processors.test.ts
tests/integration/collector.test.ts
tests/integration/aiProcess.test.ts
```

新增：

```text
tests/unit/preScore.test.ts
tests/unit/aiEligibility.test.ts
tests/integration/queueCap.test.ts
```

---

# 26. 必须测试的边界

### Case 1

```text
Score = 69
```

不能入 AI。

### Case 2

```text
Score = 70
```

根据最终配置决定，但行为必须稳定。

### Case 3

```text
Score = 100
```

必须入 AI。

### Case 4

```text
AI cap = 30
候选 = 100
```

最终最多 30 条。

### Case 5

```text
AI cap = 30
候选 = 10
```

全部进入。

### Case 6

同一事件 5 个来源：

```text
不能无意义地产生 5 次 AI 调用。
```

---

# 27. Local First

所有修改必须首先在本地完成。

本地支持：

```text
Mock GDELT
Real GDELT
Mock AI
Real AI
Local D1
```

禁止直接部署 Cloudflare Production。

---

# 28. 本地验证顺序

必须：

```text
1. Unit Test
↓
2. Integration Test
↓
3. Mock GDELT + Mock AI
↓
4. Real GDELT + Mock AI
↓
5. Real GDELT + Real AI
↓
6. 观察 AI Queue
↓
7. 观察成本
```

---

# 29. 数据迁移策略

当前已经存在大量：

```text
ai_status = pending
```

优化后：

> **不要自动删除这些数据。**

提供安全的运维脚本：

```text
重新计算 PreScore
```

或者：

```text
dry-run
```

先统计：

```text
4024 pending
 ↓
新规则
 ↓
预计保留多少
```

只有用户明确执行后才修改状态。

---

# 30. 必须支持 Dry Run

新增：

```bash
npm run queue:recalculate -- --dry-run
```

输出：

```text
Current pending: 4024

New eligible: 386

Would skip: 3638

Estimated AI calls saved: 3638
```

**Dry Run 不得修改数据库。**

---

# 31. 再执行正式迁移

确认结果后：

```bash
npm run queue:recalculate
```

才真正修改。

---

# 32. 不允许丢失 Article

无论优化如何：

> 原始 Article 数据不能因为“不值得 AI”而删除。

只能：

```text
ai_status = skipped
```

文章仍然保留。

---

# 33. 当前数据库状态机保持兼容

继续支持：

```text
pending
processing
completed
failed
skipped
```

不要因为引入 PreScore 而破坏现有 AI Queue。

建议增加：

```text
pre_score
filter_reason
ai_eligible
```

具体 Schema 以当前代码为准。

---

# 34. 推荐最终流程

```text
                    GDELT
                      │
                      ▼
                 Normalize
                      │
                      ▼
                   Dedup
                      │
                      ▼
                 Basic Filter
                      │
                      ▼
                PreScore Engine
                      │
              ┌───────┴────────┐
              │                │
           Low Score        High Score
              │                │
              ▼                ▼
           skipped         Candidate
                               │
                               ▼
                        Event/Article Dedup
                               │
                               ▼
                           Top-K Cap
                               │
                               ▼
                           AI Queue
                               │
                               ▼
                              AI
                               │
                               ▼
                            D1
```

---

# 35. 最重要的架构原则

## 原则 1

> **AI 是最后一层，不是第一层过滤器。**

## 原则 2

> **先规则过滤，再评分，再 AI。**

## 原则 3

> **Article 不等于 Event。**

## 原则 4

> **同一事件尽量只消耗一次深度 AI。**

## 原则 5

> **AI Queue 必须有上限。**

## 原则 6

> **所有优化必须可观测。**

## 原则 7

> **降低成本不能以完全牺牲重要事件召回率为代价。**

---

# 36. Cursor 执行规则

Cursor 必须严格分阶段。

## Phase A — Read Only Audit

只读审计。

禁止修改。

输出：

```text
1. 当前入队逻辑
2. 数据统计
3. 主要问题
4. 建议的 Score 模型
5. 建议的阈值
6. 建议的 AI Cap
7. 预估 AI 调用减少比例
```

等待确认。

---

## Phase B — PreScore

实现：

```text
PreScoreEngine
```

增加：

```text
pre_score
filter_reason
```

更新测试。

本地验证。

---

## Phase C — AI Eligibility

实现：

```text
score threshold
+
source strategy
+
GKG strategy
+
Events strategy
```

---

## Phase D — AI Queue Cap

实现：

```text
MAX_AI_ENQUEUE_PER_RUN
```

加入：

```text
Top-K
```

---

## Phase E — Metrics

增加：

```text
filter reason
score distribution
queue rate
cost estimation
```

---

## Phase F — Event Dedup

先实现低成本版本。

禁止直接引入 Embedding。

---

## Phase G — Local Stability

本地：

```text
24 hours
```

观察：

```text
AI queue depth
AI cost
important event recall
```

---

# 37. 每个 Phase 完成后必须报告

Cursor 必须输出：

```text
完成内容
修改文件
新增文件
数据库变化
测试命令
测试结果
AI 入队数量变化
预计成本变化
已知问题
```

特别要求：

> **必须对比优化前和优化后的 AI 入队数量。**

---

# 38. 禁止事项

Cursor 禁止：

- 直接删除 pending
- 直接清空 AI Queue
- 直接删除 Article
- 未经 dry-run 批量修改历史数据
- 未经测试改变生产配置
- 只提高 AI 并发
- 只提高 AI batch size
- 引入复杂基础设施
- 修改 Cloudflare Production
- 自行产生额外云资源费用
- 自行实现未来预测功能

---

# 39. 最终验收标准

优化完成后至少满足：

```text
[ ] 本地正常运行
[ ] GDELT 采集正常
[ ] Article 不丢失
[ ] 去重正常
[ ] PreScore 正常
[ ] AI Eligibility 正常
[ ] AI Queue Cap 正常
[ ] GKG / Events 分策略
[ ] Filter Reason 可统计
[ ] Queue In/Out 可统计
[ ] AI 成本可估算
[ ] Dry Run 正常
[ ] 历史 pending 不被无确认删除
[ ] 单元测试通过
[ ] 集成测试通过
[ ] 真实 GDELT 测试通过
```

---

# 40. 最终目标

当前：

```text
大量 GDELT
      ↓
较宽过滤
      ↓
大量 AI Queue
      ↓
AI 成本高
```

优化后：

```text
大量 GDELT
      ↓
低成本规则过滤
      ↓
Dedup
      ↓
PreScore
      ↓
Event/Article 筛选
      ↓
Top-K
      ↓
少量高价值 AI Queue
      ↓
AI
```

最终追求：

> **让 AI 只处理那些真正值得 AI 花钱分析的信息。**

而不是简单地让 AI 处理更多数据。

---

# 41. 给 Cursor 的最终任务

请严格按照本文件执行。

第一步：

**只做 Phase A — Read Only Audit。**

不要修改任何代码。

不要修改数据库。

不要改变阈值。

不要删除 pending。

不要重构。

完成审计后，报告：

1. 当前 4024 pending 的主要来源
2. GKG / Events 各自贡献多少
3. 每个 HIGH 规则贡献多少
4. 当前实际 AI 生产/消费速度
5. 当前 AI 成本估算
6. 哪些规则最值得收紧
7. PreScore 建议
8. AI Cap 建议
9. 预计可以减少多少 AI 调用
10. 是否存在明显的同事件重复 AI

**等待确认后，再进入 Phase B。**

---

# 42. 最终理念

ORACLE 的价值不是：

> “处理尽可能多的新闻。”

而是：

> **从尽可能多的世界信息中，用尽可能低的成本找到真正重要的世界变化。**

因此：

```text
数据量
不是目标。

AI 调用量
不是目标。

真正有价值的信息密度
才是目标。
```
