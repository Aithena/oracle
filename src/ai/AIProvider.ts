import type { AIDocumentInput, AIResult } from "./types";

export interface AIProvider {
  readonly name: string;
  summarize(document: AIDocumentInput): Promise<AIResult>;
}
