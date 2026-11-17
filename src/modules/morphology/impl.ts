import { join } from "path";
import { Effect, pipe } from "effect";
import { DecisionModel } from "effect/ai";
import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import { implementing, type EffectGen } from "effective-modules";
import { modules } from "..";
import type { PartOfSpeech } from "../categorizer/decisions";
import type { DecisionCacheCorrupt } from "../decision-cache/interface";
import { pluralCandidates, presentParticipleCandidates, thirdPersonCandidates } from "./candidates";
import { adjectiveDecisions, adverbDecisions, nounDecisions, verbDecisions } from "./decisions";
import type { IMorphology, Morphologies, MorphologyInput } from "./interface";
import {
  StoredMorphology,
  toAdjectiveMorphology,
  toAdverbMorphology,
  toNounMorphology,
  toVerbMorphology,
} from "./morphology";

const CACHE_FILE = join(import.meta.dir, "..", "..", "..", "cached", "morphology.jsonl");

interface Entry {
  readonly partOfSpeech: PartOfSpeech;
  readonly word: string;
}

const keyOf = ({ partOfSpeech, word }: Entry) => `${partOfSpeech}:${word}`;
const choice = <Label extends string>(answer: {
  readonly label: Label;
  readonly probabilities: { readonly [L in Label]: number };
}): { label: Label; probabilities: Readonly<Record<string, number>> } => ({
  label: answer.label,
  probabilities: answer.probabilities,
});
const rating = <Level extends string>(answer: {
  readonly rating: number;
  readonly label: Level;
  readonly probabilities: { readonly [L in Level]: number };
}) => ({ rating: answer.rating, ...choice(answer) });

export class MorphologyImpl
  extends implementing(modules.Morphology).uses(DecisionModel.DecisionModel, modules.DecisionCache)
  implements IMorphology
{
  *describe(input: MorphologyInput): EffectGen<Morphologies, AiError | PlatformError | DecisionCacheCorrupt> {
    const entries: Entry[] = (["noun", "verb", "adjective", "adverb"] as const).flatMap(partOfSpeech =>
      input[partOfSpeech].map(word => ({ partOfSpeech, word })),
    );
    const stored = yield* this.getDependency(modules.DecisionCache).answerAll({
      cacheFile: CACHE_FILE,
      label: "morphology",
      items: entries,
      itemKey: keyOf,
      storedKey: keyOf,
      stored: StoredMorphology,
      ask: entry => this.ask(entry, input.knownWords),
    });
    const get = <P extends PartOfSpeech>(partOfSpeech: P, word: string) =>
      stored.get(keyOf({ partOfSpeech, word })) as Extract<StoredMorphology, { partOfSpeech: P }>;
    return {
      noun: input.noun.map(word => toNounMorphology(get("noun", word))),
      verb: input.verb.map(word => toVerbMorphology(get("verb", word))),
      adjective: input.adjective.map(word => toAdjectiveMorphology(get("adjective", word))),
      adverb: input.adverb.map(word => toAdverbMorphology(get("adverb", word))),
    };
  }

  private ask(
    { partOfSpeech, word }: Entry,
    knownWords: ReadonlySet<string>,
  ): Effect.Effect<{ stored: StoredMorphology; inputTokens: number }, AiError> {
    const decisionModel = this.getDependency(DecisionModel.DecisionModel);
    const withTokens = <A>(
      effect: Effect.Effect<{ answers: A; usage: { readonly inputTokens?: number | undefined } }, AiError>,
      toStored: (answers: A) => StoredMorphology,
    ) =>
      pipe(effect, Effect.map(({ answers, usage }) => ({ stored: toStored(answers), inputTokens: usage.inputTokens ?? 0 })));
    switch (partOfSpeech) {
      case "noun":
        return withTokens(
          decisionModel.decide(nounDecisions(word, pluralCandidates(word, knownWords)), { input: { word } }),
          answers => ({
            partOfSpeech,
            word,
            plural: choice(answers.plural),
            syllables: choice(answers.syllables),
            familiarity: rating(answers.familiarity),
          }),
        );
      case "verb":
        return withTokens(
          decisionModel.decide(
            verbDecisions(word, thirdPersonCandidates(word, knownWords), presentParticipleCandidates(word, knownWords)),
            { input: { word } },
          ),
          answers => ({
            partOfSpeech,
            word,
            thirdPersonSingular: choice(answers.thirdPersonSingular),
            presentParticiple: choice(answers.presentParticiple),
            syllables: choice(answers.syllables),
            familiarity: rating(answers.familiarity),
          }),
        );
      case "adjective":
        return withTokens(
          decisionModel.decide(adjectiveDecisions(word), { input: { word } }),
          answers => ({ partOfSpeech, word, syllables: choice(answers.syllables), familiarity: rating(answers.familiarity) }),
        );
      case "adverb":
        return withTokens(
          decisionModel.decide(adverbDecisions(word), { input: { word } }),
          answers => ({
            partOfSpeech,
            word,
            initial: answers.initial.probability,
            medial: answers.medial.probability,
            post: answers.post.probability,
            syllables: choice(answers.syllables),
            familiarity: rating(answers.familiarity),
          }),
        );
    }
  }
}
