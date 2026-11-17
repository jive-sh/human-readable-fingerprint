export type AdverbPosition = "initial" | "medial" | "post";

export type NounForm = {
  singular: string;
  /** Absent when the noun has no ordinary plural. */
  plural?: string;
  syllables: number;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  familiarity: number;
  friendly: boolean;
  britishEnglish: boolean;
  physical: boolean;
};

export type VerbForm = {
  base: string;
  /** Absent when no generated form was right. */
  thirdPersonSingular?: string;
  presentParticiple?: string;
  syllables: number;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  familiarity: number;
  friendly: boolean;
  britishEnglish: boolean;
};

export type AdjectiveForm = {
  base: string;
  syllables: number;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  familiarity: number;
  friendly: boolean;
  britishEnglish: boolean;
};

export type AdverbForm = {
  word: string;
  positions: AdverbPosition[];
  syllables: number;
  /** 0 (unknown to most adults) to 4 (a very common everyday word). */
  familiarity: number;
  friendly: boolean;
  britishEnglish: boolean;
};
