import { Schema } from "effect";
import { Decision } from "effect/ai";
import type { PartOfSpeech } from "../categorizer/decisions";

/**
 * The order English stacks adjectives in before a noun ("lovely little old round red Italian wooden
 * dining table"). An adjective's category decides where it goes when several precede one noun.
 */
export const ADJECTIVE_ORDER = [
  "opinion", "size", "physical-quality", "shape", "age", "colour", "origin", "material", "type", "purpose",
] as const;
export type AdjectiveCategory = (typeof ADJECTIVE_ORDER)[number];

const CATEGORY_DESCRIPTIONS: Record<AdjectiveCategory, string> = {
  opinion: "a judgement or feeling: lovely, cheeky, stunning, worried",
  size: "how big or small: tiny, huge, tall",
  "physical-quality": "texture, condition or state: rough, brittle, drowsy, wet",
  shape: "outline or form: round, oval, square",
  age: "how old or new: ancient, young, modern",
  colour: "a colour or pattern: amber, pinkish, striped",
  origin: "where it comes from: Italian, lunar, coastal",
  material: "what it is made of: wooden, woollen, golden",
  type: "a kind or class: electric, digital, financial",
  purpose: "what it is for: dining, sleeping, racing",
};

const an = (partOfSpeech: PartOfSpeech) => (partOfSpeech === "adjective" || partOfSpeech === "adverb" ? "an" : "a");

/** Quality checks on a word already on its way to a fingerprint list, asked in one call. */
export const reviewDecisions = (word: string, partOfSpeech: PartOfSpeech) =>
  Decision.make({
    input: Schema.Struct({ word: Schema.String }),
    decisions: {
      baseForm: Decision.probability({
        instructions:
          `"${word}" is the plain dictionary form, not a comparative or superlative (blonder), a plural, or a ` +
          `conjugation (lied, crossing).`,
      }),
      genuinePartOfSpeech: Decision.probability({
        instructions:
          `"${word}" is genuinely used as ${an(partOfSpeech)} ${partOfSpeech} in ordinary English, not a word from ` +
          `another part of speech pressed into that role (robocall or saturday as adjectives).`,
      }),
      properOrBrand: Decision.probability({
        instructions: `"${word}" is a proper noun, a brand, or a trademark (xanax, kleenex, saturday).`,
      }),
      standardSpelling: Decision.probability({
        instructions: `"${word}" is spelled the standard American way, not misspelled (renegociate) or a rare variant.`,
      }),
      ...(partOfSpeech === "adjective"
        ? {
            category: Decision.classify({
              instructions: `Which kind of adjective is "${word}", for ordering it among other adjectives before a noun?`,
              criteria: CATEGORY_DESCRIPTIONS,
            }),
          }
        : {}),
    },
  });
