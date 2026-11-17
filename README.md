# human-readable-fingerprint

Names any byte string with eight English words that read as a sentence — adjective, adjective, plural noun, verb, preposition, adjective, adjective, plural noun: `swift amber cathedrals resonate beyond quiet hollow lanterns`. Ships the curated word lists the names are drawn from.

```ts
import { humanReadableFingerprint } from "@jive-sh/human-readable-fingerprint";

humanReadableFingerprint(credentialIdBytes);
// ["swift", "amber", "cathedrals", "resonate", "beyond", "quiet", "hollow", "lanterns"]
```

The bytes are hashed with SHA-256, so every byte affects every word, and the hash picks one word per slot by exact base conversion, so every word in a list is equally likely. The four adjectives are all different, and so are the two nouns. Nouns are plural and the verb is in its base form so the words agree; the preposition, from a hand-picked list of 16 spatial ones in `src/fingerprint.ts`, lets any verb lead into the second noun phrase whether or not it takes an object. With the current lists a name carries about 91.8 bits of the hash, so two names are more likely than not to match only after about 77 trillion names; `capacityBits` reports the exact figure. The name is a fingerprint, not an encoding: it cannot be turned back into the bytes, so store the real identifier alongside it.

Words are sourced from WordNet 3.0 and the Hunspell en_US-large dictionary, filtered for readability (no profanity, abbreviations, Roman numerals, hyphens, or short words), classified by part of speech, and deduplicated to a single American English spelling per word.

## Pipeline

The build is a five-stage linear pipeline. Each intermediate file is a complete, immutable checkpoint — downstream stages use exactly one upstream file and never re-consult earlier stages.

```
Stage 1 — cached/pre-categorization.tsv (auto, immutable — delete to regenerate)
Stage 2 — cached/categorization.jsonl   (Jev answers, appended as they arrive)
          cached/categorized.tsv        (derived from the answers on every build)
Stage 3 — cached/morphology.jsonl       (Jev answers, appended as they arrive)
Stage 4 — output/                       (regenerated on every build)
Stage 5 — cached/review.jsonl           (Jev answers, appended as they arrive)
          final/                        (regenerated on every build; committed)
```

`cached/` is gitignored: only `final/` is committed. A build with every Jev answer in `cached/` needs no key and reproduces `final/` byte for byte, so keep `cached/` if you will rebuild; without it, a rebuild asks Jev every question again (the cost is under Step 2).

### Stage 1: `cached/pre-categorization.tsv`

Generated automatically by `bun run build` the first time. Contains every word from every source. Columns:

| Column | Values |
|--------|--------|
| `word` | the word |
| `wordnet` | JSON array of POS (`["noun"]`, `["noun","verb"]`, etc.) — empty if not in WordNet |
| `hunspell` | `[]` if in Hunspell dictionary — empty if not |

