import type {
  DataSourceAdapter,
  FetchOptions,
  NormalizedDocument,
  RawDocument,
} from "../base/DataSourceAdapter";
import { normalizeRawDocument } from "../../processors/normalizer/normalizeDocument";
import type { GdeltMode } from "../../config";
import type { Logger } from "../../utils/logger";
import { GdeltClient } from "./GdeltClient";
import { GkgCollector } from "./GkgCollector";
import { EventCollector } from "./EventCollector";
import {
  loadGdeltFixture,
  type GdeltFixtureName,
} from "./mockFixtures";

export type GdeltSourceKind = "gkg" | "events";

export class GdeltAdapter implements DataSourceAdapter {
  readonly sourceId: string;
  readonly name: string;

  private readonly client: GdeltClient;
  private readonly gkg: GkgCollector;
  private readonly events: EventCollector;
  private lastCursorFromFetch: string | null = null;

  constructor(
    private readonly kind: GdeltSourceKind,
    private readonly mode: GdeltMode,
    logger: Logger
  ) {
    this.sourceId = kind === "gkg" ? "gdelt_gkg" : "gdelt_events";
    this.name = kind === "gkg" ? "GDELT GKG" : "GDELT Events";
    this.client = new GdeltClient(logger);
    this.gkg = new GkgCollector(this.client);
    this.events = new EventCollector(this.client);
  }

  getLastCursorFromFetch(): string | null {
    return this.lastCursorFromFetch;
  }

  async fetch(options: FetchOptions): Promise<RawDocument[]> {
    if (this.mode === "mock") {
      const fixture = (options.fixture ?? "normal") as GdeltFixtureName;
      const records = loadGdeltFixture(fixture, this.sourceId);
      this.lastCursorFromFetch = "20260825120000";
      return records.slice(0, options.maxRecords ?? records.length);
    }

    const collected =
      this.kind === "gkg"
        ? await this.gkg.collect({
            cursor: options.cursor,
            maxRecords: options.maxRecords ?? 200,
            maxFiles: 1,
          })
        : await this.events.collect({
            cursor: options.cursor,
            maxRecords: options.maxRecords ?? 200,
            maxFiles: 1,
          });

    this.lastCursorFromFetch = collected.latestCursor;
    return collected.records;
  }

  async normalize(record: RawDocument): Promise<NormalizedDocument | null> {
    return normalizeRawDocument(record);
  }
}
