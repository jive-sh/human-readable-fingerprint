import { expect, test } from "bun:test";
import { fingerprintCapacityBits, humanReadableFingerprint, type WordLists } from "./fingerprint";

const lists: WordLists = {
  adjectives: ["swift", "amber", "hollow", "quiet", "bright", "cheeky"],
  nouns: ["cathedrals", "rivers", "lanterns"],
  verbs: ["resonate", "wander", "gleam", "drift"],
  prepositions: ["near", "beyond"],
};

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

test("the same bytes always give the same words, in adjective adjective noun verb preposition adjective adjective noun order", () => {
  const bytes = new TextEncoder().encode("credential-id");
  const words = humanReadableFingerprint(bytes, lists);
  expect(humanReadableFingerprint(bytes, lists)).toEqual(words);
  const [a1, a2, n1, verb, preposition, a3, a4, n2] = words;
  for (const adjective of [a1, a2, a3, a4]) expect(lists.adjectives).toContain(adjective);
  for (const noun of [n1, n2]) expect(lists.nouns).toContain(noun);
  expect(lists.verbs).toContain(verb);
  expect(lists.prepositions).toContain(preposition);
});

test("all four adjectives differ, and so do the two nouns", () => {
  for (let i = 0; i < 5_000; i++) {
    const [a1, a2, n1, , , a3, a4, n2] = humanReadableFingerprint(random(16), lists);
    expect(new Set([a1, a2, a3, a4]).size).toBe(4);
    expect(n1).not.toBe(n2);
  }
});

test("every byte affects the name, including bytes past the fifth", () => {
  const big: WordLists = {
    adjectives: Array.from({ length: 1000 }, (_, i) => `a${i}`),
    nouns: Array.from({ length: 1000 }, (_, i) => `n${i}`),
    verbs: Array.from({ length: 1000 }, (_, i) => `v${i}`),
    prepositions: Array.from({ length: 16 }, (_, i) => `p${i}`),
  };
  const bytes = random(64);
  const original = humanReadableFingerprint(bytes, big).join("-");
  for (let index = 0; index < bytes.length; index++) {
    const changed = bytes.slice();
    changed[index]! ^= 1;
    expect(humanReadableFingerprint(changed, big).join("-")).not.toBe(original);
  }
});

test("each word is chosen about equally often, including in the later distinct picks", () => {
  const samples = 30_000;
  const verbCounts = new Map<string, number>();
  const lastAdjectiveCounts = new Map<string, number>();
  for (let i = 0; i < samples; i++) {
    const words = humanReadableFingerprint(random(16), lists);
    verbCounts.set(words[3], (verbCounts.get(words[3]) ?? 0) + 1);
    lastAdjectiveCounts.set(words[6], (lastAdjectiveCounts.get(words[6]) ?? 0) + 1);
  }
  const within5Percent = (counts: Map<string, number>, list: ReadonlyArray<string>) => {
    const expected = samples / list.length;
    for (const word of list) expect(Math.abs(counts.get(word)! - expected) / expected).toBeLessThan(0.05);
  };
  within5Percent(verbCounts, lists.verbs);
  within5Percent(lastAdjectiveCounts, lists.adjectives);
});

test("capacity counts each later distinct pick from one fewer", () => {
  expect(fingerprintCapacityBits(lists)).toBeCloseTo(Math.log2(6 * 5 * 4 * 3 * 3 * 2 * 4 * 2), 10);
});
