<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { listCollectorRuns, listSources } from "@/api/client";
import type { CollectorRun, SourceState } from "@/api/types";
import { useCollectorStatus } from "@/composables/useCollectorStatus";
import { formatDuration, formatTime } from "@/utils/format";

const RUNS_PAGE_SIZE = 20;

const loading = ref(true);
const error = ref("");
const sources = ref<SourceState[]>([]);
const runs = ref<CollectorRun[]>([]);
const runsTotal = ref(0);
const runsPage = ref(1);
const runSource = ref("");
const collector = useCollectorStatus();

const showRunsPager = computed(() => runsTotal.value > RUNS_PAGE_SIZE);
const sourceOptions = computed(() =>
  sources.value.map((source) => source.source_id)
);

function runStatusType(status: string): "success" | "warning" | "danger" | "info" {
  if (status === "ok") return "success";
  if (status === "degraded") return "warning";
  if (status === "error") return "danger";
  return "info";
}

function runStatusLabel(status: string): string {
  if (status === "ok") return "成功";
  if (status === "degraded") return "降级";
  if (status === "error") return "失败";
  if (status === "running") return "进行中";
  return status;
}

async function loadRuns(): Promise<void> {
  const data = await listCollectorRuns({
    source: runSource.value || undefined,
    page: runsPage.value,
    pageSize: RUNS_PAGE_SIZE,
  });
  runs.value = data.items ?? [];
  runsTotal.value = data.total ?? 0;
  const maxPage = Math.max(1, Math.ceil(runsTotal.value / RUNS_PAGE_SIZE) || 1);
  if (runsPage.value > maxPage) {
    runsPage.value = maxPage;
    await loadRuns();
  }
}

function onRunSourceChange(): void {
  runsPage.value = 1;
  void loadRuns().catch((err) => {
    error.value = err instanceof Error ? err.message : String(err);
  });
}

function onRunsPageChange(next: number): void {
  runsPage.value = next;
  void loadRuns().catch((err) => {
    error.value = err instanceof Error ? err.message : String(err);
  });
}

onMounted(async () => {
  try {
    const sourceRes = await listSources();
    sources.value = sourceRes.items ?? [];
    await loadRuns();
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
    <h1 class="hero-line">拉取历史</h1>
    <p class="lede">
      查看每次采集拉取的时间、状态与入库结果。
      下次自动拉取 {{ collector.nextRunClock.value }}（{{ collector.nextRunLabel.value }}）。
    </p>

    <section class="panel run-history">
      <div class="toolbar">
        <strong>记录</strong>
        <el-select
          v-model="runSource"
          clearable
          placeholder="全部来源"
          style="width: 12rem"
          @change="onRunSourceChange"
        >
          <el-option
            v-for="id in sourceOptions"
            :key="id"
            :label="id"
            :value="id"
          />
        </el-select>
      </div>
      <el-table v-if="runs.length" :data="runs" stripe empty-text="暂无拉取记录">
        <el-table-column label="时间" min-width="170">
          <template #default="{ row }">{{ formatTime(row.startedAt) }}</template>
        </el-table-column>
        <el-table-column prop="sourceId" label="来源" min-width="120" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="runStatusType(row.status)">
              {{ runStatusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="fetched" label="抓取" width="72" />
        <el-table-column prop="saved" label="入库" width="72" />
        <el-table-column prop="aiPending" label="入AI队列" width="92" />
        <el-table-column prop="duplicates" label="重复" width="72" />
        <el-table-column prop="filtered" label="过滤" width="72" />
        <el-table-column prop="errors" label="错误" width="72" />
        <el-table-column label="耗时" width="90">
          <template #default="{ row }">
            {{ row.status === "running" ? "进行中" : formatDuration(row.durationMs) }}
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-else description="还没有拉取记录。运行采集后会显示在这里。" />
      <p v-if="runs.some((row) => row.errorMessage)" class="meta run-errors">
        最近失败：{{ runs.find((row) => row.errorMessage)?.errorMessage }}
      </p>
      <div v-if="showRunsPager" class="pager">
        <el-pagination
          background
          layout="prev, pager, next"
          :current-page="runsPage"
          :page-size="RUNS_PAGE_SIZE"
          :total="runsTotal"
          @current-change="onRunsPageChange"
        />
      </div>
    </section>
  </template>
</template>

<style scoped>
.run-history .toolbar {
  justify-content: space-between;
}

.run-errors {
  margin-top: 0.75rem;
}

.pager {
  display: flex;
  justify-content: center;
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--line);
}
</style>
