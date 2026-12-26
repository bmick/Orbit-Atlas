export type Ingredient = {
  amount: string;
  item: string;
  note?: string;
  group?: string;
};

export type RecipeRevision = {
  version: number;
  date: string;
  summary: string;
  label?: string;
  notes?: string[];
};

export type MethodSection = {
  beforeStep: number;
  title: string;
};

export type Recipe = {
  schemaVersion: 1;
  seedVersion?: number;
  verbatimMethod?: boolean;
  revisionOrder?: "ascending" | "descending";
  equipment?: string[];
  methodSections?: MethodSection[];
  id: string;
  title: string;
  summary: string;
  image: string | null;
  imageAlt: string;
  tags: string[];
  notes: string[];
  makeAheadNote?: string;
  servings: string;
  prepMinutes: number;
  cookMinutes: number;
  ingredients: Ingredient[];
  steps: string[];
  revisions: RecipeRevision[];
};
