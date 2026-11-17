/**
 * Every inflection English allows is one of a finite set of spelling changes, but which one a word takes
 * is often lexical (potatoes but pianos, leaves but roofs). These functions list every form the changes
 * could produce; the decision model then picks the right one, or says none fits. Forms in the dictionary
 * are offered, plus the regular form so a word missing from the dictionary still has a choice.
 */

const endsConsonantY = (word: string) => /[^aeiou]y$/.test(word);

/** Hunspell en_US's plural / third-person rule (`SFX S`): -ies, -s after a vowel + y, -es after s/x/z/h, else -s. */
export function regularS(word: string): string {
  if (endsConsonantY(word)) return `${word.slice(0, -1)}ies`;
  if (/[sxzh]$/.test(word)) return `${word}es`;
  return `${word}s`;
}

// Suffix replacements for plurals no general rule produces; applied as suffixes so compounds work
// (grandchild, workman).
const IRREGULAR_PLURAL_SUFFIXES: ReadonlyArray<readonly [string, string]> = [
  ["child", "children"], ["person", "people"], ["foot", "feet"], ["tooth", "teeth"], ["goose", "geese"],
  ["mouse", "mice"], ["louse", "lice"], ["ox", "oxen"], ["man", "men"], ["die", "dice"],
];

function pluralForms(word: string): string[] {
  const forms = [`${word}s`, `${word}es`, regularS(word)];
  const replace = (suffix: string, replacement: string) => {
    if (word.endsWith(suffix) && word.length > suffix.length) forms.push(word.slice(0, -suffix.length) + replacement);
  };
  replace("fe", "ves");
  replace("f", "ves");
  replace("us", "i");
  replace("um", "a");
  replace("on", "a");
  replace("is", "es");
  replace("ex", "ices");
  replace("ix", "ices");
  if (word.endsWith("a")) forms.push(`${word}e`);
  for (const [suffix, replacement] of IRREGULAR_PLURAL_SUFFIXES) {
    if (word.endsWith(suffix)) forms.push(word.slice(0, -suffix.length) + replacement);
  }
  return forms;
}

/** Candidate plurals: dictionary forms, the regular form, and the word itself (sheep, deer). */
export function pluralCandidates(word: string, knownWords: ReadonlySet<string>): string[] {
  const known = pluralForms(word).filter(form => knownWords.has(form));
  return unique([...known, regularS(word), word]);
}

const IRREGULAR_THIRD_PERSON: Readonly<Record<string, string>> = { be: "is", have: "has" };

export function thirdPersonCandidates(word: string, knownWords: ReadonlySet<string>): string[] {
  const forms = [`${word}s`, `${word}es`, regularS(word)];
  const irregular = IRREGULAR_THIRD_PERSON[word];
  return unique([...(irregular ? [irregular] : []), ...forms.filter(f => knownWords.has(f)), regularS(word)]);
}

export function presentParticipleCandidates(word: string, knownWords: ReadonlySet<string>): string[] {
  const forms = [`${word}ing`];
  if (word.endsWith("ie")) forms.push(`${word.slice(0, -2)}ying`);
  if (word.endsWith("e") && !/(ee|oe|ye)$/.test(word)) forms.push(`${word.slice(0, -1)}ing`);
  // Consonant-vowel-consonant endings may double the consonant (run → running, refer → referring).
  if (/[^aeiou][aeiou][bcdfgklmnprstvz]$/.test(word)) forms.push(`${word}${word.at(-1)}ing`);
  if (word.endsWith("c")) forms.push(`${word}king`);
  const known = forms.filter(f => knownWords.has(f));
  // With nothing in the dictionary, offer every generated form rather than only the plain -ing.
  return unique(known.length > 0 ? [...known, `${word}ing`] : forms);
}

function unique(forms: string[]): string[] {
  return [...new Set(forms)];
}

