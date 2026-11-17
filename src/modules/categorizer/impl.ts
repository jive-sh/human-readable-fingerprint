import { join } from "path";
import { Effect, pipe } from "effect";
import { DecisionModel } from "effect/ai";
import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import { implementing, type EffectGen } from "effective-modules";
import { modules } from "..";
import type { DecisionCacheCorrupt } from "../decision-cache/interface";
import { StoredAnswers, toCategorization, type WordCategorization } from "./categorization";
import { WordDecisions } from "./decisions";
import type { CategorizationInput, ICategorizer } from "./interface";

const CACHE_FILE = join(import.meta.dir, "..", "..", "..", "cached", "categorization.jsonl");

export class CategorizerImpl
  extends implementing(modules.Categorizer).uses(DecisionModel.DecisionModel, modules.DecisionCache)
  implements ICategorizer
{
  *categorize(
    words: ReadonlyArray<CategorizationInput>,
  ): EffectGen<ReadonlyArray<WordCategorization>, AiError | PlatformError | DecisionCacheCorrupt> {
    const decisionModel = this.getDependency(DecisionModel.DecisionModel);
    const answers = yield* this.getDependency(modules.DecisionCache).answerAll({
      cacheFile: CACHE_FILE,
      label: "categorization",
      items: words,
      itemKey: ({ word }) => word,
      storedKey: ({ word }) => word,
      stored: StoredAnswers,
      ask: input =>
        pipe(
          decisionModel.decide(WordDecisions, { input }),
          Effect.map(({ answers, usage }) => ({
            stored: {
              word: input.word,
              kind: { label: answers.kind.label, probabilities: answers.kind.probabilities },
              noun: answers.noun.probability,
              verb: answers.verb.probability,
              adjective: answers.adjective.probability,
              adverb: answers.adverb.probability,
              friendly: answers.friendly.probability,
              britishEnglish: answers.britishEnglish.probability,
              physical: answers.physical.probability,
            },
            inputTokens: usage.inputTokens ?? 0,
          })),
        ),
    });
    return words.map(({ word }) => toCategorization(answers.get(word)!));
  }
}
