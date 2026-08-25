import { computed, onMounted, onUnmounted, ref } from "vue";
import { getCollectorStatus, runCollectors } from "@/api/client";
import type { CollectorStatus } from "@/api/types";
import { formatClock, formatCountdown } from "@/utils/format";

const status = ref<CollectorStatus | null>(null);
const now = ref(Date.now());
const triggering = ref(false);
let subscribers = 0;
let pollTimer: number | undefined;
let clockTimer: number | undefined;

function pollDelayMs(): number {
  if (status.value?.running || triggering.value) return 2000;
  const next = status.value?.nextRunAt;
  if (next) {
    const remain = new Date(next).getTime() - Date.now();
    if (remain >= 0 && remain < 20_000) return 1500;
  }
  return 8000;
}

async function refresh(): Promise<void> {
  try {
    status.value = await getCollectorStatus();
  } catch {
    // keep last known status
  }
}

function schedulePoll(): void {
  pollTimer = window.setTimeout(async () => {
    await refresh();
    if (subscribers > 0) schedulePoll();
  }, pollDelayMs());
}

function start(): void {
  if (subscribers !== 1) return;
  void refresh();
  schedulePoll();
  clockTimer = window.setInterval(() => {
    now.value = Date.now();
  }, 1000);
}

function stop(): void {
  if (subscribers > 0) return;
  if (pollTimer) window.clearTimeout(pollTimer);
  if (clockTimer) window.clearInterval(clockTimer);
  pollTimer = undefined;
  clockTimer = undefined;
}

export function useCollectorStatus() {
  onMounted(() => {
    subscribers += 1;
    start();
  });

  onUnmounted(() => {
    subscribers = Math.max(0, subscribers - 1);
    stop();
  });

  const running = computed(
    () => Boolean(status.value?.running) || triggering.value
  );

  const nextRunLabel = computed(() =>
    formatCountdown(status.value?.nextRunAt, now.value)
  );

  const nextRunClock = computed(() => formatClock(status.value?.nextRunAt));

  const currentSource = computed(() => status.value?.sourceId ?? "");

  async function trigger() {
    if (running.value) return { status: "running", items: [] };
    triggering.value = true;
    try {
      return await runCollectors();
    } finally {
      triggering.value = false;
      await refresh();
    }
  }

  return {
    status,
    running,
    triggering,
    currentSource,
    nextRunLabel,
    nextRunClock,
    refresh,
    trigger,
  };
}
