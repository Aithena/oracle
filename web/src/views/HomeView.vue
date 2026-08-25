<script setup lang="ts">
import { onMounted, ref } from "vue";
import { listArticles, getStats } from "@/api/client";
import type { Article, StatsSnapshot } from "@/api/types";
import ArticleCard from "@/components/ArticleCard.vue";
import MetricCards from "@/components/MetricCards.vue";

const loading = ref(true);
const error = ref("");
const stats = ref<StatsSnapshot | null>(null);
const articles = ref<Article[]>([]);

onMounted(async () => {
  try {
    const [statsRes, articlesRes] = await Promise.all([
      getStats(),
      listArticles({ page: 1, pageSize: 12, excludeSkipped: true }),
    ]);
    stats.value = statsRes;
    articles.value = articlesRes.items ?? [];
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
    <h1 class="hero-line">WORLD INTELLIGENCE</h1>
    <p class="lede">持续观察全球信息，提炼值得关注的事实信号。当前为本地 V0.1 管道视图。</p>
    <MetricCards v-if="stats" :stats="stats" />
    <section class="panel">
      <div class="toolbar">
        <strong>最新重点信息</strong>
        <el-button
          class="see-all"
          text
          type="primary"
          @click="$router.push('/feed')"
        >
          查看全部
        </el-button>
      </div>
      <div v-if="articles.length" class="list">
        <ArticleCard v-for="article in articles" :key="article.id" :article="article" />
      </div>
      <el-empty v-else description="暂无高价值信息。先运行 collector。" />
    </section>
  </template>
</template>

<style scoped lang="less">
.toolbar {
  justify-content: space-between;
}

.see-all {
  margin-left: auto;
}
</style>
