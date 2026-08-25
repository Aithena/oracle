export const DEFAULT_COLLECTOR_INTERVAL_MINUTES = 15;
export const STALE_COLLECTOR_RUN_MS = 10 * 60 * 1000;

export const GDELT_SOURCE_IDS = ["gdelt_gkg", "gdelt_events"] as const;

export function collectorIntervalMs(
  minutes = DEFAULT_COLLECTOR_INTERVAL_MINUTES
): number {
  return minutes * 60 * 1000;
}

/** Next clock-aligned slot matching a cron like every N minutes. */
export function nextCollectorRunAt(
  nowMs = Date.now(),
  intervalMinutes = DEFAULT_COLLECTOR_INTERVAL_MINUTES
): Date {
  const interval = collectorIntervalMs(intervalMinutes);
  const next = Math.ceil((nowMs + 1) / interval) * interval;
  return new Date(next);
}

export function msUntilNextCollectorRun(
  nowMs = Date.now(),
  intervalMinutes = DEFAULT_COLLECTOR_INTERVAL_MINUTES
): number {
  return Math.max(0, nextCollectorRunAt(nowMs, intervalMinutes).getTime() - nowMs);
}
