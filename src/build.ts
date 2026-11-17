import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { mkdirSync, rmSync, readdirSync, statSync, writeFileSync, existsSync, readFileSync } from "fs";
import {
  buildRomanNumeralSet,
  loadBadWords,
  isTooShort,
  containsHyphenOrUnderscore,
  containsOtherNonAlphaCharacter,
  isRomanNumeral,
  isBadWord,
  shouldFilter as _shouldFilter,
  type WordPredicate,
} from "./filters.ts";
import { analyzeHunspell, expandHunspell, type InflectionFlag } from "./expand.ts";
import type { NounForm, VerbForm, AdjectiveForm, AdverbForm } from "./morphology.ts";
import { fingerprintCapacityBits, PREPOSITIONS } from "./fingerprint.ts";
import { Config, Effect, Layer, Option, Redacted, pipe } from "effect";
import { FetchHttpClient } from "effect/http";
import { BunFileSystem } from "@effect/platform-bun";
import { TypeSafeClient, TypeSafeDecisionModel } from "@effect/ai-typesafe";
import { effunct } from "effective-modules";
import { modules } from "./modules/index.ts";
import { CategorizerImpl } from "./modules/categorizer/impl.ts";
import { DecisionCacheImpl } from "./modules/decision-cache/impl.ts";
import { MorphologyImpl } from "./modules/morphology/impl.ts";
import { WordReviewImpl } from "./modules/review/impl.ts";
import type { CategorizationInput } from "./modules/categorizer/interface.ts";
import type { PartOfSpeech } from "./modules/categorizer/decisions.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "..", "data");
const outDir = join(__dirname, "..", "output");
const finalDir = join(__dirname, "..", "final");
const cachedDir = join(__dirname, "..", "cached");

if (!existsSync(dataDir)) {
  console.error("data/ not found — run `bun run download` first.");
  process.exit(1);
}

mkdirSync(cachedDir, { recursive: true });

// ── Filters ───────────────────────────────────────────────────────────────────

const romanNumerals = buildRomanNumeralSet();
const badWords = loadBadWords(await Bun.file(join(dataDir, "badwords-en.txt")).text());

const predicates: WordPredicate[] = [
  isTooShort,
  containsHyphenOrUnderscore,
  containsOtherNonAlphaCharacter,
  isRomanNumeral(romanNumerals),
  isBadWord(badWords),
];
const shouldFilter = (w: string) => _shouldFilter(w, predicates);

// ── Types ─────────────────────────────────────────────────────────────────────

type Pos = "noun" | "verb" | "adjective" | "adverb";
const POS_SET = new Set<string>(["noun", "verb", "adjective", "adverb"]);

// ── TSV Helpers ───────────────────────────────────────────────────────────────

function parseTsv(text: string): Record<string, string>[] {
  const lines = text.split("\n").filter(l => l.trim());
  if (lines.length === 0) return [];
  const headers = lines[0]!.split("\t");
  return lines.slice(1).map(line => {
    const values = line.split("\t");
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
  });
}

function writeTsv(path: string, headers: string[], rows: string[][]): void {
  const lines = [headers.join("\t"), ...rows.map(r => r.join("\t"))];
  writeFileSync(path, lines.join("\n") + "\n");
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function findHunspellFiles(): { dic: string; aff: string } | null {
  const dir = join(dataDir, "hunspell");
  if (!existsSync(dir)) return null;
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (entry.endsWith(".dic")) {
      const aff = p.replace(/\.dic$/, ".aff");
      if (existsSync(aff)) return { dic: p, aff };
    }
    if (statSync(p).isDirectory()) {
      for (const sub of readdirSync(p)) {
        if (sub.endsWith(".dic")) {
          const dic = join(p, sub);
          const aff = dic.replace(/\.dic$/, ".aff");
          if (existsSync(aff)) return { dic, aff };
        }
      }
    }
  }
  return null;
}

async function loadWordNetIndex(file: string): Promise<string[]> {
  const text = await Bun.file(join(dataDir, "WordNet-3.0", "dict", file)).text();
  return text.split("\n")
    .filter(line => !line.startsWith(" ") && line.trim() !== "")
    .map(line => line.split(" ")[0]!)
    .filter(Boolean);
}

// ── Stage 1: Generate cached/pre-categorization.tsv ──────────────────────────
// Immutable once written — delete to regenerate.

const preCatFile = join(cachedDir, "pre-categorization.tsv");

