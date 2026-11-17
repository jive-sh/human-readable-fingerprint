import { sha256 } from "@noble/hashes/sha2.js";

export interface WordLists {
  readonly adjectives: ReadonlyArray<string>;
  /** Plural nouns, so the words read as a sentence: "swift amber cathedrals resonate beyond quiet hollow lanterns". */
  readonly nouns: ReadonlyArray<string>;
  /** Base-form verbs, agreeing with the plural noun. */
  readonly verbs: ReadonlyArray<string>;
  /** Prepositions that read naturally after any verb and before a plural noun. */
  readonly prepositions: ReadonlyArray<string>;
}

export type Fingerprint = readonly [
  adjective: string, adjective: string, noun: string, verb: string,
  preposition: string, adjective: string, adjective: string, noun: string,
];

/** Hand-picked: spatial prepositions read naturally after any verb, intransitive or not. */
export const PREPOSITIONS = [
  "near", "beyond", "among", "under", "behind", "across", "past", "beside",
  "around", "above", "below", "through", "along", "toward", "inside", "against",
] as const;

const ADJECTIVES_PER_NAME = 4;
const NOUNS_PER_NAME = 2;

/**
 * One digit per word. All four adjectives are different words, and so are the two nouns, so each
 * later pick is from one fewer.
 */
const radices = (lists: WordLists) => [
  ...Array.from({ length: ADJECTIVES_PER_NAME }, (_, i) => lists.adjectives.length - i),
  ...Array.from({ length: NOUNS_PER_NAME }, (_, i) => lists.nouns.length - i),
  lists.verbs.length,
  lists.prepositions.length,
];

/** How many bits of the input's hash the eight words carry. */
export function fingerprintCapacityBits(lists: WordLists): number {
  return radices(lists).reduce((bits, radix) => bits + Math.log2(radix), 0);
}

/** Maps digits to distinct words: each digit indexes the words not already chosen, in list order. */
function pickDistinct(list: ReadonlyArray<string>, digits: ReadonlyArray<number>): string[] {
  const chosen: number[] = [];
  for (const digit of digits) {
    let index = digit;
    for (const taken of [...chosen].sort((a, b) => a - b)) if (taken <= index) index++;
    chosen.push(index);
  }
  return chosen.map(index => list[index]!);
}

/**
 * Names any byte string with eight words: adjective adjective noun verb preposition adjective adjective
 * noun. The bytes are hashed with SHA-256 so every byte affects every word, then the hash is written in
 * mixed radix with one digit per word. Reducing a 256-bit hash over a name space of about 93 bits leaves
 * every name equally likely to within one part in 2^160, so no word is favoured. Precondition: at least
 * four adjectives, two nouns, one verb and one preposition, which the bundled lists in `index.ts` meet.
 */
export function humanReadableFingerprint(bytes: Uint8Array, lists: WordLists): Fingerprint {
  let remaining = BigInt(`0x${Array.from(sha256(bytes), byte => byte.toString(16).padStart(2, "0")).join("")}`);
  const digits = radices(lists).map(radix => {
    const digit = Number(remaining % BigInt(radix));
    remaining /= BigInt(radix);
    return digit;
  });
  const [a1, a2, a3, a4] = pickDistinct(lists.adjectives, digits.slice(0, ADJECTIVES_PER_NAME)) as [string, string, string, string];
  const [n1, n2] = pickDistinct(lists.nouns, digits.slice(ADJECTIVES_PER_NAME, ADJECTIVES_PER_NAME + NOUNS_PER_NAME)) as [string, string];
  const verb = lists.verbs[digits[ADJECTIVES_PER_NAME + NOUNS_PER_NAME]!]!;
  const preposition = lists.prepositions[digits[ADJECTIVES_PER_NAME + NOUNS_PER_NAME + 1]!]!;
  return [a1, a2, n1, verb, preposition, a3, a4, n2];
}
