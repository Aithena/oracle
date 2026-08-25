import type { AIDocumentInput, AISummarizeOutcome } from "./types";

export interface AIProvider {
  readonly name: string;
  summarize(document: AIDocumentInput): Promise<AISummarizeOutcome>;
}
