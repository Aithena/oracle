<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { listAiCalls } from "@/api/client";
import type { AiCall, AiCallSummary } from "@/api/types";
import {
  chatRoleLabel,
  formatDuration,
  formatTime,
  formatTokens,
} from "@/utils/format";

const PAGE_SIZE = 20;

const loading = ref(true);
const error = ref("");
const items = ref<AiCall[]>([]);
const total = ref(0);
const page = ref(1);
const status = ref("all");
const summary = ref<AiCallSummary>({
  total: 0,
  okCount: 0,
  errorCount: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
});
const selected = ref<AiCall | null>(null);
const drawerOpen = computed({
  get: () => selected.value !== null,
  set: (open: boolean) => {
    if (!open) selected.value = null;
  },
});

const showPager = computed(() => total.value > PAGE_SIZE);

function statusType(value: string): "success" | "danger" | "info" {
  if (value === "ok") return "success";
  if (value === "error") return "danger";
  return "info";
}

function statusLabel(value: string): string {
  if (value === "ok") return "成功";
  if (value === "error") return "失败";
  return value;
}

async function load(): Promise<void> {
  const data = await listAiCalls({
    status: status.value,
    page: page.value,
    pageSize: PAGE_SIZE,
  });
  items.value = data.items ?? [];
  total.value = data.total ?? 0;
  summary.value = data.summary ?? summary.value;
  const maxPage = Math.max(1, Math.ceil(total.value / PAGE_SIZE) || 1);
  if (page.value > maxPage) {
    page.value = maxPage;
    await load();
  }
}

function onStatusChange(): void {
  page.value = 1;
  void load().catch((err) => {
    error.value = err instanceof Error ? err.message : String(err);
  });
}

function onPageChange(next: number): void {
  page.value = next;
  void load().catch((err) => {
    error.value = err instanceof Error ? err.message : String(err);
  });
}

function openCall(row: AiCall): void {
  selected.value = row;
}

