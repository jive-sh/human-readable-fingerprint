import Anthropic from "@anthropic-ai/sdk";
import { existsSync, readFileSync, writeFileSync } from "fs";

type PosLabel = "noun" | "verb" | "adjective" | "adverb" | "other";
type ClassifiedCache = Record<string, PosLabel[]>;

export type WordBuckets = {
  noun: Set<string>;
  verb: Set<string>;
  adjective: Set<string>;
  adverb: Set<string>;
};

const BATCH_SIZE = 100;
const MODEL = "claude-haiku-4-5-20251001";

export async function classifyNewWords({
  hunspellWords,
  existingBuckets,
  shouldFilter,
  cacheFile,
}: {
  hunspellWords: string[];
  existingBuckets: WordBuckets;
  shouldFilter: (w: string) => boolean;
  cacheFile: string;
}): Promise<WordBuckets> {
  const allKnown = new Set([
    ...existingBuckets.noun,
    ...existingBuckets.verb,
    ...existingBuckets.adjective,
    ...existingBuckets.adverb,
  ]);

  const toClassify = hunspellWords.filter(
    (w) => !allKnown.has(w) && !shouldFilter(w)
  );

  const result: WordBuckets = {
    noun: new Set(),
    verb: new Set(),
    adjective: new Set(),
    adverb: new Set(),
  };

  if (toClassify.length === 0) {
    console.log("  classify: no new words to classify");
    return result;
  }

  const cache: ClassifiedCache = existsSync(cacheFile)
    ? JSON.parse(readFileSync(cacheFile, "utf8"))
    : {};

  const uncached = toClassify.filter((w) => !(w in cache));
  console.log(
    `  classify: ${toClassify.length} new words (${uncached.length} uncached)`
  );

  if (uncached.length > 0) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error(
        `ANTHROPIC_API_KEY is not set. Export it before running build, or pre-populate ${cacheFile}.`
      );
    }

    const client = new Anthropic();
    const batches: string[][] = [];
    for (let i = 0; i < uncached.length; i += BATCH_SIZE) {
      batches.push(uncached.slice(i, i + BATCH_SIZE));
    }

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i]!;
      process.stdout.write(
        `  classify: batch ${i + 1}/${batches.length} (${batch.length} words)...\r`
      );

      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 2048,
        system:
          'Classify English words by part of speech. Respond ONLY with a valid JSON object mapping each input word to an array of applicable labels from: "noun", "verb", "adjective", "adverb", "other". Use "other" for pronouns, prepositions, conjunctions, and interjections. A word can have multiple labels (e.g. "run" → ["noun","verb"]).',
        messages: [{ role: "user", content: JSON.stringify(batch) }],
      });

      const block = response.content[0];
      const text = block?.type === "text" ? block.text : "";
      try {
        const match = text.match(/\{[\s\S]*\}/);
        if (!match) throw new Error("no JSON in response");
        const parsed: Record<string, PosLabel[]> = JSON.parse(match[0]);
        for (const [word, labels] of Object.entries(parsed)) {
          cache[word] = labels;
        }
      } catch (e) {
        console.warn(`\n  classify: batch ${i + 1} parse error:`, e);
      }
    }

    console.log(); // newline after \r progress
    writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
    console.log(`  classify: cache saved → ${cacheFile}`);
  }

  for (const word of toClassify) {
    for (const label of cache[word] ?? []) {
      if (label === "noun") result.noun.add(word);
      else if (label === "verb") result.verb.add(word);
      else if (label === "adjective") result.adjective.add(word);
      else if (label === "adverb") result.adverb.add(word);
    }
  }

  return result;
}
