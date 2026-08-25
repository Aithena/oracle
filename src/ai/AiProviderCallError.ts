import type { AICallMeta } from "./types";

/** Thrown by providers when an API/parse failure still has call metadata to persist. */
export class AiProviderCallError extends Error {
  readonly call: AICallMeta;

  constructor(message: string, call: AICallMeta) {
    super(message);
    this.name = "AiProviderCallError";
    this.call = call;
  }
}
