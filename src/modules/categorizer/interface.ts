import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import type { EffectGen } from "effective-modules";
import type { DecisionCacheCorrupt } from "../decision-cache/interface";
import type { WordCategorization } from "./categorization";
import type { PartOfSpeech } from "./decisions";

export interface CategorizationInput {
  readonly word: string;
  readonly wordnetPartsOfSpeech: ReadonlyArray<PartOfSpeech>;
}

export interface ICategorizer {
  /** Categorizes every given word, in input order, asking the decision model only about uncached words. */
  categorize(
    words: ReadonlyArray<CategorizationInput>,
  ): EffectGen<ReadonlyArray<WordCategorization>, AiError | PlatformError | DecisionCacheCorrupt>;
}
