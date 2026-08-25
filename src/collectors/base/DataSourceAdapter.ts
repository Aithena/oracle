export interface FetchOptions {
  /** Exclusive lower bound cursor (GDELT timestamp YYYYMMDDHHMMSS). */
  cursor?: string | null;
  /** Soft cap on records processed this run. */
  maxRecords?: number;
  /** Mock fixture name when GDELT_MODE=mock. */
  fixture?: string;
}

export interface RawDocument {
  source: string;
  sourceId: string;
  title?: string;
  url?: string;
  publishedAt?: string;
  language?: string;
  rawPayload?: unknown;
}

export interface NormalizedDocument {
  source: string;
  sourceDocumentId: string;
  title: string;
  url: string;
  publishedAt: string;
  collectedAt: string;
  language: string;
  sourceName?: string;
  sourceCountry?: string;
  content?: string;
  contentHash: string;
  themes?: string;
  goldstein?: number;
  eventCode?: string;
}

export interface DataSourceAdapter {
  sourceId: string;
  name: string;
  fetch(options: FetchOptions): Promise<RawDocument[]>;
  normalize(record: RawDocument): Promise<NormalizedDocument | null>;
}
