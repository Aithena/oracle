<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRoute } from "vue-router";
import { getHealth } from "@/api/client";
import { useCollectorStatus } from "@/composables/useCollectorStatus";

const route = useRoute();
const clock = ref("");
const runtimeHint = ref("");
const runtimeError = ref(false);
let timer: number | undefined;

const collector = useCollectorStatus();

const navItems = [
  { to: "/", name: "home", label: "首页" },
  { to: "/feed", name: "feed", label: "信息" },
  { to: "/queue", name: "queue", label: "队列" },
  { to: "/sources", name: "sources", label: "数据源" },
  { to: "/ai-calls", name: "ai-calls", label: "AI调用记录" },
  { to: "/history", name: "history", label: "拉取历史" },
] as const;

function isActive(name: (typeof navItems)[number]["name"]): boolean {
  if (name === "home") return route.name === "home";
  if (name === "feed") return route.name === "feed" || route.name === "article";
  return route.name === name;
}

function tickClock(): void {
  clock.value = new Date().toLocaleString();
}

async function refreshRuntimeHint(): Promise<void> {
  try {
    const health = await getHealth();
    const backend = health.aiBackend ?? health.aiProvider;
    const model = health.aiModel;
    if (backend !== "mock" && health.activeBackendConfigured === false) {
      runtimeHint.value =
        backend === "zhipu"
          ? "未读到 ZHIPU_API_KEY（请确认 .dev.vars 并重启）"
          : backend === "siliconflow"
            ? "未读到 SILICONFLOW_API_KEY（请确认 .dev.vars 并重启）"
            : "未读到 AI_API_KEY（请确认 .dev.vars 并重启当前端口的 npm run dev）";
      runtimeError.value = true;
    } else {
      const label =
        backend === "zhipu"
          ? "智谱"
          : backend === "siliconflow"
            ? "硅基流动"
            : backend === "deepseek"
              ? "DeepSeek"
              : backend === "mock" || health.aiProvider === "mock"
                ? "Mock AI"
                : "Real AI";
      runtimeHint.value = model
        ? `${label} · ${model} · ${location.port || "80"}`
        : `${label} · ${location.port || "80"}`;
      runtimeError.value = false;
    }
  } catch {
    runtimeHint.value = "API 不可用";
    runtimeError.value = true;
  }
}

const hintClass = computed(() => (runtimeError.value ? "error" : ""));

const collectLabel = computed(() => {
  if (!collector.status.value) return "正在读取采集计划…";
  if (!collector.running.value) {
    return `下次自动拉取 ${collector.nextRunClock.value} · ${collector.nextRunLabel.value}`;
  }
  const source = collector.currentSource.value;
  return source ? `正在拉取 ${source}` : "正在拉取数据";
});

onMounted(() => {
  tickClock();
  timer = window.setInterval(tickClock, 1000);
  void refreshRuntimeHint();
});

onUnmounted(() => {
  if (timer) window.clearInterval(timer);
});
</script>

<template>
  <div class="atmosphere" aria-hidden="true" />
  <div class="app">
    <header class="top">
      <router-link class="brand" to="/">
        <span class="brand-mark">ORACLE</span>
        <span class="brand-sub">World Intelligence</span>
      </router-link>
      <nav class="nav">
        <router-link
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          :class="{ active: isActive(item.name) }"
        >
          {{ item.label }}
        </router-link>
      </nav>
    </header>

    <div
      class="collect-strip"
      :class="{ active: collector.running.value }"
      aria-live="polite"
    >
      <div v-if="collector.running.value" class="collect-strip-track">
        <div class="collect-strip-bar" />
      </div>
      <div class="collect-strip-label">{{ collectLabel }}</div>
    </div>

    <main class="view">
      <router-view />
    </main>

    <footer class="foot">
      <span>V0.1 Local First</span>
      <span :class="hintClass">{{ runtimeHint }}</span>
      <span>{{ clock }}</span>
    </footer>
  </div>
</template>
