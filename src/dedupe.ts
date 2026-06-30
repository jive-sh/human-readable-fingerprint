// Removes British spelling variants when the American equivalent exists in the same set.
// Skips the -re/-er rule (too many false positives, e.g. "ogre"→"oger").
const BRITISH_TO_AMERICAN: Array<[string, string]> = [
  ["our", "or"],   // colour→color, honour→honor, behaviour→behavior
  ["ise", "ize"],  // organise→organize, realise→realize, emphasise→emphasize
  ["yse", "yze"],  // analyse→analyze, paralyse→paralyze
  ["ogue", "og"],  // catalogue→catalog, analogue→analog, monologue→monolog
];

export function dedupeSpellingVariants(words: Set<string>): Set<string> {
  const result = new Set(words);
  for (const word of words) {
    for (const [britSuffix, amSuffix] of BRITISH_TO_AMERICAN) {
      if (word.endsWith(britSuffix)) {
        const americanForm = word.slice(0, -britSuffix.length) + amSuffix;
        if (result.has(americanForm)) {
          result.delete(word);
          break;
        }
      }
    }
  }
  return result;
}
