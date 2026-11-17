import adjectives from "../final/adjective.json";
import nouns from "../final/noun.json";
import verbs from "../final/verb.json";
import {
  humanReadableFingerprint as fingerprintWith,
  fingerprintCapacityBits,
  PREPOSITIONS,
  type Fingerprint,
  type WordLists,
} from "./fingerprint";

export type { Fingerprint, WordLists };

export const wordLists: WordLists = { adjectives, nouns, verbs, prepositions: PREPOSITIONS };

/**
 * Eight words naming the given bytes, e.g.
 * `["swift", "amber", "cathedrals", "resonate", "beyond", "quiet", "hollow", "lanterns"]`.
 */
export const humanReadableFingerprint = (bytes: Uint8Array): Fingerprint => fingerprintWith(bytes, wordLists);

/** Bits of the input's hash the bundled lists carry. */
export const capacityBits = fingerprintCapacityBits(wordLists);
