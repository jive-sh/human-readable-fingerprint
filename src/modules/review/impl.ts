import { join } from "path";
import { Effect, pipe } from "effect";
import { DecisionModel } from "effect/ai";
import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import { implementing, type EffectGen } from "effective-modules";
import { modules } from "..";
import { PARTS_OF_SPEECH, type PartOfSpeech } from "../categorizer/decisions";
import type { DecisionCacheCorrupt } from "../decision-cache/interface";
import { reviewDecisions } from "./decisions";
import type { IWordReview, ReviewInput, Reviews } from "./interface";
import { StoredReview, toWordReview } from "./review";

const CACHE_FILE = join(import.meta.dir, "..", "..", "..", "cached", "review.jsonl");

interface Entry {
  readonly partOfSpeech: PartOfSpeech;
  readonly word: string;
}

const keyOf = ({ partOfSpeech, word }: Entry) => `${partOfSpeech}:${word}`;

export class WordReviewImpl
  extends implementing(modules.WordReview).uses(DecisionModel.DecisionModel, modules.DecisionCache)
  implements IWordReview
{
  *review(input: ReviewInput): EffectGen<Reviews, AiError | PlatformError | DecisionCacheCorrupt> {
    const decisionModel = this.getDependency(DecisionModel.DecisionModel);
    const entries: Entry[] = PARTS_OF_SPEECH.flatMap(partOfSpeech => input[partOfSpeech].map(word => ({ partOfSpeech, word })));
    const stored = yield* this.getDependency(modules.DecisionCache).answerAll({
      cacheFile: CACHE_FILE,
      label: "review",
      items: entries,
      itemKey: keyOf,
      storedKey: keyOf,
      stored: StoredReview,
      ask: ({ partOfSpeech, word }): Effect.Effect<{ stored: StoredReview; inputTokens: number }, AiError> =>
        pipe(
          decisionModel.decide(reviewDecisions(word, partOfSpeech), { input: { word } }),
          Effect.map(({ answers, usage }) => ({
            stored: {
              partOfSpeech,
              word,
              baseForm: answers.baseForm.probability,
              genuinePartOfSpeech: answers.genuinePartOfSpeech.probability,
              properOrBrand: answers.properOrBrand.probability,
              standardSpelling: answers.standardSpelling.probability,
              ...(answers.category === undefined
                ? {}
                : { category: { label: answers.category.label, probabilities: answers.category.probabilities } }),
            },
            inputTokens: usage.inputTokens ?? 0,
          })),
        ),
    });
    const reviewsOf = (partOfSpeech: PartOfSpeech) =>
      input[partOfSpeech].map(word => toWordReview(stored.get(keyOf({ partOfSpeech, word }))!));
    return { noun: reviewsOf("noun"), verb: reviewsOf("verb"), adjective: reviewsOf("adjective"), adverb: reviewsOf("adverb") };
  }
}