if (!existsSync(preCatFile)) {
  console.log("Building pre-categorization.tsv...");

  const hunspellFiles = findHunspellFiles();
  if (!hunspellFiles) {
    console.error("Hunspell .dic/.aff not found in data/hunspell/ — run `bun run download` first.");
    process.exit(1);
  }
  if (!existsSync(join(dataDir, "WordNet-3.0", "dict"))) {
    console.error("WordNet-3.0 not found in data/ — run `bun run download` first.");
    process.exit(1);
  }

  // word → { wordnet: Pos[] | null, hunspell: true | null }
  const preCat: Record<string, { wordnet: Pos[] | null; hunspell: boolean }> = {};

  const addWordnet = (word: string, pos: Pos) => {
    if (shouldFilter(word)) return;
    if (!preCat[word]) preCat[word] = { wordnet: null, hunspell: false };
    if (!preCat[word]!.wordnet) preCat[word]!.wordnet = [];
    preCat[word]!.wordnet!.push(pos);
  };

  for (const w of await loadWordNetIndex("index.noun")) addWordnet(w, "noun");
  for (const w of await loadWordNetIndex("index.verb")) addWordnet(w, "verb");
  for (const w of await loadWordNetIndex("index.adj"))  addWordnet(w, "adjective");
  for (const w of await loadWordNetIndex("index.adv"))  addWordnet(w, "adverb");

  for (const w of expandHunspell(hunspellFiles.dic, hunspellFiles.aff, shouldFilter)) {
    if (!preCat[w]) preCat[w] = { wordnet: null, hunspell: false };
    preCat[w]!.hunspell = true;
  }

  const sortedWords = Object.keys(preCat).sort();
  const rows = sortedWords.map(w => {
    const s = preCat[w]!;
    return [w, s.wordnet ? JSON.stringify(s.wordnet) : "", s.hunspell ? "[]" : ""];
  });
  writeTsv(preCatFile, ["word", "wordnet", "hunspell"], rows);
  console.log(`  ${sortedWords.length.toLocaleString()} words → cached/pre-categorization.tsv`);
} else {
  const count = readFileSync(preCatFile, "utf8").split("\n").filter(l => l.trim()).length - 1;
  console.log(`pre-categorization: ${count.toLocaleString()} words (cached — delete to regenerate)`);
}

const preCatRows = parseTsv(readFileSync(preCatFile, "utf8"));

// Facts the dictionary itself records — capitalization, presence, which entry a form is inflected from —
// are checked against it directly rather than asked of the decision model.
const hunspellFiles = findHunspellFiles();
if (!hunspellFiles) {
  console.error("Hunspell .dic/.aff not found in data/hunspell/ — run `bun run download` first.");
  process.exit(1);
}
const hunspell = analyzeHunspell(hunspellFiles.dic, hunspellFiles.aff, shouldFilter);

// ── Stage 2: Categorize every word with the decision model ───────────────────
// Answers are cached in cached/categorization.jsonl; only uncached words are sent.

const JEV_MODEL = "jev-1.13.0";
const jevKeyFile = join(__dirname, "..", "jev.key");

const decisionCacheLayer = pipe(
  DecisionCacheImpl.Layer,
  Layer.provideMerge(TypeSafeDecisionModel.layer({ model: JEV_MODEL })),
  // Key from jev.key (gitignored) or TYPESAFE_API_KEY. Optional, so a fully cached build needs none;
  // a missing key fails on the first request.
  Layer.provideMerge(TypeSafeClient.layerConfig({
    apiKey: existsSync(jevKeyFile)
      ? Config.succeed(Redacted.make(readFileSync(jevKeyFile, "utf8").trim()))
      : Config.Redacted("TYPESAFE_API_KEY").pipe(Config.withDefault(undefined)),
  })),
  Layer.provideMerge(FetchHttpClient.layer),
  Layer.provideMerge(BunFileSystem.layer),
);

const categorizationInputs: CategorizationInput[] = preCatRows.map(r => ({
  word: r["word"]!,
  wordnetPartsOfSpeech: r["wordnet"] ? (JSON.parse(r["wordnet"]) as PartOfSpeech[]) : [],
}));

const categorizations = await Effect.runPromise(pipe(
  effunct(function* () {
    const categorizer = yield* modules.Categorizer;
    return yield* categorizer.categorize(categorizationInputs);
  })(),
  Effect.provide(pipe(CategorizerImpl.Layer, Layer.provideMerge(decisionCacheLayer))),
));
const categorizationByWord = new Map(categorizations.map(c => [c.word, c]));

writeTsv(
  join(cachedDir, "categorized.tsv"),
  ["word", "categories", "friendly", "britishEnglish", "physical"],
  categorizations.map(c => [c.word, c.categories.join(","), String(c.friendly), String(c.britishEnglish), String(c.physical)]),
);
console.log(`  ${categorizations.length.toLocaleString()} words → cached/categorized.tsv`);

const byPos: Record<Pos, Set<string>> = {
  noun: new Set(), verb: new Set(), adjective: new Set(), adverb: new Set(),
};

for (const { word, categories } of categorizations) {
  for (const cat of categories) {
    if (POS_SET.has(cat)) {
      byPos[cat as Pos].add(word);
    }
  }
}

