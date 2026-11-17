import { expect, test as buntest } from "bun:test";
import { Effect, FileSystem, Layer, pipe } from "effect";
import { DecisionModel } from "effect/ai";
import { type EffectGen } from "effective-modules";
import { modules } from "..";
import { toCategorization, type StoredAnswers } from "./categorization";
import { DecisionCacheImpl } from "../decision-cache/impl";
import { CategorizerImpl } from "./impl";

function test(name: string, effectfulFn: () => EffectGen<void, any, never>) {
  buntest(name, async () => {
    await Effect.runPromise(Effect.fn(effectfulFn)());
  });
}

const answers = (overrides: Partial<StoredAnswers> & Pick<StoredAnswers, "word">): StoredAnswers => ({
  kind: { label: "base", probabilities: { base: 1, derived: 0, proper: 0, junk: 0 } },
  noun: 0, verb: 0, adjective: 0, adverb: 0,
  friendly: 1, britishEnglish: 0, physical: 0,
  ...overrides,
});

buntest("a base word takes every part of speech at or above the threshold", () => {
  expect(toCategorization(answers({ word: "brake", noun: 0.9, verb: 0.5, adjective: 0.2 })).categories)
    .toEqual(["noun", "verb"]);
});

buntest("a base word with no likely part of speech takes the most likely one", () => {
  expect(toCategorization(answers({ word: "whilom", adjective: 0.3, adverb: 0.4 })).categories).toEqual(["adverb"]);
});

buntest("a non-base kind is the only category, whatever the parts of speech say", () => {
  const kind = { label: "proper" as const, probabilities: { base: 0.1, derived: 0, proper: 0.9, junk: 0 } };
  expect(toCategorization(answers({ word: "aachen", kind, noun: 0.95 })).categories).toEqual(["proper"]);
});

buntest("flags are thresholded independently of the categories", () => {
  const { friendly, britishEnglish, physical } = toCategorization(
    answers({ word: "colour", noun: 1, friendly: 0.49, britishEnglish: 0.97, physical: 0.5 }),
  );
  expect({ friendly, britishEnglish, physical }).toEqual({ friendly: false, britishEnglish: true, physical: true });
});

/** An in-memory cache file plus a decision model that records which words it was asked about. */
function harness(initialCache: string) {
  const file = { contents: initialCache, exists: initialCache !== "" };
  const asked: string[] = [];
  const askedAt: number[] = [];
  const fileSystem = FileSystem.layerNoop({
    exists: () => Effect.succeed(file.exists),
    readFileString: () => Effect.succeed(file.contents),
    writeFileString: (_path, data) => Effect.sync(() => {
      file.contents += data;
      file.exists = true;
    }),
  });
  const decisionModel = Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({
    decide: ({ state }) => Effect.sync(() => {
      const word = (state as { word: string }).word;
      asked.push(word);
      askedAt.push(Date.now());
      const probability = (p: number) => ({ _tag: "Probability" as const, probability: p });
      return {
        answers: {
          kind: { _tag: "Classify", label: "base", probabilities: { base: 0.9, derived: 0.1, proper: 0, junk: 0 } },
          noun: probability(0.8), verb: probability(0.1), adjective: probability(0), adverb: probability(0),
          friendly: probability(0.9), britishEnglish: probability(0), physical: probability(0.7),
        },
        usage: { inputTokens: 100, outputTokens: 0 },
      };
    }),
  }));
  const layer = pipe(
    CategorizerImpl.Layer,
    Layer.provideMerge(DecisionCacheImpl.Layer),
    Layer.provideMerge(decisionModel),
    Layer.provideMerge(fileSystem),
  );
  return { file, asked, askedAt, layer };
}

test("asks only about uncached words, appends their answers, and returns every word in input order", function* () {
  const cachedLine = JSON.stringify(answers({ word: "cached", kind: { label: "junk", probabilities: { base: 0, derived: 0, proper: 0, junk: 1 } } }));
  const { file, asked, layer } = harness(`${cachedLine}\n`);

  const result = yield* pipe(
    Effect.gen(function* () {
      const categorizer = yield* modules.Categorizer;
      return yield* categorizer.categorize([
        { word: "anvil", wordnetPartsOfSpeech: ["noun"] },
        { word: "cached", wordnetPartsOfSpeech: [] },
      ]);
    }),
    Effect.provide(layer),
  );

  expect(asked).toEqual(["anvil"]);
  expect(result.map(({ word, categories }) => ({ word, categories }))).toEqual([
    { word: "anvil", categories: ["noun"] },
    { word: "cached", categories: ["junk"] },
  ]);
  const appended = file.contents.trim().split("\n").map(line => JSON.parse(line).word);
  expect(appended).toEqual(["cached", "anvil"]);
});

test("a corrupt cache line fails with its line number instead of being skipped", function* () {
  const { layer } = harness(`${JSON.stringify(answers({ word: "ok" }))}\n{"word":"broken"}\n`);
  const error = yield* pipe(
    Effect.gen(function* () {
      const categorizer = yield* modules.Categorizer;
      return yield* categorizer.categorize([{ word: "ok", wordnetPartsOfSpeech: [] }]);
    }),
    Effect.provide(layer),
    Effect.flip,
  );
  expect(error._tag).toBe("DecisionCacheCorrupt");
  expect(error._tag === "DecisionCacheCorrupt" && error.line).toBe(2);
});

buntest("requests start no faster than Jev's rate limit allows", async () => {
  const { askedAt, layer } = harness("");
  const words = Array.from({ length: 40 }, (_, i) => ({ word: `word${i}`, wordnetPartsOfSpeech: [] }));
  await Effect.runPromise(pipe(
    Effect.gen(function* () {
      return yield* (yield* modules.Categorizer).categorize(words);
    }),
    Effect.provide(layer),
  ));
  const busiestSecond = Math.max(...askedAt.map(start => askedAt.filter(t => t >= start && t < start + 1_000).length));
  // 1,200 a minute is 20 a second; the spacing targets about 16.
  expect(busiestSecond).toBeLessThanOrEqual(17);
}, 10_000);
