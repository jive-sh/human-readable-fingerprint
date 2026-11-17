import { Data, type Effect, type Schema } from "effect";
import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import type { EffectGen } from "effective-modules";

export class DecisionCacheCorrupt extends Data.TaggedError("DecisionCacheCorrupt")<{
  readonly path: string;
  readonly line: number;
  readonly description: string;
}> {}

export interface AnswerAllOptions<Item, Stored> {
  /** JSON-lines file holding one stored answer per line. */
  readonly cacheFile: string;
  /** Shown in progress logs, e.g. "categorization". */
  readonly label: string;
  readonly items: ReadonlyArray<Item>;
  readonly itemKey: (item: Item) => string;
  readonly storedKey: (stored: Stored) => string;
  readonly stored: Schema.Codec<Stored, unknown>;
  readonly ask: (item: Item) => Effect.Effect<{ readonly stored: Stored; readonly inputTokens: number }, AiError>;
}

export interface IDecisionCache {
  /**
   * Returns a stored answer for every item. Items already in the cache file are read from it; the rest
   * are asked at a pace under the decision model's rate limit, with retryable failures retried, and
   * each answer is appended to the file as it arrives so an interrupted run loses only what was in
   * flight.
   */
  answerAll<Item, Stored>(
    options: AnswerAllOptions<Item, Stored>,
  ): EffectGen<ReadonlyMap<string, Stored>, AiError | PlatformError | DecisionCacheCorrupt>;
}
