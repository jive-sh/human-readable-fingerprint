import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import type { EffectGen } from "effective-modules";
import type { DecisionCacheCorrupt } from "../decision-cache/interface";
import type { AdjectiveMorphology, AdverbMorphology, NounMorphology, VerbMorphology } from "./morphology";

export interface MorphologyInput {
  readonly noun: ReadonlyArray<string>;
  readonly verb: ReadonlyArray<string>;
  readonly adjective: ReadonlyArray<string>;
  readonly adverb: ReadonlyArray<string>;
  /** Every word in the source dictionaries; candidate inflections found here are offered first. */
  readonly knownWords: ReadonlySet<string>;
}

export interface Morphologies {
  readonly noun: ReadonlyArray<NounMorphology>;
  readonly verb: ReadonlyArray<VerbMorphology>;
  readonly adjective: ReadonlyArray<AdjectiveMorphology>;
  readonly adverb: ReadonlyArray<AdverbMorphology>;
}

export interface IMorphology {
  /** Inflections, syllable counts and adverb positions for each word, in input order, asking only about uncached words. */
  describe(input: MorphologyInput): EffectGen<Morphologies, AiError | PlatformError | DecisionCacheCorrupt>;
}