onMounted(async () => {
  try {
    await load();
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <el-skeleton v-if="loading" :rows="8" animated />
  <el-alert v-else-if="error" type="error" :title="`加载失败：${error}`" show-icon :closable="false" />
  <template v-else>
    <h1 class="hero-line">AI调用记录</h1>
    <p class="lede">查看每次模型调用的时间、token 用量与原始会话。</p>

    <div class="metrics">
      <div class="metric">
        <div class="label">调用次数</div>
        <div class="value">{{ summary.total }}</div>
      </div>
      <div class="metric">
        <div class="label">成功 / 失败</div>
        <div class="value">{{ summary.okCount }} / {{ summary.errorCount }}</div>
      </div>
      <div class="metric">
        <div class="label">Prompt Tokens</div>
        <div class="value">{{ formatTokens(summary.promptTokens) }}</div>
      </div>
      <div class="metric">
        <div class="label">总 Tokens</div>
        <div class="value">{{ formatTokens(summary.totalTokens) }}</div>
      </div>
    </div>

    <section class="panel ai-calls">
      <div class="toolbar">
        <strong>记录</strong>
        <el-select
          v-model="status"
          placeholder="全部状态"
          style="width: 10rem"
          @change="onStatusChange"
        >
          <el-option label="全部状态" value="all" />
          <el-option label="成功" value="ok" />
          <el-option label="失败" value="error" />
        </el-select>
      </div>

      <el-table
        v-if="items.length"
        :data="items"
        stripe
        empty-text="暂无调用记录"
        @row-click="openCall"
      >
        <el-table-column label="时间" min-width="170">
          <template #default="{ row }">{{ formatTime(row.startedAt) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="88">
          <template #default="{ row }">
            <el-tag size="small" :type="statusType(row.status)">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="文章" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">
            <router-link
              v-if="row.articleId"
              :to="`/article/${row.articleId}`"
              @click.stop
            >
              {{ row.articleTitle || row.articleId }}
            </router-link>
            <span v-else>{{ row.articleTitle || "—" }}</span>
          </template>
        </el-table-column>
        <el-table-column label="模型" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.model || row.provider }}
          </template>
        </el-table-column>
        <el-table-column label="Prompt" width="92">
          <template #default="{ row }">{{ formatTokens(row.promptTokens) }}</template>
        </el-table-column>
        <el-table-column label="Completion" width="130">
          <template #default="{ row }">{{ formatTokens(row.completionTokens) }}</template>
        </el-table-column>
        <el-table-column label="Total" width="88">
          <template #default="{ row }">{{ formatTokens(row.totalTokens) }}</template>
        </el-table-column>
        <el-table-column label="耗时" width="88">
          <template #default="{ row }">{{ formatDuration(row.durationMs) }}</template>
        </el-table-column>
        <el-table-column label="" width="88" align="right">
          <template #default>
            <el-button text type="primary" size="small">会话</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-else description="还没有 AI 调用记录。处理队列后会显示在这里。" />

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
    </section>

    <el-drawer
      v-model="drawerOpen"
      :title="selected ? formatTime(selected.startedAt) : '原始会话'"
      size="42rem"
      append-to-body
      destroy-on-close
    >
      <template v-if="selected">
        <div class="call-meta">
          <span>{{ statusLabel(selected.status) }}</span>
          <span>{{ selected.provider }}{{ selected.model ? ` · ${selected.model}` : "" }}</span>
          <span>Prompt {{ formatTokens(selected.promptTokens) }}</span>
          <span>Completion {{ formatTokens(selected.completionTokens) }}</span>
          <span>Total {{ formatTokens(selected.totalTokens) }}</span>
          <span>{{ formatDuration(selected.durationMs) }}</span>
          <span v-if="selected.httpStatus">HTTP {{ selected.httpStatus }}</span>
          <span v-if="selected.finishReason">{{ selected.finishReason }}</span>
        </div>
        <p v-if="selected.errorMessage" class="call-error">{{ selected.errorMessage }}</p>
        <p v-if="selected.articleTitle" class="call-article">
          文章：
          <router-link v-if="selected.articleId" :to="`/article/${selected.articleId}`">
            {{ selected.articleTitle }}
          </router-link>
          <span v-else>{{ selected.articleTitle }}</span>
        </p>
        <div class="chat">
          <div
            v-for="(msg, index) in selected.messages"
            :key="`${msg.role}-${index}`"
            class="chat-msg"
            :data-role="msg.role"
          >
            <div class="chat-role">{{ chatRoleLabel(msg.role) }}</div>
            <pre class="chat-body">{{ msg.content }}</pre>
          </div>
          <el-empty v-if="!selected.messages.length" description="没有保存会话内容" />
        </div>
      </template>
    </el-drawer>
  </template>
</template>

<style scoped>
.ai-calls .toolbar {
  justify-content: space-between;
}

.ai-calls :deep(.el-table__row) {
  cursor: pointer;
}

.pager {
  display: flex;
  justify-content: center;
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--line);
}

.call-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.85rem;
  color: var(--muted);
  font-size: 0.82rem;
  margin-bottom: 0.85rem;
}

.call-error {
  margin: 0 0 0.85rem;
  color: #a33;
  font-size: 0.9rem;
}

.call-article {
  margin: 0 0 1rem;
  color: var(--muted);
  font-size: 0.9rem;
}

.chat {
  display: grid;
  gap: 0.75rem;
}

.chat-msg {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.7);
  overflow: hidden;
}

.chat-msg[data-role="system"] {
  background: rgba(20, 32, 30, 0.04);
}

.chat-msg[data-role="assistant"] {
  border-color: rgba(13, 107, 99, 0.25);
}

.chat-role {
  padding: 0.45rem 0.75rem 0;
  color: var(--accent);
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.chat-body {
  margin: 0;
  padding: 0.45rem 0.75rem 0.75rem;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 0.8rem;
  line-height: 1.45;
}
</style>