Immutable once written. Delete to regenerate from the raw data sources.
One column for each word source (for now it's just Hunspell and Wordnet).

### Stage 2: categorization

Every word in `pre-categorization.tsv` is categorized by [Jev](https://typesafe.ai), TypeSafe's decision model, through Effect's `DecisionModel` service (`effect/ai`) and the `@effect/ai-typesafe` provider. One request per word asks:

| Decision | Kind | Meaning |
|----------|------|---------|
| `kind` | choice | `base` (a real word in its base form), `derived` (plural, conjugation, comparative), `proper` (name, place, brand, language, nationality), or `junk` (not a word, abbreviation, too obscure) |
| `noun`, `verb`, `adjective`, `adverb` | probability | whether the word can be used as that part of speech |
| `friendly` | probability | pleasant to show a stranger inside a generated name |
| `britishEnglish` | probability | a British spelling of a word American English spells differently |
| `physical` | probability | as a noun, names a concrete thing you could see or touch |

WordNet's parts of speech for the word go in as a hint, not as the answer. The decision wording lives in `src/modules/categorizer/decisions.ts`.

**`cached/categorization.jsonl`** holds Jev's raw probabilities, one JSON line per word, appended as each answer arrives. A build only sends words missing from it, so an interrupted run resumes where it stopped. It is the paid-for work, so keep it.

**`cached/categorized.tsv`** is derived from the answers on every build (`src/modules/categorizer/categorization.ts`), so changing a threshold never means asking Jev again:

| Column | Values |
|--------|--------|
| `word` | the word |
| `categories` | comma-separated: every part of speech with probability ≥ 0.5 (the most likely one if none reach it), or exactly one of `derived`, `proper`, `junk` when `kind` is not `base` |
| `friendly`, `britishEnglish`, `physical` | `true` when the probability is ≥ 0.5 |

Only words with a part-of-speech category that are friendly and not British spellings go on to morphology; the rest are recorded in `final/filtered.json` with the reason. The `physical` flag is kept in the output but no longer filters: familiarity does that job better.

### Stage 3: morphology

Each word that can reach a fingerprint list is asked about once per part of speech, again through Jev:

| Part of speech | Decisions |
|----------------|-----------|
| noun | `plural` (choice), `syllables`, `familiarity` |
| verb | `thirdPersonSingular` (choice), `presentParticiple` (choice), `syllables`, `familiarity` |
| adjective | `syllables`, `familiarity` |
| adverb | `initial`, `medial`, `post` (probabilities: where the adverb reads naturally), `syllables`, `familiarity` |

`syllables` is a rating from one to six-or-more. `familiarity` is a rating from 0 (unknown to most adults) to 4 (a very common everyday word) for the word in that part of speech; the probability-weighted rating is kept, so the cutoff can change without asking again. Jev cannot write text, so inflections are chosen rather than generated: English inflects by a finite set of spelling changes, but which one a word takes is often lexical (potatoes but pianos, leaves but roofs). `src/modules/morphology/candidates.ts` lists every form those changes could produce, keeps the ones the dictionaries contain plus the regular form, and Jev picks one. A plural choice can also answer `uncountable` (rice, furniture), and every choice can answer `none-of-these`.

**`cached/morphology.jsonl`** holds the raw answers, one JSON line per word and part of speech. Like the categorization cache it resumes an interrupted run, and it should be kept. No cache records the wording of the questions, so after changing a decision in `decisions.ts`, delete the lines it answered for them to be asked again.

### Stage 4: `output/`

`output/` contains one JSON array per POS with the morphology of every eligible word (gitignored). The words that go on to review are plural nouns with an ordinary plural, base verbs, adjectives, and adverbs that read naturally between subject and verb, all of at most five syllables, familiarity at least 2.0, and a lowercase, uninflected Hunspell entry.

### Stage 5: review and `final/`

Each remaining word is asked once more through Jev (`src/modules/review/decisions.ts`): whether it is the base form, genuinely that part of speech, not a proper noun or brand, and spelled the standard American way. Adjectives are also classified into the order English stacks them in (opinion, size, physical quality, shape, age, colour, origin, material, type, purpose). **`cached/review.jsonl`** holds the raw answers.

`final/` contains the fingerprint word lists (`noun.json`, `verb.json`, `adjective.json`, and `adverb.json`, which the fingerprint does not use), `adjective-categories.json` with each listed adjective's category, and `filtered.json`, which maps every word left out of a list to the reasons it was left out. `final/` is committed, because the package's `src/index.ts` imports it.

---

## Getting from zero to `final/`

### Step 0 — Install

```sh
bun install
```

`effective-modules` is currently a `file:` dependency on the monorepo's `packages/effective-modules/dist/base`, so install from inside the chaine monorepo after building that package (`bun run build:local` there).

### Step 1 — Download data sources

```sh
bun run download
```

Downloads WordNet 3.0, Hunspell en_US-large, and the bad-words list into `data/` (gitignored).

### Step 2 — Build

Put your TypeSafe API key in `jev.key` (gitignored) at the package root, or export `TYPESAFE_API_KEY`, then:

```sh
bun run build
```

The first run generates `cached/pre-categorization.tsv`, categorizes all ~158,000 words, then asks morphology questions about the ~95,000 eligible word and part-of-speech pairs, and writes `output/` and `final/`. Requests are spaced to about 950 a minute, under Jev's limit of 1,200: categorization takes about 2.8 hours and about 110M input tokens (roughly $4.60 at $0.042 per million), morphology about 1¾ hours and 51M tokens (roughly $2.15). Progress is logged every 1,000 requests. Re-running resumes from the caches, and a build where every answer is cached needs no key.

---

## Data sources

All source data is downloaded into `data/` (gitignored) by `bun run download`:

- **WordNet 3.0** — https://wordnetcode.princeton.edu/ — POS-tagged English lexicon from Princeton University
- **Hunspell en_US-large** — https://wordlist.aspell.net/ — SCOWL-derived American English word list (size 70)
- **LDNOOBW** — https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words — profanity filter list

## License

See [LICENSE](LICENSE).
