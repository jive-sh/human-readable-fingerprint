import { interfaces } from "effective-modules";
import type { ICategorizer } from "./categorizer/interface";
import type { IDecisionCache } from "./decision-cache/interface";
import type { IMorphology } from "./morphology/interface";
import type { IWordReview } from "./review/interface";

export enum Modules {
  DecisionCache = "DecisionCache",
  Categorizer = "Categorizer",
  Morphology = "Morphology",
  WordReview = "WordReview",
}

export const modules = interfaces<Modules, {
  DecisionCache: IDecisionCache;
  Categorizer: ICategorizer;
  Morphology: IMorphology;
  WordReview: IWordReview;
}>(Modules);
