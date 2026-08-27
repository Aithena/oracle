<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  dismissFailedQueue,
  dismissQueueItem,
  dismissSkippedQueue,
  getAiSettings,
  listQueue,
  processQueueBatch,
  requeueMissingZh,
  resetStuck,
  retryAllFailed,
  retryQueueItem,
  retrySkippedHigh,
  setQueuePriority,
  skipQueueItem,
  updateAiSettings,
} from "@/api/client";
import type { AiBackendOption, Article, QueueSort, QueueSummary } from "@/api/types";
import { displayTitle, formatTime, priorityLabel, aiStatusLabel } from "@/utils/format";

const QUEUE_AUTO_KEY = "oracle.queue.auto";
const PAGE_SIZE = 40;

const route = useRoute();
const router = useRouter();

const loading = ref(true);
const error = ref("");
const items = ref<Article[]>([]);
const total = ref(0);
const page = ref(1);
const summary = ref<QueueSummary>({
  pending: 0,
  processing: 0,
  failed: 0,
  skipped: 0,
  completed: 0,
});
const feedback = ref("");
const feedbackError = ref(false);
const autoOn = ref(localStorage.getItem(QUEUE_AUTO_KEY) === "1");
const busy = ref(false);
const aiBackends = ref<AiBackendOption[]>([]);
const aiBackend = ref("mock");
const aiModel = ref("mock");
const aiSaving = ref(false);
let autoTimer: number | undefined;

const statusOptions = [
  { value: "pending", label: "待处理" },
  { value: "processing", label: "处理中" },
  { value: "failed", label: "失败" },
  { value: "skipped", label: "已跳过" },
] as const;

const status = computed(() => {
  const raw = String(route.query.status ?? "pending");
  if (raw === "all") return "pending";
  return statusOptions.some((option) => option.value === raw) ? raw : "pending";
});
const sort = computed((): QueueSort => {
  const raw = String(route.query.sort ?? "priority");
  return raw === "score" || raw === "time" ? raw : "priority";
});
const showPager = computed(() => total.value > PAGE_SIZE);
const aiModelOptions = computed(() => {
  const backend = aiBackends.value.find((b) => b.id === aiBackend.value);
  return backend?.models ?? [];
});
const activeBackendConfigured = computed(() => {
  const backend = aiBackends.value.find((b) => b.id === aiBackend.value);
  return backend?.configured ?? false;
});
const aiConfigWarning = computed(() => {
  if (aiBackend.value === "mock") return "";
  if (activeBackendConfigured.value) return "";
  if (aiBackend.value === "zhipu") {
    return "未配置 ZHIPU_API_KEY（写入 .dev.vars 后重启）";
  }
  if (aiBackend.value === "siliconflow") {
    return "未配置 SILICONFLOW_API_KEY（写入 .dev.vars 后重启）";
  }
  return "未配置 AI_API_KEY（写入 .dev.vars 后重启）";
});

const aiModelNotice = computed(() => {
  if (aiBackend.value === "deepseek") {
    return "空闲时段价格为高峰时段价格的一半。高峰时段为北京时间周一至周五 9:00 - 12:00、14:00 - 18:00（其余为空闲时段）";
  }
  if (aiBackend.value === "zhipu") {
    return "该模型当前访问量过大，请您稍后再试";
  }
  if (aiBackend.value === "siliconflow") {
    return "垃圾模型，乱七八糟的回复";
  }
  if (aiBackend.value === "mock") {
    return "当前 Mock，不调用真实 API";
  }
  return "";
});

/** Auto-digest interval depends on the selected backend / model. */
const autoIntervalMs = computed(() => {
  if (aiBackend.value === "mock") return 1_000;
  if (aiBackend.value === "zhipu") return 60_000;
  if (aiBackend.value === "siliconflow") return 60_000;
  if (aiBackend.value === "deepseek") return 15_000;
  return 15_000;
});

const autoIntervalLabel = computed(() => {
  const seconds = Math.round(autoIntervalMs.value / 1000);
  return `自动消化（每 ${seconds} 秒）`;
});

const sortOptions: Array<{ value: QueueSort; label: string }> = [
  { value: "priority", label: "优先级" },
  { value: "score", label: "评分" },
  { value: "time", label: "时间" },
];

function readQuery(): void {
  const raw = Number(route.query.page ?? 1);
  page.value = Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
}

function buildQuery(
  nextStatus: string,
  nextPage: number,
  nextSort: QueueSort = sort.value
): Record<string, string> {
  const next: Record<string, string> = {};
  if (nextStatus !== "pending") next.status = nextStatus;
  if (nextPage > 1) next.page = String(nextPage);
  if (nextSort !== "priority") next.sort = nextSort;
  return next;
}