const wordsByPos: Record<Pos, string[]> = {
  noun:      [...byPos.noun].sort(),
  verb:      [...byPos.verb].sort(),
  adjective: [...byPos.adjective].sort(),
  adverb:    [...byPos.adverb].sort(),
};

writeFileSync(join(cachedDir, "words-by-pos.json"), JSON.stringify(wordsByPos, null, 2));
console.log(
  `  words-by-pos: noun=${wordsByPos.noun.length.toLocaleString()}, ` +
  `verb=${wordsByPos.verb.length.toLocaleString()}, ` +
  `adjective=${wordsByPos.adjective.length.toLocaleString()}, ` +
  `adverb=${wordsByPos.adverb.length.toLocaleString()}`
);

// ── Stage 3: Morphology for words that can reach a fingerprint list ──────────
// Answers are cached in cached/morphology.jsonl. Unfriendly words and British spellings are not asked
// about; their reasons go to final/filtered.json with the rest. Nouns need not be physical: familiarity
// decides instead.

type Reasons = Record<string, string[]>;
const filtered: Record<Pos, Reasons> = { noun: {}, verb: {}, adjective: {}, adverb: {} };
const reject = (pos: Pos, word: string, reason: string) => {
  (filtered[pos][word] ??= []).push(reason);
};

const eligible = (pos: Pos) =>
  wordsByPos[pos].filter(word => {
    const { friendly, britishEnglish } = categorizationByWord.get(word)!;
    if (!friendly) reject(pos, word, "not friendly");
    if (britishEnglish) reject(pos, word, "British spelling");
    return filtered[pos][word] === undefined;
  });

const morphologyInput = {
  noun: eligible("noun"),
  verb: eligible("verb"),
  adjective: eligible("adjective"),
  adverb: eligible("adverb"),
  knownWords: new Set(preCatRows.map(r => r["word"]!)),
};

const morphologies = await Effect.runPromise(pipe(
  effunct(function* () {
    const morphology = yield* modules.Morphology;
    return yield* morphology.describe(morphologyInput);
  })(),
  Effect.provide(pipe(MorphologyImpl.Layer, Layer.provideMerge(decisionCacheLayer))),
));

// ── Stage 4: Generate output/ and final/ ─────────────────────────────────────

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
rmSync(finalDir, { recursive: true, force: true });
mkdirSync(finalDir, { recursive: true });

console.log("\nWriting output...");

const MAX_SYLLABLES = 5;
// Familiarity is rated 0 (unknown to most adults) to 4 (a very common everyday word); 2.0 is "known to
// most adults but uncommon in everyday speech". 2.5 cut good words like cathedral; 1.5 let in rectal.
const MIN_FAMILIARITY = 2.0;
const unfit = (pos: Pos, m: { word: string; syllables: number; familiarity: number }) => {
  if (m.syllables > MAX_SYLLABLES) reject(pos, m.word, `more than ${MAX_SYLLABLES} syllables`);
  if (m.familiarity < MIN_FAMILIARITY) reject(pos, m.word, `familiarity ${m.familiarity.toFixed(2)} below ${MIN_FAMILIARITY}`);
  return m.syllables > MAX_SYLLABLES || m.familiarity < MIN_FAMILIARITY;
};
const flagsOf = (word: string) => {
  const { friendly, britishEnglish, physical } = categorizationByWord.get(word)!;
  return { friendly, britishEnglish, physical };
};
// Adjectives keep participles (stunning, worried); only comparatives and superlatives count against them.
const INFLECTIONS_BY_POS: Record<Pos, ReadonlySet<InflectionFlag>> = {
  noun: new Set(["S"]),
  verb: new Set(["D", "G", "S"]),
  adjective: new Set(["R", "T"]),
  adverb: new Set(),
};
const dictionaryProblems = (pos: Pos, word: string): string[] => {
  if (!hunspell.fromLowercase.has(word)) {
    return [hunspell.fromCapitalized.has(word) ? "proper noun (capitalized in Hunspell)" : "not in Hunspell (WordNet only: rare or variant spelling)"];
  }
  const flags = hunspell.inflectedBy.get(word);
  const inflected = !hunspell.lowercaseEntries.has(word) && flags !== undefined && [...flags].some(f => INFLECTIONS_BY_POS[pos].has(f));
  return inflected ? ["inflected form of another Hunspell entry"] : [];
};
const passesDictionary = (pos: Pos, word: string) => {
  const problems = dictionaryProblems(pos, word);
  for (const problem of problems) reject(pos, word, problem);
  return problems.length === 0;
};

