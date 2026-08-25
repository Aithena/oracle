<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { getArticle } from "@/api/client";
import type { Article } from "@/api/types";
import { asEntities, aiStatusLabel, categoryLabel, displayTitle, formatTime, importanceLabel } from "@/utils/format";

const route = useRoute();
const router = useRouter();
const loading = ref(true);
const error = ref("");
const article = ref<Article | null>(null);

const title = computed(() => (article.value ? displayTitle(article.value) : ""));
const keyPoints = computed(() => article.value?.keyPoints ?? []);
const keywords = computed(() => article.value?.keywords ?? []);
const entities = computed(() => asEntities(article.value?.entities));
const importanceText = computed(() => {
  const value = article.value?.importance;
  const label = importanceLabel(value);
  return value != null ? `${label} ${value.toFixed(2)}` : label;
});

async function load(): Promise<void> {
  const id = String(route.params.id ?? "");
  loading.value = true;
  error.value = "";
  try {
    article.value = await getArticle(id);
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
    article.value = null;
  } finally {
    loading.value = false;
  }
}

function goBack(): void {
  if (window.history.length > 1) router.back();
  else void router.push("/feed");
}

watch(() => route.params.id, () => void load());
onMounted(() => void load());
</script>

<template>
  <el-skeleton v-if="loading" :rows="10" animated />
  <el-alert v-else-if="error" type="error" :title="`加载失败：${error}`" show-icon :closable="false" />
  <div v-else-if="article" class="detail detail-grid panel">
    <div>
      <el-button text type="primary" @click="goBack">← 返回</el-button>
    </div>
    <h1>{{ title }}</h1>
    <div class="meta">
      <span>{{ article.source }}</span>
      <span>{{ formatTime(article.publishedAt) }}</span>
      <span v-if="article.category" class="pill">{{ categoryLabel(article.category) }}</span>
      <span class="pill">{{ importanceText }}</span>
      <el-tag size="small">{{ aiStatusLabel(article.aiStatus) }}</el-tag>
    </div>
    <section>
      <strong>一句话摘要</strong>
      <p>{{ article.summary ?? "尚未生成摘要" }}</p>
    </section>
    <section>
      <strong>重点</strong>
      <ul>
        <li v-for="(point, index) in keyPoints" :key="index">{{ point }}</li>
        <li v-if="!keyPoints.length">暂无</li>
      </ul>
    </section>
    <section>
      <strong>关键词</strong>
      <div class="tags" style="margin-top: 0.45rem">
        <span v-for="keyword in keywords" :key="keyword" class="tag">{{ keyword }}</span>
        <span v-if="!keywords.length">暂无</span>
      </div>
    </section>
    <section>
      <strong>实体</strong>
      <div class="tags" style="margin-top: 0.45rem">
        <span v-for="entity in entities" :key="`${entity.name}-${entity.type}`" class="tag">
          {{ entity.name }} · {{ entity.type }}
        </span>
        <span v-if="!entities.length">暂无</span>
      </div>
    </section>
    <section>
      <strong>原文链接</strong>
      <p>
        <a :href="article.url" target="_blank" rel="noreferrer">{{ article.url }}</a>
      </p>
    </section>
  </div>
</template>
