<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { getStats, listSources } from "@/api/client";
import type { SourceState, StatsSnapshot } from "@/api/types";
import MetricCards from "@/components/MetricCards.vue";
import { useCollectorStatus } from "@/composables/useCollectorStatus";
import { formatTime, sourceStatusClass, sourceStatusLabel } from "@/utils/format";

const loading = ref(true);
const error = ref("");
const stats = ref<StatsSnapshot | null>(null);
const sources = ref<SourceState[]>([]);
const collector = useCollectorStatus();

async function load(): Promise<void> {
  const [sourceRes, statsRes] = await Promise.all([listSources(), getStats()]);
  sources.value = sourceRes.items ?? [];
  stats.value = statsRes;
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

watch(
  () => collector.running.value,
  async (running, wasRunning) => {
    if (wasRunning && !running) {
      try {
        await load();
      } catch {
        // keep current cards
      }
    }
  }
);

async function onPull(): Promise<void> {
  try {
    const result = await collector.trigger();
    if (result.status === "running") {
      ElMessage.info("已有拉取任务在进行中");
      return;
    }
    const saved = result.items.reduce((sum, item) => sum + (item.saved ?? 0), 0);
    ElMessage.success(`拉取完成，入库 ${saved} 条`);
    await load();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}
</script>

<template>
  <el-skeleton v-if="loading" :rows="8" animated />
  <el-alert v-else-if="error" type="error" :title="`加载失败：${error}`" show-icon :closable="false" />
  <template v-else>
    <div class="page-head">
      <div>
        <h1 class="hero-line">数据源</h1>
        <p class="lede">
          观察采集源健康状态、最近入库与游标。
          下次自动拉取 {{ collector.nextRunClock.value }}（{{ collector.nextRunLabel.value }}）。
        </p>
      </div>
      <el-button
        type="primary"
        :loading="collector.running.value"
        :disabled="collector.running.value"
        @click="onPull"
      >
        立即拉取
      </el-button>
    </div>
    <MetricCards v-if="stats" :stats="stats" />
    <section v-if="sources.length" class="panel source-grid">
      <article v-for="source in sources" :key="source.source_id" class="source-card">
        <div class="item-title">{{ source.source_id }}</div>
        <div class="status" :class="sourceStatusClass(source.status)">
          {{ sourceStatusLabel(source.status) }}
        </div>
        <div class="meta">
          <span>最近成功：{{ formatTime(source.last_success_at) }}</span>
          <span>最近入库：{{ source.last_record_count ?? 0 }}</span>
          <span>游标：{{ source.last_cursor ?? "—" }}</span>
        </div>
        <div v-if="source.last_error" class="error">错误：{{ source.last_error }}</div>
        <div v-else class="meta">错误：无</div>
      </article>
    </section>
    <el-empty v-else description="还没有采集记录。点「立即拉取」开始。" />
  </template>
</template>

<style scoped>
.page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem 1rem;
  margin-bottom: 0.25rem;
}

.page-head .lede {
  margin-bottom: 1.25rem;
}
</style>
