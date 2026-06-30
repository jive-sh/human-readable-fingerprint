import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { mkdirSync, rmSync, readdirSync, statSync, writeFileSync, existsSync } from "fs";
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
import { dedupeSpellingVariants } from "./dedupe.ts";
import { classifyNewWords, type WordBuckets } from "./classify.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "..", "data");
const outDir = join(__dirname, "..", "output");
const cachedDir = join(__dirname, "..", "cached");

if (!existsSync(dataDir)) {
  console.error("data/ not found — run `bun run download` first.");
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(cachedDir, { recursive: true });

// ── Filters ───────────────────────────────────────────────────────────────────

const romanNumerals = buildRomanNumeralSet();
const badWords = loadBadWords(
  await Bun.file(join(dataDir, "badwords-en.txt")).text()
);
const predicates: WordPredicate[] = [
  isTooShort,
  containsHyphenOrUnderscore,
  containsOtherNonAlphaCharacter,
  isRomanNumeral(romanNumerals),
  isBadWord(badWords),
];
const shouldFilter = (w: string) => _shouldFilter(w, predicates);

// ── Word buckets ──────────────────────────────────────────────────────────────

const words: WordBuckets = {
  noun:      new Set<string>(),
  verb:      new Set<string>(),
  adjective: new Set<string>(),
  adverb:    new Set<string>(),
};

// ── Source: WordNet 3.0 ───────────────────────────────────────────────────────

const wordnetDict = join(dataDir, "WordNet-3.0", "dict");

async function loadWordNetIndex(file: string): Promise<string[]> {
  const result: string[] = [];
  for (const line of (await Bun.file(join(wordnetDict, file)).text()).split("\n")) {
    if (line.startsWith(" ") || line.trim() === "") continue;
    const word = line.split(" ")[0];
    if (word) result.push(word);
  }
  return result;
}

console.log("Loading WordNet 3.0...");
for (const w of await loadWordNetIndex("index.noun")) words.noun.add(w);
for (const w of await loadWordNetIndex("index.verb")) words.verb.add(w);
for (const w of await loadWordNetIndex("index.adj"))  words.adjective.add(w);
for (const w of await loadWordNetIndex("index.adv"))  words.adverb.add(w);

// ── Source: Hunspell en_US-large (classified via Claude API) ─────────────────

function findHunspellDic(): string | null {
  const hunspellDir = join(dataDir, "hunspell");
  if (!existsSync(hunspellDir)) return null;
  for (const entry of readdirSync(hunspellDir)) {
    const p = join(hunspellDir, entry);
    if (entry.endsWith(".dic")) return p;
    if (statSync(p).isDirectory()) {
      for (const sub of readdirSync(p)) {
        if (sub.endsWith(".dic")) return join(p, sub);
      }
    }
  }
  return null;
}

const hunspellDic = findHunspellDic();
if (!hunspellDic) {
  console.error("Hunspell .dic file not found in data/hunspell/ — run `bun run download` first.");
  process.exit(1);
}

console.log("Loading Hunspell en_US-large...");
const hunspellWords = (await Bun.file(hunspellDic).text())
  .split("\n")
  .slice(1) // first line is word count
  .map((line) => (line.split("/")[0] ?? "").trim().toLowerCase())
  .filter(Boolean);

const classified = await classifyNewWords({
  hunspellWords,
  existingBuckets: words,
  shouldFilter,
  cacheFile: join(cachedDir, "hunspell-classified.json"),
});

for (const w of classified.noun)      words.noun.add(w);
for (const w of classified.verb)      words.verb.add(w);
for (const w of classified.adjective) words.adjective.add(w);
for (const w of classified.adverb)    words.adverb.add(w);

// ── Add further sources here ──────────────────────────────────────────────────

// ── Dedupe spelling variants ──────────────────────────────────────────────────

console.log("Deduplicating spelling variants...");
for (const key of ["noun", "verb", "adjective", "adverb"] as const) {
  const before = words[key].size;
  words[key] = dedupeSpellingVariants(words[key]);
  const removed = before - words[key].size;
  if (removed > 0) console.log(`  ${key}: removed ${removed} British spelling variant(s)`);
}

// ── Output ────────────────────────────────────────────────────────────────────

const posFiles = [
  { label: "noun",      key: "noun"      as const, outFile: "noun.json"      },
  { label: "verb",      key: "verb"      as const, outFile: "verb.json"      },
  { label: "adjective", key: "adjective" as const, outFile: "adjective.json" },
  { label: "adverb",    key: "adverb"    as const, outFile: "adverb.json"    },
];

console.log("\nPart of speech counts:");
const filteredWords = new Set<string>();
for (const { label, key, outFile } of posFiles) {
  const all = [...words[key]];
  const kept = all.filter((w) => !shouldFilter(w));
  for (const w of all) {
    if (shouldFilter(w)) filteredWords.add(w);
  }
  kept.sort();
  writeFileSync(join(outDir, outFile), JSON.stringify(kept, null, 2));
  console.log(
    `  ${label.padEnd(12)} ${kept.length.toLocaleString()} words` +
    ` (${(all.length - kept.length).toLocaleString()} filtered)  →  output/${outFile}`
  );
}
const filteredList = [...filteredWords].sort();
writeFileSync(join(outDir, "filtered.json"), JSON.stringify(filteredList, null, 2));
console.log(
  `  ${"filtered".padEnd(12)} ${filteredList.length.toLocaleString()} words  →  output/filtered.json`
);