function setFeedback(text: string, isError = false): void {
  feedback.value = text;
  feedbackError.value = isError;
}

async function loadAiConfig(): Promise<void> {
  try {
    const data = await getAiSettings();
    aiBackends.value = data.backends ?? [];
    aiBackend.value = data.backend;
    aiModel.value = data.model;
  } catch {
    // keep defaults; process will surface errors
  }
}

async function persistAiConfig(nextBackend: string, nextModel: string): Promise<void> {
  aiSaving.value = true;
  try {
    const data = await updateAiSettings({
      backend: nextBackend,
      model: nextModel,
    });
    aiBackends.value = data.backends ?? [];
    aiBackend.value = data.backend;
    aiModel.value = data.model;
    const label =
      aiBackends.value.find((b) => b.id === data.backend)?.label ?? data.backend;
    const modelLabel =
      aiModelOptions.value.find((m) => m.id === data.model)?.label ?? data.model;
    setFeedback(`AI 已切换为 ${label} · ${modelLabel}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setFeedback(message, true);
    ElMessage.error(message);
    await loadAiConfig();
  } finally {
    aiSaving.value = false;
  }
}

async function onAiBackendChange(value: string): Promise<void> {
  const backend = aiBackends.value.find((b) => b.id === value);
  const nextModel =
    backend?.models.some((m) => m.id === aiModel.value)
      ? aiModel.value
      : backend?.defaultModel ?? "mock";
  aiBackend.value = value;
  aiModel.value = nextModel;
  await persistAiConfig(value, nextModel);
}

async function onAiModelChange(value: string): Promise<void> {
  aiModel.value = value;
  await persistAiConfig(aiBackend.value, value);
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    const data = await listQueue(status.value, {
      page: page.value,
      pageSize: PAGE_SIZE,
      sort: sort.value,
    });
    items.value = data.items ?? [];
    total.value = data.total ?? 0;
    summary.value = data.summary ?? summary.value;
    const maxPage = Math.max(1, Math.ceil(total.value / PAGE_SIZE) || 1);
    if (page.value > maxPage) {
      void router.replace({
        path: "/queue",
        query: buildQuery(status.value, maxPage),
      });
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}

function onStatusChange(value: string): void {
  void router.push({ path: "/queue", query: buildQuery(value, 1) });
}

function onSortChange(value: QueueSort): void {
  void router.push({ path: "/queue", query: buildQuery(status.value, 1, value) });
}

function onPageChange(next: number): void {
  void router.push({ path: "/queue", query: buildQuery(status.value, next) });
}

async function onMoreAction(command: string | number | object): Promise<void> {
  switch (command) {
    case "retryFailed":
      await retryFailed();
      return;
    case "retrySkippedHigh":
      await retrySkippedHighItems();
      return;
    case "requeueZh":
      await requeueZh();
      return;
    case "resetStuck":
      await resetStuckItems();
      return;
    case "dismissFailed":
      await dismissFailed();
      return;
    case "dismissSkipped":
      await dismissSkipped();
      return;
    default:
      return;
  }
}

async function processBatch(): Promise<void> {
  busy.value = true;
  try {
    const result = await processQueueBatch();
    await load();
    setFeedback(
      `本批：领取 ${result.claimed ?? 0}，成功 ${result.completed ?? 0}，失败 ${result.failed ?? 0}，重入队 ${result.requeued ?? 0}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setFeedback(message, true);
    ElMessage.error(message);
  } finally {
    busy.value = false;
  }
}

async function retryFailed(): Promise<void> {
  await retryAllFailed();
  await load();
  setFeedback("已把失败库全部重试入队");
}

async function retrySkippedHighItems(): Promise<void> {
  const result = await retrySkippedHigh();
  await load();
  setFeedback(`已把 ${result.retried ?? 0} 条高优已跳过重新入队，请开启自动消化或点「立即处理一批」`);
}

async function resetStuckItems(): Promise<void> {
  await resetStuck(15);
  await load();
  setFeedback("已重置卡住的处理中任务");
}

async function requeueZh(): Promise<void> {
  const result = await requeueMissingZh(200);
  ElMessage.success(`已重新入队 ${result.requeued ?? 0} 条，请开启自动消化或点「立即处理一批」`);
  await load();
}

async function setPriority(id: string, priority: 10 | 0 | -10): Promise<void> {
  await setQueuePriority(id, priority);
  setFeedback("已更新优先级");
  await load();
}

async function retryItem(id: string): Promise<void> {
  setFeedback("正在重试并处理…");
  await retryQueueItem(id);
  const processed = await processQueueBatch();
  setFeedback(
    `已抬高优先级并触发处理（领取 ${processed.claimed ?? 0}，成功 ${processed.completed ?? 0}，失败 ${processed.failed ?? 0}${
      processed.errorMessage ? `；${processed.errorMessage}` : ""
    }）`
  );
  await load();
}

async function skipItem(id: string): Promise<void> {
  await skipQueueItem(id);
  setFeedback("已跳过");
  await load();
}

async function dismissItem(id: string): Promise<void> {
  await dismissQueueItem(id);
  setFeedback("已移出队列");
  await load();
}

async function dismissFailed(): Promise<void> {
  const count = summary.value.failed;
  if (count <= 0) {
    setFeedback("失败库是空的");
    return;
  }
  try {
    await ElMessageBox.confirm(
      `将把 ${count} 条失败记录移出队列，文章仍保留在信息流中。`,
      "清空失败库",
      { type: "warning", confirmButtonText: "移出队列", cancelButtonText: "取消" }
    );
  } catch {
    return;
  }
  const result = await dismissFailedQueue();
  await load();
  setFeedback(`已移出 ${result.dismissed ?? 0} 条失败记录`);
}

async function dismissSkipped(): Promise<void> {
  const count = summary.value.skipped;
  if (count <= 0) {
    setFeedback("没有已跳过的记录");
    return;
  }
  try {
    await ElMessageBox.confirm(
      `将把 ${count} 条已跳过记录移出队列，文章仍保留在信息流中。`,
      "清空已跳过",
      { type: "warning", confirmButtonText: "移出队列", cancelButtonText: "取消" }
    );
  } catch {
    return;
  }
  const result = await dismissSkippedQueue();
  await load();
  setFeedback(`已移出 ${result.dismissed ?? 0} 条已跳过记录`);
}

function openItem(id: string): void {
  void router.push({ name: "article", params: { id } });
}

function setupAuto(): void {
  if (autoTimer) {
    window.clearInterval(autoTimer);
    autoTimer = undefined;
  }
  if (!autoOn.value) return;
  autoTimer = window.setInterval(() => {
    if (route.name !== "queue") return;
    void processQueueBatch()
      .then(() => load())
      .catch(() => undefined);
  }, autoIntervalMs.value);
}

function onAutoChange(value: string | number | boolean): void {
  const enabled = value === true;
  autoOn.value = enabled;
  localStorage.setItem(QUEUE_AUTO_KEY, enabled ? "1" : "0");
  setupAuto();
}

watch(
  () => route.query,
  () => {
    readQuery();
    void load();
  }
);

watch([aiBackend, aiModel, autoIntervalMs], () => {
  if (autoOn.value) setupAuto();
});

onMounted(() => {
  readQuery();
  void load();
  void loadAiConfig();
  setupAuto();
});

onUnmounted(() => {
  if (autoTimer) window.clearInterval(autoTimer);
});
</script>

<template>
  <h1 class="hero-line">AI 处理队列</h1>
  <p class="lede">预评分 ≥ 80 才会进入此队列做摘要；其余已入库但不占用 AI。失败满 3 次进入失败库，可手动重试。跳过或失败不想再处理时，可以移出队列（文章仍保留）。</p>

  <div class="metrics">
    <div class="metric">
      <div class="label">待处理</div>
      <div class="value">{{ summary.pending }}</div>
    </div>
    <div class="metric">
      <div class="label">处理中</div>
      <div class="value">{{ summary.processing }}</div>
    </div>
    <div class="metric">
      <div class="label">失败库</div>
      <div class="value">{{ summary.failed }}</div>
    </div>
    <div class="metric">
      <div class="label">已跳过</div>
      <div class="value">{{ summary.skipped }}</div>
    </div>
  </div>

  <section class="panel">
    <div class="toolbar queue-toolbar">
      <el-select :model-value="status" style="width: 8rem" @change="onStatusChange">
        <el-option
          v-for="option in statusOptions"
          :key="option.value"
          :label="option.label"
          :value="option.value"
        />
      </el-select>
      <el-select :model-value="sort" style="width: 8rem" @change="onSortChange">
        <el-option
          v-for="option in sortOptions"
          :key="option.value"
          :label="option.label"
          :value="option.value"
        />
      </el-select>
      <el-button type="primary" :loading="busy" @click="processBatch">立即处理一批</el-button>
      <el-dropdown trigger="click" @command="onMoreAction">
        <el-button>
          更多操作
          <span class="more-caret">▾</span>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="retryFailed">失败库全部重试</el-dropdown-item>
            <el-dropdown-item command="retrySkippedHigh">高优已跳过重新入队</el-dropdown-item>
            <el-dropdown-item command="requeueZh">缺中文标题的重新入队</el-dropdown-item>
            <el-dropdown-item command="resetStuck" divided>重置卡住的处理中任务</el-dropdown-item>
            <el-dropdown-item command="dismissFailed" divided>清空失败库</el-dropdown-item>
            <el-dropdown-item command="dismissSkipped">清空已跳过</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-select
        :model-value="aiBackend"
        :disabled="aiSaving"
        style="width: 10.5rem"
        placeholder="AI 服务商"
        @change="onAiBackendChange"
      >
        <el-option
          v-for="backend in aiBackends"
          :key="backend.id"
          :label="backend.configured || backend.id === 'mock' ? backend.label : `${backend.label}（未配置）`"
          :value="backend.id"
        />
      </el-select>
      <el-select
        :model-value="aiModel"
        :disabled="aiSaving || aiModelOptions.length <= 1"
        style="width: 16rem"
        placeholder="模型"
        @change="onAiModelChange"
      >
        <el-option
          v-for="model in aiModelOptions"
          :key="model.id"
          :label="model.label"
          :value="model.id"
        />
      </el-select>
      <label class="auto-toggle">
        <el-switch v-model="autoOn" @change="onAutoChange" />
        {{ autoIntervalLabel }}
      </label>
    </div>
    <p v-if="aiConfigWarning" class="ai-config-warning">{{ aiConfigWarning }}</p>
    <p v-if="aiModelNotice" class="ai-model-notice">{{ aiModelNotice }}</p>

    <el-alert
      v-if="feedback"
      class="queue-feedback"
      style="margin-top: 0.3rem; margin-bottom: 0.3rem;"
      :title="feedback"
      :type="feedbackError ? 'error' : 'success'"
      show-icon
      :closable="true"
      @close="feedback = ''"
    />

    <el-skeleton v-if="loading" :rows="8" animated />
    <el-alert v-else-if="error" type="error" :title="`加载失败：${error}`" show-icon :closable="false" />
    <template v-else>
      <div class="meta" style="margin-bottom: 0.75rem">共 {{ total }} 条</div>
      <div v-if="items.length" class="list">
        <div v-for="item in items" :key="item.id" class="item queue-item">
          <div class="item-title">{{ displayTitle(item) }}</div>
          <div class="meta">
            <el-tag size="small">{{ aiStatusLabel(item.aiStatus) }}</el-tag>
            <span class="pill">评分 {{ item.preScore ?? item.aiPriority }}</span>
            <span class="pill">优先级 {{ priorityLabel(item.aiPriority) }}</span>
            <span>尝试 {{ item.aiAttempts }}/{{ item.aiMaxAttempts }}</span>
            <span>{{ item.source }}</span>
            <span>{{ formatTime(item.collectedAt) }}</span>
          </div>
          <div v-if="item.aiLastError" class="error">错误：{{ item.aiLastError }}</div>
          <div class="queue-actions">
            <el-button size="small" @click="setPriority(item.id, 10)">高优</el-button>
            <el-button size="small" @click="setPriority(item.id, 0)">中优</el-button>
            <el-button size="small" @click="setPriority(item.id, -10)">低优</el-button>
            <el-button size="small" @click="retryItem(item.id)">手动重试</el-button>
            <el-button size="small" @click="skipItem(item.id)">跳过</el-button>
            <el-button size="small" type="danger" plain @click="dismissItem(item.id)">移除</el-button>
            <el-button size="small" type="primary" plain @click="openItem(item.id)">详情</el-button>
          </div>
        </div>
      </div>
      <el-empty v-else description="队列为空。" />
      <div v-if="showPager" class="pager">
        <el-pagination
          background
          layout="prev, pager, next"
          :current-page="page"
          :page-size="PAGE_SIZE"
          :total="total"
          @current-change="onPageChange"
        />
      </div>
    </template>
  </section>
</template>

<style scoped>
.pager {
  display: flex;
  justify-content: center;
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--line);
}

.more-caret {
  margin-left: 0.35rem;
  color: var(--muted);
  font-size: 0.75rem;
}

.ai-config-warning {
  margin: 0.55rem 0 0;
  color: var(--danger, #b42318);
  font-size: 0.85rem;
}

.ai-model-notice {
  margin: 0.55rem 0 0.3rem;
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  background: rgba(251, 146, 60, 0.12);
  border: 1px solid rgba(251, 146, 60, 0.28);
  color: #9a3412;
  font-size: 0.85rem;
  line-height: 1.45;
}
</style>
