import { Schema } from "effect";
import { PARTS_OF_SPEECH, PartOfSpeech } from "./decisions";

const Probability = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

/**
 * The decision model's raw answers for one word, one JSON line per word in the cache. Probabilities
 * are kept rather than labels so that changing a threshold never requires asking the model again.
 */
export const StoredAnswers = Schema.Struct({
  word: Schema.String,
  kind: Schema.Struct({
    label: Schema.Literals(["base", "derived", "proper", "junk"]),
    probabilities: Schema.Record(Schema.String, Probability),
  }),
  noun: Probability,
  verb: Probability,
  adjective: Probability,
  adverb: Probability,
  friendly: Probability,
  britishEnglish: Probability,
  physical: Probability,
});
export type StoredAnswers = Schema.Schema.Type<typeof StoredAnswers>;

export type Category = PartOfSpeech | "derived" | "proper" | "junk";

export interface WordCategorization {
  readonly word: string;
  /** Either one or more parts of speech, or exactly one of `derived`, `proper`, `junk`. */
  readonly categories: ReadonlyArray<Category>;
  readonly friendly: boolean;
  readonly britishEnglish: boolean;
  readonly physical: boolean;
}

const THRESHOLD = 0.5;

/**
 * A base word always gets at least one part of speech: when none clears the threshold, the most
 * likely one is used, since the model already judged it a real word.
 */
export function toCategorization(answers: StoredAnswers): WordCategorization {
  const flags = {
    friendly: answers.friendly >= THRESHOLD,
    britishEnglish: answers.britishEnglish >= THRESHOLD,
    physical: answers.physical >= THRESHOLD,
  };
  if (answers.kind.label !== "base") {
    return { word: answers.word, categories: [answers.kind.label], ...flags };
  }
  const likely = PARTS_OF_SPEECH.filter(partOfSpeech => answers[partOfSpeech] >= THRESHOLD);
  const mostLikely = PARTS_OF_SPEECH.reduce((best, partOfSpeech) =>
    answers[partOfSpeech] > answers[best] ? partOfSpeech : best,
  );
  return { word: answers.word, categories: likely.length > 0 ? likely : [mostLikely], ...flags };
}
