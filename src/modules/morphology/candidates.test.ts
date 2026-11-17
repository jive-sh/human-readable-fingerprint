import { expect, test } from "bun:test";
import { pluralCandidates, presentParticipleCandidates, regularS, thirdPersonCandidates } from "./candidates";

const known = new Set([
  "cities", "potatoes", "pianos", "leaves", "roofs", "cacti", "cactuses", "geese", "children", "grandchildren",
  "criteria", "women", "running", "making", "dying", "walks", "watches", "picnicking",
]);

test("the regular rule matches Hunspell's SFX S", () => {
  expect(["city", "day", "box", "church", "dog"].map(regularS)).toEqual(["cities", "days", "boxes", "churches", "dogs"]);
});

test("plural candidates include the lexical forms only the dictionary knows", () => {
  expect(pluralCandidates("potato", known)).toContain("potatoes");
  expect(pluralCandidates("piano", known)).toContain("pianos");
  expect(pluralCandidates("leaf", known)).toContain("leaves");
  expect(pluralCandidates("roof", known)).toContain("roofs");
  expect(pluralCandidates("cactus", known)).toEqual(expect.arrayContaining(["cacti", "cactuses"]));
  expect(pluralCandidates("criterion", known)).toContain("criteria");
  expect(pluralCandidates("goose", known)).toContain("geese");
  expect(pluralCandidates("grandchild", known)).toContain("grandchildren");
  expect(pluralCandidates("woman", known)).toContain("women");
});

test("plural candidates always offer the regular form and the unchanged word", () => {
  expect(pluralCandidates("sheep", known)).toEqual(expect.arrayContaining(["sheeps", "sheep"]));
  expect(pluralCandidates("zorbl", known)).toEqual(["zorbls", "zorbl"]);
});

test("verb candidates cover doubling, dropped e, ie to y, and irregular third persons", () => {
  expect(presentParticipleCandidates("run", known)).toContain("running");
  expect(presentParticipleCandidates("make", known)).toContain("making");
  expect(presentParticipleCandidates("die", known)).toContain("dying");
  expect(presentParticipleCandidates("picnic", known)).toContain("picnicking");
  expect(thirdPersonCandidates("watch", known)).toContain("watches");
  expect(thirdPersonCandidates("have", known)).toContain("has");
});

test("a verb missing from the dictionary still gets every generated participle", () => {
  expect(presentParticipleCandidates("zab", new Set())).toEqual(["zabing", "zabbing"]);
});
