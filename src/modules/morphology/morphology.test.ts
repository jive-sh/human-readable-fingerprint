import { expect, test } from "bun:test";
import { Effect, FileSystem, Layer, Option, pipe } from "effect";
import { DecisionModel } from "effect/ai";
import { modules } from "..";
import { DecisionCacheImpl } from "../decision-cache/impl";
import { UNCOUNTABLE } from "./decisions";
import { MorphologyImpl } from "./impl";

/**
 * Answers every choice with its first label (the dictionary forms come first), except that "rice" is
 * uncountable, gives every rating its second level (two syllables, familiarity 1), and puts adverbs only
 * in the middle of a sentence.
 */
const decisionModel = Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({
  decide: ({ state, decisions }) => Effect.sync(() => {
    const word = (state as { word: string }).word;
    const answers = Object.fromEntries(Object.entries(decisions).map(([key, decision]) => {
      switch (decision._tag) {
        case "Classify": {
          const labels = Object.keys(decision.criteria);
          const label = word === "rice" && labels.includes(UNCOUNTABLE) ? UNCOUNTABLE : labels[0]!;
          return [key, { _tag: "Classify", label, probabilities: Object.fromEntries(labels.map(l => [l, l === label ? 1 : 0])) }];
        }
        case "Rate":
          return [key, { _tag: "Rate", rating: 1, probabilities: Object.fromEntries(decision.criteria.map((l, i) => [l, i === 1 ? 1 : 0])) }];
        case "Probability":
          return [key, { _tag: "Probability", probability: key === "medial" ? 0.9 : 0.1 }];
      }
    }));
    return { answers, usage: { inputTokens: 10, outputTokens: 0 } };
  }),
}));

test("morphology picks inflections from the candidates and derives counts and positions", async () => {
  let cache = "";
  const fileSystem = FileSystem.layerNoop({
    exists: () => Effect.succeed(cache !== ""),
    readFileString: () => Effect.succeed(cache),
    writeFileString: (_path, data) => Effect.sync(() => { cache += data; }),
  });
  const layer = pipe(
    MorphologyImpl.Layer,
    Layer.provideMerge(DecisionCacheImpl.Layer),
    Layer.provideMerge(decisionModel),
    Layer.provideMerge(fileSystem),
  );
  const result = await Effect.runPromise(pipe(
    Effect.gen(function* () {
      return yield* (yield* modules.Morphology).describe({
        noun: ["goose", "rice"],
        verb: ["run"],
        adjective: ["amber"],
        adverb: ["boldly"],
        knownWords: new Set(["geese", "running", "runs"]),
      });
    }),
    Effect.provide(layer),
  ));

  expect(result.noun.map(n => [n.word, Option.getOrNull(n.plural), n.syllables])).toEqual([
    ["goose", "geese", 2],
    ["rice", null, 2],
  ]);
  expect(result.verb.map(v => [Option.getOrNull(v.thirdPersonSingular), Option.getOrNull(v.presentParticiple)])).toEqual([["runs", "running"]]);
  expect(result.adjective).toEqual([{ word: "amber", syllables: 2, familiarity: 1 }]);
  expect(result.adverb).toEqual([{ word: "boldly", positions: ["medial"], syllables: 2, familiarity: 1 }]);
  expect(cache.trim().split("\n")).toHaveLength(5);
});
