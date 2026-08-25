<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { Article } from "@/api/types";
import { categoryLabel, displayTitle, formatTime, importanceLabel } from "@/utils/format";

const props = defineProps<{
  article: Article;
}>();

const router = useRouter();
const keywords = computed(() => (props.article.keywords ?? []).slice(0, 6));
const title = computed(() => displayTitle(props.article));
const importanceText = computed(() => {
  const value = props.article.importance;
  const label = importanceLabel(value);
  return value != null ? `${label} ${value.toFixed(2)}` : label;
});

function open(): void {
  void router.push({ name: "article", params: { id: props.article.id } });
}
</script>

<template>
  <button class="item" type="button" @click="open">
    <div class="item-title">{{ title }}</div>
    <div class="meta">
      <span>{{ article.source }}</span>
      <span>{{ formatTime(article.publishedAt) }}</span>
      <span v-if="article.category" class="pill">{{ categoryLabel(article.category) }}</span>
      <span class="pill">{{ importanceText }}</span>
    </div>
    <div v-if="article.summary">{{ article.summary }}</div>
    <div v-if="keywords.length" class="tags">
      <span v-for="keyword in keywords" :key="keyword" class="tag">{{ keyword }}</span>
    </div>
  </button>
</template>
