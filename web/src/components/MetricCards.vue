<script setup lang="ts">
import type { StatsSnapshot } from "@/api/types";

const props = defineProps<{
  stats: StatsSnapshot;
}>();

const aiRate = () => {
  const total = (props.stats.aiCompleted ?? 0) + (props.stats.aiFailed ?? 0);
  return total > 0
    ? `${(((props.stats.aiCompleted ?? 0) / total) * 100).toFixed(1)}%`
    : "—";
};
</script>

<template>
  <div class="metrics">
    <div class="metric">
      <div class="label">今日信息</div>
      <div class="value">{{ stats.todayCollectedCount ?? 0 }}</div>
    </div>
    <div class="metric">
      <div class="label">高价值信息 (≥80)</div>
      <div class="value">{{ stats.highImportanceCount ?? 0 }}</div>
    </div>
    <div class="metric">
      <div class="label">AI 处理成功率</div>
      <div class="value">{{ aiRate() }}</div>
    </div>
    <div class="metric">
      <div class="label">数据源</div>
      <div class="value">{{ stats.healthySourceCount ?? 0 }} / {{ stats.sourceCount ?? 0 }}</div>
    </div>
  </div>
</template>
