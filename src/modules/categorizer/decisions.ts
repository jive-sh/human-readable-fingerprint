import { Schema } from "effect";
import { Decision } from "effect/ai";

export const PartOfSpeech = Schema.Literals(["noun", "verb", "adjective", "adverb"]);
export type PartOfSpeech = Schema.Schema.Type<typeof PartOfSpeech>;
export const PARTS_OF_SPEECH = PartOfSpeech.literals;

const usableAs = (partOfSpeech: PartOfSpeech) =>
  Decision.probability({
    instructions: `The word can be used as ${partOfSpeech === "adjective" || partOfSpeech === "adverb" ? "an" : "a"} ${partOfSpeech} in ordinary English.`,
  });

/**
 * Everything asked about one word, answered by the decision model in a single call. Jev answers a
 * choice with exactly one label, so the parts of speech a word can take are four independent
 * probabilities rather than one multi-label choice.
 */
export const WordDecisions = Decision.make({
  input: Schema.Struct({
    word: Schema.String,
    wordnetPartsOfSpeech: Schema.Array(PartOfSpeech),
  }),
  decisions: {
    kind: Decision.classify({
      instructions:
        "What kind of dictionary entry is this word? wordnetPartsOfSpeech lists what WordNet records for it, and may be empty or incomplete.",
      criteria: {
        base:
          "A real English word in its base form: a singular noun, an infinitive verb, a plain adjective, or an adverb. Words made with suffixes that change the part of speech (-ness, -ful, -less, -ly, -tion, -ish) count as base words.",
        derived:
          "An inflected form of another word: a plural (dogs), a verb conjugation (running, ran, runs), or a comparative or superlative (swifter, swiftest).",
        proper: "A proper noun: a person's name, a place, a brand, a language, or a nationality.",
        junk: "Not a real standalone English word, an abbreviation, or too obscure for an ordinary reader to recognize.",
      },
    }),
    noun: usableAs("noun"),
    verb: usableAs("verb"),
    adjective: usableAs("adjective"),
    adverb: usableAs("adverb"),
    friendly: Decision.probability({
      instructions:
        "The word is pleasant to show a stranger inside a randomly generated name: not crude, sexual, violent, morbid, insulting, or otherwise uncomfortable.",
    }),
    britishEnglish: Decision.probability({
      instructions:
        "The word is a British spelling of a word that American English spells differently (colour, realise, theatre).",
    }),
    physical: Decision.probability({
      instructions:
        "Used as a noun, the word names a concrete physical thing a person could see or touch, not an abstract idea.",
    }),
  },
});
