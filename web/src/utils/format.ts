import type { Article, ArticleEntity } from "@/api/types";

export function formatTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString();
}

export function formatClock(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatCountdown(value?: string | null, nowMs = Date.now()): string {
  if (!value) return "—";
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return "—";
  const ms = target - nowMs;
  if (ms <= 0) return "即将开始";
  const totalSec = Math.ceil(ms / 1000);
  if (totalSec < 60) return `${totalSec} 秒后`;
  const totalMin = Math.ceil(ms / 60_000);
  if (totalMin < 60) return `${totalMin} 分钟后`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins ? `${hours} 小时 ${mins} 分钟后` : `${hours} 小时后`;
}

export function displayTitle(article: Pick<Article, "displayTitle" | "titleZh" | "title">): string {
  return article.displayTitle || article.titleZh || article.title || "";
}

const CATEGORY_LABELS: Record<string, string> = {
  politics: "政治",
  economy: "经济",
  finance: "金融",
  technology: "科技",
  science: "科学",
  business: "商业",
  energy: "能源",
  military: "军事",
  geopolitics: "地缘政治",
  society: "社会",
  health: "健康",
  environment: "环境",
  natural_disaster: "自然灾害",
  other: "其他",
};

export function categoryLabel(value?: string | null): string {
  if (!value) return "";
  return CATEGORY_LABELS[value] ?? value;
}

export function importanceLabel(value?: number | null): string {
  if (value == null) return "未评分";
  if (value >= 0.8) return "高影响";
  if (value >= 0.6) return "重要";
  if (value >= 0.4) return "值得关注";
  if (value >= 0.2) return "一般";
  return "普通";
}

export function priorityLabel(value: number): string {
  if (value >= 10) return "高";
  if (value <= -10) return "低";
  return "中";
}

export function aiStatusLabel(status?: string | null): string {
  switch (status) {
    case "pending":
      return "待处理";
    case "processing":
      return "处理中";
    case "completed":
      return "已完成";
    case "failed":
      return "失败";
    case "skipped":
      return "已跳过";
    case "dismissed":
      return "已移除";
    default:
      return status ?? "";
  }
}

export function sourceStatusLabel(status?: string | null): string {
  const s = String(status ?? "").toLowerCase();
  if (s === "healthy") return "正常";
  if (s === "degraded") return "降级";
  if (s === "down") return "停摆";
  return status ? String(status).toUpperCase() : "停摆";
}

export function formatDuration(ms?: number | null): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}

export function formatTokens(value?: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const n = Math.round(value);
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function chatRoleLabel(role?: string | null): string {
  if (role === "system") return "系统";
  if (role === "user") return "用户";
  if (role === "assistant") return "助手";
  return role ?? "";
}

export function sourceStatusClass(status?: string | null): string {
  const s = String(status ?? "").toLowerCase();
  if (s === "healthy") return "healthy";
  if (s === "degraded") return "degraded";
  return "down";
}

export function asEntities(value: unknown): ArticleEntity[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is ArticleEntity => {
    if (!item || typeof item !== "object") return false;
    const rec = item as Record<string, unknown>;
    return typeof rec.name === "string" && typeof rec.type === "string";
  });
}
