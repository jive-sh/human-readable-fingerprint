import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import type { EffectGen } from "effective-modules";
import type { PartOfSpeech } from "../categorizer/decisions";
import type { DecisionCacheCorrupt } from "../decision-cache/interface";
import type { WordReview } from "./review";

export type ReviewInput = { readonly [P in PartOfSpeech]: ReadonlyArray<string> };
export type Reviews = { readonly [P in PartOfSpeech]: ReadonlyArray<WordReview> };

export interface IWordReview {
  /**
   * Final quality checks — base form, genuine part of speech, proper noun or brand, standard spelling,
   * and each adjective's ordering category — for words already on their way to a list, in input order.
   */
  review(input: ReviewInput): EffectGen<Reviews, AiError | PlatformError | DecisionCacheCorrupt>;
}
