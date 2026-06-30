# many-words

A curated, POS-tagged English word list for generating human-readable unique identifiers — e.g. `swift-amber-cathedral-boldly-resonates`.

Words are sourced from WordNet 3.0 and the Hunspell en_US-large dictionary, filtered for readability (no profanity, abbreviations, Roman numerals, hyphens, or short words), classified by part of speech, and deduplicated to a single American English spelling per word.

## Usage

```sh
# 1. Download data sources into data/  (WordNet, Hunspell, bad-words list)
bun run download

# 2. Build word lists
#    First run requires ANTHROPIC_API_KEY to classify Hunspell words not in WordNet.
#    Subsequent runs use the cached cached/hunspell-classified.json and skip API calls.
ANTHROPIC_API_KEY=sk-ant-... bun run build
```

POS classifications for Hunspell words are cached in `cached/hunspell-classified.json`, which is committed to the repo (unlike `data/` and `output/`) so the Claude API only needs to be called once.

Output is written to `output/`:

| File | Contents |
|------|----------|
| `noun.json` | Filtered noun list |
| `verb.json` | Filtered verb list |
| `adjective.json` | Filtered adjective list |
| `adverb.json` | Filtered adverb list |
| `filtered.json` | Words removed by the filter (profanity, numerals, abbreviations, etc.) |

## Naming scheme

The output lists are designed for an `adjective-adjective-noun-adverb-verb` naming scheme. Using three adjectives gives ~83 bits of entropy — sufficient for global uniqueness at 50 billion IDs with <0.01% collision probability.

## Data sources

All source data is downloaded into `data/` (gitignored) by `bun run download`:

- **WordNet 3.0** — https://wordnetcode.princeton.edu/ — POS-tagged English lexicon from Princeton University
- **Hunspell en_US-large** — https://wordlist.aspell.net/ — SCOWL-derived American English word list (size 70)
- **LDNOOBW** — https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words — profanity filter list

## License

See [LICENSE](LICENSE).