/** A word that passed every filter so far, with the form that goes in the list (the plural, for nouns). */
type Candidate = { readonly word: string; readonly listed: string };
const candidates: Record<Pos, Candidate[]> = { noun: [], verb: [], adjective: [], adverb: [] };
const writeOutput = (pos: Pos, forms: unknown[]) => writeFileSync(join(outDir, `${pos}.json`), JSON.stringify(forms, null, 2));

writeOutput("noun", morphologies.noun.map((m): NounForm => ({
  singular: m.word, plural: Option.getOrUndefined(m.plural), syllables: m.syllables, familiarity: m.familiarity, ...flagsOf(m.word),
})));
for (const m of morphologies.noun) {
  if (Option.isNone(m.plural)) reject("noun", m.word, "no ordinary plural");
  if (!unfit("noun", m) && Option.isSome(m.plural) && passesDictionary("noun", m.word)) candidates.noun.push({ word: m.word, listed: m.plural.value });
}

writeOutput("verb", morphologies.verb.map((m): VerbForm => ({
  base: m.word,
  thirdPersonSingular: Option.getOrUndefined(m.thirdPersonSingular),
  presentParticiple: Option.getOrUndefined(m.presentParticiple),
  syllables: m.syllables,
  familiarity: m.familiarity,
  friendly: flagsOf(m.word).friendly,
  britishEnglish: flagsOf(m.word).britishEnglish,
})));
for (const m of morphologies.verb) if (!unfit("verb", m) && passesDictionary("verb", m.word)) candidates.verb.push({ word: m.word, listed: m.word });

writeOutput("adjective", morphologies.adjective.map((m): AdjectiveForm => ({
  base: m.word, syllables: m.syllables, familiarity: m.familiarity, friendly: flagsOf(m.word).friendly, britishEnglish: flagsOf(m.word).britishEnglish,
})));
for (const m of morphologies.adjective) if (!unfit("adjective", m) && passesDictionary("adjective", m.word)) candidates.adjective.push({ word: m.word, listed: m.word });

writeOutput("adverb", morphologies.adverb.map((m): AdverbForm => ({
  word: m.word, positions: [...m.positions], syllables: m.syllables, familiarity: m.familiarity,
  friendly: flagsOf(m.word).friendly, britishEnglish: flagsOf(m.word).britishEnglish,
})));
for (const m of morphologies.adverb) {
  const medial = m.positions.includes("medial");
  if (!medial) reject("adverb", m.word, "does not fit between subject and verb");
  if (!unfit("adverb", m) && medial && passesDictionary("adverb", m.word)) candidates.adverb.push({ word: m.word, listed: m.word });
}

// ── Stage 5: Review the remaining words, then write final/ ───────────────────
// Answers are cached in cached/review.jsonl.

const words = (pos: Pos) => candidates[pos].map(c => c.word);
const reviews = await Effect.runPromise(pipe(
  effunct(function* () {
    const review = yield* modules.WordReview;
    return yield* review.review({ noun: words("noun"), verb: words("verb"), adjective: words("adjective"), adverb: words("adverb") });
  })(),
  Effect.provide(pipe(WordReviewImpl.Layer, Layer.provideMerge(decisionCacheLayer))),
));

const adjectiveCategories: Record<string, string> = {};
for (const pos of ["noun", "verb", "adjective", "adverb"] as const) {
  const final = candidates[pos].flatMap((candidate, index) => {
    const { problems, category } = reviews[pos][index]!;
    for (const problem of problems) reject(pos, candidate.word, problem);
    if (problems.length > 0) return [];
    if (Option.isSome(category)) adjectiveCategories[candidate.listed] = category.value;
    return [candidate.listed];
  });
  writeFileSync(join(finalDir, `${pos}.json`), JSON.stringify(final, null, 2));
  console.log(`  ${pos.padEnd(12)} ${wordsByPos[pos].length.toLocaleString()} → ${candidates[pos].length.toLocaleString()} reviewed → ${final.length.toLocaleString()} final`);
}
writeFileSync(join(finalDir, "adjective-categories.json"), JSON.stringify(adjectiveCategories, null, 2));

writeFileSync(join(finalDir, "filtered.json"), JSON.stringify(filtered, null, 2));
const filteredCount = Object.values(filtered).reduce((sum, reasons) => sum + Object.keys(reasons).length, 0);
console.log(`  ${"filtered".padEnd(12)} ${filteredCount.toLocaleString()} → final/filtered.json, with reasons`);

const finalLists = Object.fromEntries((["noun", "verb", "adjective", "adverb"] as const).map(pos =>
  [pos, JSON.parse(readFileSync(join(finalDir, `${pos}.json`), "utf8")) as string[]],
)) as Record<Pos, string[]>;
console.log(`  fingerprint capacity: ${fingerprintCapacityBits({
  adjectives: finalLists.adjective, nouns: finalLists.noun, verbs: finalLists.verb, prepositions: PREPOSITIONS,
}).toFixed(1)} bits`);

console.log("\nDone.");
