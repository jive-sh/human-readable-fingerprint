import { Option, Schema } from "effect";
import { ADJECTIVE_ORDER, type AdjectiveCategory } from "./decisions";

const Probability = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

/** The decision model's raw review answers for one word in one part of speech: one JSON line in the cache. */
export const StoredReview = Schema.Struct({
  partOfSpeech: Schema.Literals(["noun", "verb", "adjective", "adverb"]),
  word: Schema.String,
  baseForm: Probability,
  genuinePartOfSpeech: Probability,
  properOrBrand: Probability,
  standardSpelling: Probability,
  category: Schema.optionalKey(
    Schema.Struct({ label: Schema.Literals(ADJECTIVE_ORDER), probabilities: Schema.Record(Schema.String, Probability) }),
  ),
});
export type StoredReview = Schema.Schema.Type<typeof StoredReview>;

export interface WordReview {
  readonly word: string;
  /** Why the word should not be in a list; empty when it passes. */
  readonly problems: ReadonlyArray<string>;
  /** Adjectives only. */
  readonly category: Option.Option<AdjectiveCategory>;
}

const THRESHOLD = 0.5;

export function toWordReview(stored: StoredReview): WordReview {
  const problems = [
    ...(stored.baseForm < THRESHOLD ? ["not the base form"] : []),
    ...(stored.genuinePartOfSpeech < THRESHOLD ? [`not genuinely ${stored.partOfSpeech === "adjective" || stored.partOfSpeech === "adverb" ? "an" : "a"} ${stored.partOfSpeech}`] : []),
    ...(stored.properOrBrand >= THRESHOLD ? ["proper noun or brand"] : []),
    ...(stored.standardSpelling < THRESHOLD ? ["non-standard spelling"] : []),
  ];
  return {
    word: stored.word,
    problems,
    category: stored.category === undefined ? Option.none() : Option.some(stored.category.label),
  };
}
