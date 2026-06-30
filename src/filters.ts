function toRoman(n: number): string {
  const vals = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
  const syms = ["m", "cm", "d", "cd", "c", "xc", "l", "xl", "x", "ix", "v", "iv", "i"];
  let result = "";
  for (let i = 0; i < vals.length; i++) {
    const val = vals[i]!;
    const sym = syms[i]!;
    while (n >= val) { result += sym; n -= val; }
  }
  return result;
}

export function buildRomanNumeralSet(): Set<string> {
  const set = new Set<string>();
  for (let i = 1; i <= 3999; i++) set.add(toRoman(i));
  return set;
}

export function loadBadWords(text: string): Set<string> {
  return new Set(
    text.split("\n")
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean)
      .map((w) => w.replace(/ /g, "_"))
  );
}

export type WordPredicate = (word: string) => boolean;

export const isTooShort: WordPredicate = (word) => word.length <= 2;

export const containsHyphenOrUnderscore: WordPredicate = (word) => /[-_]/.test(word);

// Anything non-alpha that isn't a hyphen or underscore: digits, punctuation, etc.
export const containsOtherNonAlphaCharacter: WordPredicate = (word) => /[^a-z-_]/.test(word);

export function isRomanNumeral(romanNumerals: Set<string>): WordPredicate {
  return (word) => romanNumerals.has(word);
}

export function isBadWord(badWords: Set<string>): WordPredicate {
  return (word) => badWords.has(word);
}

export function shouldFilter(word: string, predicates: WordPredicate[]): boolean {
  const w = word.toLowerCase();
  return predicates.some((predicate) => predicate(w));
}
