<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { listArticles, listCategories } from "@/api/client";
import type { Article, CategoryCount } from "@/api/types";
import ArticleCard from "@/components/ArticleCard.vue";
import { categoryLabel } from "@/utils/format";

const PAGE_SIZE = 30;

const route = useRoute();
const router = useRouter();

const loading = ref(true);
const error = ref("");
const categories = ref<CategoryCount[]>([]);
const articles = ref<Article[]>([]);
const total = ref(0);
const page = ref(1);

const filters = reactive({
  aiSummary: "summarized",
  category: "",
  keyword: "",
  importanceMin: "",
  source: "",
});

const aiSummaryOptions = [
  { value: "", label: "全部" },
  { value: "summarized", label: "已摘要" },
  { value: "unsummarized", label: "未摘要" },
] as const;

const showPager = computed(() => total.value > PAGE_SIZE);

function readQuery(): void {
  const rawSummary = route.query.aiSummary;
  if (rawSummary === "all") {
    filters.aiSummary = "";
  } else if (rawSummary === "summarized" || rawSummary === "unsummarized") {
    filters.aiSummary = rawSummary;
  } else {
    filters.aiSummary = "summarized";
  }
  filters.category = String(route.query.category ?? "");
  filters.keyword = String(route.query.keyword ?? "");
  filters.importanceMin = String(route.query.importanceMin ?? "");
  filters.source = String(route.query.source ?? "");
  const raw = Number(route.query.page ?? 1);
  page.value = Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
}

function buildQuery(nextPage: number): Record<string, string> {
  const next: Record<string, string> = {};
  if (filters.aiSummary === "") {
    next.aiSummary = "all";
  } else if (filters.aiSummary !== "summarized") {
    next.aiSummary = filters.aiSummary;
  }
  for (const [key, value] of Object.entries(filters)) {
    if (key === "aiSummary") continue;
    const trimmed = value.trim();
    if (trimmed) next[key] = trimmed;
  }
  if (nextPage > 1) next.page = String(nextPage);
  return next;
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    const [categoryRes, query] = await Promise.all([
      listCategories(),
      listArticles({
        page: page.value,
        pageSize: PAGE_SIZE,
        aiSummary:
          filters.aiSummary === "summarized" || filters.aiSummary === "unsummarized"
            ? filters.aiSummary
            : undefined,
        category: filters.category || undefined,
        keyword: filters.keyword || undefined,
        importanceMin: filters.importanceMin || undefined,
        source: filters.source || undefined,
      }),
    ]);
    categories.value = categoryRes.items ?? [];
    articles.value = query.items ?? [];
    total.value = query.total ?? 0;
    const maxPage = Math.max(1, Math.ceil(total.value / PAGE_SIZE) || 1);
    if (page.value > maxPage) {
      void router.replace({ path: "/feed", query: buildQuery(maxPage) });
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}

function applyFilters(): void {
  void router.push({ path: "/feed", query: buildQuery(1) });
}

function onPageChange(next: number): void {
  void router.push({ path: "/feed", query: buildQuery(next) });
}

watch(
  () => route.query,
  () => {
    readQuery();
    void load();
  }
);

onMounted(() => {
  readQuery();
  void load();
});
</script>

<template>
  <h1 class="hero-line">信息流</h1>
  <p class="lede">按分类、关键词与重要度筛选已入库内容。仅高价值信息会进入 AI 队列；其余入库但不做摘要。</p>

  <section class="panel">
    <el-form class="toolbar" :inline="true" @submit.prevent="applyFilters">
      <el-select
        v-model="filters.aiSummary"
        style="width: 8rem"
      >
        <el-option
          v-for="option in aiSummaryOptions"
          :key="option.value || 'all'"
          :label="option.label"
          :value="option.value"
        />
      </el-select>
      <el-select
        v-model="filters.category"
        clearable
        placeholder="全部分类"
        style="width: 10rem"
      >
        <el-option
          v-for="item in categories"
          :key="item.category"
          :label="`${categoryLabel(item.category)} (${item.count})`"
          :value="item.category"
        />
      </el-select>
      <el-input v-model="filters.keyword" placeholder="关键词" clearable style="width: 10rem" />
      <el-input
        v-model="filters.importanceMin"
        placeholder="最低重要度"
        clearable
        style="width: 9rem"
      />
      <el-input v-model="filters.source" placeholder="来源 source" clearable style="width: 10rem" />
      <el-button type="primary" native-type="submit">筛选</el-button>
    </el-form>

    <el-skeleton v-if="loading" :rows="8" animated />
    <el-alert v-else-if="error" type="error" :title="`加载失败：${error}`" show-icon :closable="false" />
    <template v-else>
      <div class="meta" style="margin-bottom: 0.75rem">共 {{ total }} 条</div>
      <div v-if="articles.length" class="list">
        <ArticleCard v-for="article in articles" :key="article.id" :article="article" />
      </div>
      <el-empty v-else description="没有匹配结果。" />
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
</style>
