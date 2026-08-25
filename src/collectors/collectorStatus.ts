import type { Database } from "../db/Database";
import type { AppConfig } from "../config";
import {
  getLatestFinishedCollectorRun,
  listRunningCollectorRuns,
  markStaleCollectorRuns,
} from "../db/collectorRuns";
import {
  nextCollectorRunAt,
  STALE_COLLECTOR_RUN_MS,
} from "./schedule";

export interface CollectorRuntimeStatus {
  running: boolean;
  sourceId: string | null;
  startedAt: string | null;
  intervalMinutes: number;
  nextRunAt: string;
  lastFinishedAt: string | null;
  lastStatus: string | null;
  lastSourceId: string | null;
}

export async function getCollectorRuntimeStatus(
  db: Database,
  config: AppConfig,
  nowMs = Date.now()
): Promise<CollectorRuntimeStatus> {
  await markStaleCollectorRuns(
    db,
    new Date(nowMs - STALE_COLLECTOR_RUN_MS).toISOString()
  );

  const runningRows = await listRunningCollectorRuns(db);
  const current = runningRows[0] ?? null;
  const last = await getLatestFinishedCollectorRun(db);
  const running = Boolean(current);

  return {
    running,
    sourceId: current?.source_id ?? null,
    startedAt: current?.started_at ?? null,
    intervalMinutes: config.collectorIntervalMinutes,
    nextRunAt: nextCollectorRunAt(nowMs, config.collectorIntervalMinutes).toISOString(),
    lastFinishedAt: last?.finished_at ?? null,
    lastStatus: last?.status ?? null,
    lastSourceId: last?.source_id ?? null,
  };
}
