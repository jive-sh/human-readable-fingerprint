import { readFileSync } from "fs";

type AffixEntry = {
  strip: string;
  add: string;
  condition: string; // "" = match all
};

type AffixRule = {
  type: "PFX" | "SFX";
  flag: string;
  crossProduct: boolean;
  entries: AffixEntry[];
};

function parseAff(affContent: string): Map<string, AffixRule> {
  const rules = new Map<string, AffixRule>();
  const lines = affContent.split("\n");
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i]!.trim().replace(/#.*$/, "").trim();
    const fields = raw.split(/\s+/);

    if ((fields[0] === "SFX" || fields[0] === "PFX") && fields.length === 4) {
      const type = fields[0] as "SFX" | "PFX";
      const flag = fields[1]!;
      const crossProduct = fields[2] === "Y";
      const count = parseInt(fields[3]!, 10);
      const entries: AffixEntry[] = [];
      i++;

      for (let j = 0; j < count && i < lines.length; j++, i++) {
        const rraw = lines[i]!.trim().replace(/#.*$/, "").trim();
        const rf = rraw.split(/\s+/);
        if (rf.length >= 4 && (rf[0] === "SFX" || rf[0] === "PFX") && rf[1] === flag) {
          const strip = rf[2] === "0" ? "" : (rf[2] ?? "");
          const add = rf[3] ?? "";
          const rawCond = rf[4];
          const condition = !rawCond || rawCond === "." ? "" : rawCond;
          entries.push({ strip, add, condition });
        }
      }

      rules.set(flag, { type, flag, crossProduct, entries });
    } else {
      i++;
    }
  }

  return rules;
}

function applyEntry(word: string, entry: AffixEntry, type: "SFX" | "PFX"): string | null {
  if (entry.condition) {
    try {
      const pattern = type === "SFX"
        ? new RegExp(entry.condition + "$")
        : new RegExp("^" + entry.condition);
      if (!pattern.test(word)) return null;
    } catch {
      return null;
    }
  }

  if (type === "SFX") {
    if (entry.strip && !word.endsWith(entry.strip)) return null;
    const base = entry.strip ? word.slice(0, -entry.strip.length) : word;
    return base + entry.add;
  } else {
    if (entry.strip && !word.startsWith(entry.strip)) return null;
    const base = entry.strip ? word.slice(entry.strip.length) : word;
    return entry.add + base;
  }
}

/**
 * en_US's inflectional suffix flags: -ed, -ing, -s, -est, -er. Every other flag forms a new word
 * (-ly, -ness, -able, -ion, re-, un-, ...). -er is also the agent suffix (grounder), so callers treat R
 * as inflection only for adjectives.
 */
export type InflectionFlag = "D" | "G" | "S" | "T" | "R";
const INFLECTION_FLAGS = new Set<string>(["D", "G", "S", "T", "R"]);

/** What the Hunspell dictionary records about each word, lowercased. */
export interface HunspellFacts {
  /** Words produced from a lowercase entry: the entry itself or any affixed form. */
  readonly fromLowercase: ReadonlySet<string>;
  /** Words produced from a capitalized entry (Saturday, Kleenex): proper nouns and their forms. */
  readonly fromCapitalized: ReadonlySet<string>;
  /** Lowercase entries themselves, before any affix. */
  readonly lowercaseEntries: ReadonlySet<string>;
  /** For words produced from a lowercase entry by an inflectional flag, which flags produce them. */
  readonly inflectedBy: ReadonlyMap<string, ReadonlySet<InflectionFlag>>;
}

// Expands every .dic entry with its .aff affix rules. shouldFilter is the structural filter only (no bad
// words — those are applied later in build.ts).
export function analyzeHunspell(
  dicPath: string,
  affPath: string,
  shouldFilter: (w: string) => boolean
): HunspellFacts {
  const rules = parseAff(readFileSync(affPath, "utf8"));
  const fromLowercase = new Set<string>();
  const fromCapitalized = new Set<string>();
  const lowercaseEntries = new Set<string>();
  const inflectedBy = new Map<string, Set<InflectionFlag>>();

  for (const line of readFileSync(dicPath, "utf8").split("\n").slice(1)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Strip tab-delimited morphological annotations
    const noTab = trimmed.split("\t")[0]!;
    const slashIdx = noTab.indexOf("/");
    const rawWord = slashIdx === -1 ? noTab : noTab.slice(0, slashIdx);
    const word = rawWord.toLowerCase();
    const flags = slashIdx === -1 ? "" : noTab.slice(slashIdx + 1);
    const capitalized = rawWord !== word;
    const produced = capitalized ? fromCapitalized : fromLowercase;

    if (!shouldFilter(word)) {
      produced.add(word);
      if (!capitalized) lowercaseEntries.add(word);
    }

    for (const flag of flags) {
      const rule = rules.get(flag);
      if (!rule) continue;
      for (const entry of rule.entries) {
        const derived = applyEntry(word, entry, rule.type);
        if (!derived || shouldFilter(derived)) continue;
        produced.add(derived);
        if (!capitalized && INFLECTION_FLAGS.has(flag)) {
          let byFlags = inflectedBy.get(derived);
          if (!byFlags) inflectedBy.set(derived, (byFlags = new Set()));
          byFlags.add(flag as InflectionFlag);
        }
      }
    }
  }

  return { fromLowercase, fromCapitalized, lowercaseEntries, inflectedBy };
}

// Returns sorted, deduplicated list of all words from the .dic file after applying all affix rules.
export function expandHunspell(
  dicPath: string,
  affPath: string,
  shouldFilter: (w: string) => boolean
): string[] {
  const { fromLowercase, fromCapitalized } = analyzeHunspell(dicPath, affPath, shouldFilter);
  return [...new Set([...fromLowercase, ...fromCapitalized])].sort();
}
