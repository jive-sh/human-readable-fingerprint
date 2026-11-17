import { Option, Schema } from "effect";
import type { AdverbPosition } from "../../morphology";
import { FAMILIARITY_LEVELS, NONE_OF_THESE, SYLLABLE_LEVELS, UNCOUNTABLE } from "./decisions";

const Probability = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }));
const Choice = Schema.Struct({ label: Schema.String, probabilities: Schema.Record(Schema.String, Probability) });
const Rating = Schema.Struct({ label: Schema.Literals(SYLLABLE_LEVELS), probabilities: Schema.Record(Schema.String, Probability) });
/** `rating` is the probability-weighted level, 0 (unknown) to 4 (very common). */
const Familiarity = Schema.Struct({
  rating: Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: FAMILIARITY_LEVELS.length - 1 })),
  label: Schema.Literals(FAMILIARITY_LEVELS),
  probabilities: Schema.Record(Schema.String, Probability),
});

/** The decision model's raw answers for one word in one part of speech: one JSON line in the cache. */
export const StoredMorphology = Schema.Union([
  Schema.Struct({ partOfSpeech: Schema.Literal("noun"), word: Schema.String, plural: Choice, syllables: Rating, familiarity: Familiarity }),
  Schema.Struct({
    partOfSpeech: Schema.Literal("verb"),
    word: Schema.String,
    thirdPersonSingular: Choice,
    presentParticiple: Choice,
    syllables: Rating,
    familiarity: Familiarity,
  }),
  Schema.Struct({ partOfSpeech: Schema.Literal("adjective"), word: Schema.String, syllables: Rating, familiarity: Familiarity }),
  Schema.Struct({
    partOfSpeech: Schema.Literal("adverb"),
    word: Schema.String,
    initial: Probability,
    medial: Probability,
    post: Probability,
    syllables: Rating,
    familiarity: Familiarity,
  }),
]);
export type StoredMorphology = Schema.Schema.Type<typeof StoredMorphology>;

export interface NounMorphology {
  readonly word: string;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  readonly familiarity: number;
  /** None when the noun is uncountable or no generated form was right. */
  readonly plural: Option.Option<string>;
  readonly syllables: number;
}
export interface VerbMorphology {
  readonly word: string;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  readonly familiarity: number;
  readonly thirdPersonSingular: Option.Option<string>;
  readonly presentParticiple: Option.Option<string>;
  readonly syllables: number;
}
export interface AdjectiveMorphology {
  readonly word: string;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  readonly familiarity: number;
  readonly syllables: number;
}
export interface AdverbMorphology {
  readonly word: string;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  readonly familiarity: number;
  readonly positions: ReadonlyArray<AdverbPosition>;
  readonly syllables: number;
}

const THRESHOLD = 0.5;

/** Six means six or more. */
export const syllableCount = (rating: { readonly label: (typeof SYLLABLE_LEVELS)[number] }) =>
  SYLLABLE_LEVELS.indexOf(rating.label) + 1;

const chosenForm = (choice: { readonly label: string }) =>
  choice.label === NONE_OF_THESE || choice.label === UNCOUNTABLE ? Option.none() : Option.some(choice.label);

export const positionsOf = (answers: { readonly initial: number; readonly medial: number; readonly post: number }) =>
  (["initial", "medial", "post"] as const).filter(position => answers[position] >= THRESHOLD);

export const toNounMorphology = (stored: Extract<StoredMorphology, { partOfSpeech: "noun" }>): NounMorphology => ({
  word: stored.word,
  plural: chosenForm(stored.plural),
  syllables: syllableCount(stored.syllables),
  familiarity: stored.familiarity.rating,
});

export const toVerbMorphology = (stored: Extract<StoredMorphology, { partOfSpeech: "verb" }>): VerbMorphology => ({
  word: stored.word,
  thirdPersonSingular: chosenForm(stored.thirdPersonSingular),
  presentParticiple: chosenForm(stored.presentParticiple),
  syllables: syllableCount(stored.syllables),
  familiarity: stored.familiarity.rating,
});

export const toAdjectiveMorphology = (stored: Extract<StoredMorphology, { partOfSpeech: "adjective" }>): AdjectiveMorphology => ({
  word: stored.word,
  syllables: syllableCount(stored.syllables),
  familiarity: stored.familiarity.rating,
});

export const toAdverbMorphology = (stored: Extract<StoredMorphology, { partOfSpeech: "adverb" }>): AdverbMorphology => ({
  word: stored.word,
  positions: positionsOf(stored),
  syllables: syllableCount(stored.syllables),
  familiarity: stored.familiarity.rating,
});
