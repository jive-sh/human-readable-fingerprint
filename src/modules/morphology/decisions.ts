import { Schema } from "effect";
import { Decision } from "effect/ai";

const Input = Schema.Struct({ word: Schema.String });

/** Rating levels for syllable count; a level's index plus one is the count, and the last means six or more. */
export const SYLLABLE_LEVELS = [
  "one syllable", "two syllables", "three syllables", "four syllables", "five syllables", "six or more syllables",
] as const;

const syllables = Decision.rate({
  instructions: "How many syllables does the word have when spoken aloud?",
  criteria: SYLLABLE_LEVELS,
});

/** Rating levels for familiarity, least to most familiar. */
export const FAMILIARITY_LEVELS = [
  "unknown to most adults",
  "recognized by some adults but rarely used",
  "known to most adults but uncommon in everyday speech",
  "common: most adults hear or use it regularly",
  "a very common everyday word",
] as const;

const familiarity = (word: string, partOfSpeech: string) =>
  Decision.rate({
    instructions: `How familiar is "${word}", used as ${partOfSpeech === "adjective" || partOfSpeech === "adverb" ? "an" : "a"} ${partOfSpeech}, to an average adult native speaker of American English?`,
    criteria: FAMILIARITY_LEVELS,
  });

/** Label offered beside every list of candidate forms, for when the spelling changes produced none of the right ones. */
export const NONE_OF_THESE = "none-of-these";
/** Extra plural label for nouns with no ordinary plural. */
export const UNCOUNTABLE = "uncountable";

const describeForms = (forms: ReadonlyArray<string>) =>
  Object.fromEntries(forms.map(form => [form, `"${form}"`]));

export const nounDecisions = (word: string, plurals: ReadonlyArray<string>) =>
  Decision.make({
    input: Input,
    decisions: {
      plural: Decision.classify({
        instructions: `What is the ordinary plural of the noun "${word}", as in "two ___"?`,
        criteria: {
          ...describeForms(plurals),
          [UNCOUNTABLE]: "It has no ordinary plural: a mass or abstract noun, like rice, furniture or happiness.",
          [NONE_OF_THESE]: "The plural is a form not listed here.",
        },
      }),
      syllables,
      familiarity: familiarity(word, "noun"),
    },
  });

export const verbDecisions = (word: string, thirdPerson: ReadonlyArray<string>, participles: ReadonlyArray<string>) =>
  Decision.make({
    input: Input,
    decisions: {
      thirdPersonSingular: Decision.classify({
        instructions: `Which form of the verb "${word}" completes "she ___ every day"?`,
        criteria: { ...describeForms(thirdPerson), [NONE_OF_THESE]: "The right form is not listed here." },
      }),
      presentParticiple: Decision.classify({
        instructions: `Which form of the verb "${word}" completes "they are ___ now"?`,
        criteria: { ...describeForms(participles), [NONE_OF_THESE]: "The right form is not listed here." },
      }),
      syllables,
      familiarity: familiarity(word, "verb"),
    },
  });

export const adjectiveDecisions = (word: string) =>
  Decision.make({ input: Input, decisions: { syllables, familiarity: familiarity(word, "adjective") } });

export const adverbDecisions = (word: string) => Decision.make({
  input: Input,
  decisions: {
    initial: Decision.probability({
      instructions: "The adverb reads naturally at the start of a sentence, before the subject: \"___, the river rises.\"",
    }),
    medial: Decision.probability({
      instructions:
        "Placed with no commas directly between a plural subject and its verb, the adverb reads as natural " +
        "English describing how or how often the action happens: \"the old bells ___ ring.\"",
    }),
    post: Decision.probability({
      instructions: "The adverb reads naturally after the verb at the end of a sentence: \"the river rises ___.\"",
    }),
    syllables,
    familiarity: familiarity(word, "adverb"),
  },
});
