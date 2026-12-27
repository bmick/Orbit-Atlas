import type { Ingredient, Recipe } from "@/lib/types";

const UNICODE_FRACTIONS: Record<string, number> = {
  "¼": 1 / 4, "½": 1 / 2, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3,
  "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8,
};

const UNIT_DEFINITIONS: Record<string, { kind: string; factor: number; singular: string; plural: string }> = {
  cup: { kind: "volume", factor: 48, singular: "cup", plural: "cups" },
  cups: { kind: "volume", factor: 48, singular: "cup", plural: "cups" },
  c: { kind: "volume", factor: 48, singular: "cup", plural: "cups" },
  tablespoon: { kind: "volume", factor: 3, singular: "tbsp", plural: "tbsp" },
  tablespoons: { kind: "volume", factor: 3, singular: "tbsp", plural: "tbsp" },
  tbsp: { kind: "volume", factor: 3, singular: "tbsp", plural: "tbsp" },
  tbs: { kind: "volume", factor: 3, singular: "tbsp", plural: "tbsp" },
  teaspoon: { kind: "volume", factor: 1, singular: "tsp", plural: "tsp" },
  teaspoons: { kind: "volume", factor: 1, singular: "tsp", plural: "tsp" },
  tsp: { kind: "volume", factor: 1, singular: "tsp", plural: "tsp" },
  pound: { kind: "weight", factor: 16, singular: "lb", plural: "lb" },
  pounds: { kind: "weight", factor: 16, singular: "lb", plural: "lb" },
  lb: { kind: "weight", factor: 16, singular: "lb", plural: "lb" },
  lbs: { kind: "weight", factor: 16, singular: "lb", plural: "lb" },
  ounce: { kind: "weight", factor: 1, singular: "oz", plural: "oz" },
  ounces: { kind: "weight", factor: 1, singular: "oz", plural: "oz" },
  oz: { kind: "weight", factor: 1, singular: "oz", plural: "oz" },
  kilogram: { kind: "metric-weight", factor: 1000, singular: "kg", plural: "kg" },
  kilograms: { kind: "metric-weight", factor: 1000, singular: "kg", plural: "kg" },
  kg: { kind: "metric-weight", factor: 1000, singular: "kg", plural: "kg" },
  gram: { kind: "metric-weight", factor: 1, singular: "g", plural: "g" },
  grams: { kind: "metric-weight", factor: 1, singular: "g", plural: "g" },
  g: { kind: "metric-weight", factor: 1, singular: "g", plural: "g" },
  liter: { kind: "metric-volume", factor: 1000, singular: "L", plural: "L" },
  liters: { kind: "metric-volume", factor: 1000, singular: "L", plural: "L" },
  l: { kind: "metric-volume", factor: 1000, singular: "L", plural: "L" },
  milliliter: { kind: "metric-volume", factor: 1, singular: "ml", plural: "ml" },
  milliliters: { kind: "metric-volume", factor: 1, singular: "ml", plural: "ml" },
  ml: { kind: "metric-volume", factor: 1, singular: "ml", plural: "ml" },
  pinch: { kind: "count", factor: 1, singular: "pinch", plural: "pinches" },
  pinches: { kind: "count", factor: 1, singular: "pinch", plural: "pinches" },
  dash: { kind: "count", factor: 1, singular: "dash", plural: "dashes" },
  dashes: { kind: "count", factor: 1, singular: "dash", plural: "dashes" },
  clove: { kind: "count", factor: 1, singular: "clove", plural: "cloves" },
  cloves: { kind: "count", factor: 1, singular: "clove", plural: "cloves" },
  can: { kind: "count", factor: 1, singular: "can", plural: "cans" },
  cans: { kind: "count", factor: 1, singular: "can", plural: "cans" },
  package: { kind: "count", factor: 1, singular: "package", plural: "packages" },
  packages: { kind: "count", factor: 1, singular: "package", plural: "packages" },
};

const NUMBER_SOURCE = "(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])";
const UNIT_SOURCE = "(?:cups?|c|tablespoons?|tbsp|tbs|teaspoons?|tsp|pounds?|lbs?|ounces?|oz|kilograms?|kg|grams?|g|liters?|l|milliliters?|ml|pinches?|dashes?|cloves?|cans?|packages?)";
const DESCRIPTORS = new Set(["all-purpose", "fresh", "large", "small", "medium", "whole", "plain", "greek", "ripe", "unsalted", "salted", "granulated", "packed", "ground", "kosher", "melted", "chopped", "minced", "sliced", "diced"]);

type ParsedAmount = {
  baseValue: number;
  factor: number;
  kind: string;
  unit: { singular: string; plural: string } | null;
};

export type RenderedMethodPart = {
  text: string;
  quantity: boolean;
};

function parseNumber(value: string) {
  const trimmed = value.trim();
  if (UNICODE_FRACTIONS[trimmed]) return UNICODE_FRACTIONS[trimmed];
  if (trimmed.includes(" ")) return trimmed.split(/\s+/).reduce((sum, part) => sum + parseNumber(part), 0);
  if (trimmed.includes("/")) {
    const [top, bottom] = trimmed.split("/").map(Number);
    return bottom ? top / bottom : Number.NaN;
  }
  return Number(trimmed);
}

function parseAmount(value: string): ParsedAmount | null {
  const match = value.trim().toLowerCase().match(new RegExp(`^(${NUMBER_SOURCE})(?:\\s+(${UNIT_SOURCE})\\b)?`, "i"));
  if (!match) return null;
  const quantity = parseNumber(match[1]);
  if (!Number.isFinite(quantity)) return null;
  const definition = match[2] ? UNIT_DEFINITIONS[match[2].toLowerCase()] : null;
  return {
    baseValue: quantity * (definition?.factor ?? 1),
    factor: definition?.factor ?? 1,
    kind: definition?.kind ?? "count",
    unit: definition ? { singular: definition.singular, plural: definition.plural } : null,
  };
}

function formatNumber(value: number) {
  const rounded = Math.round(value * 8) / 8;
  const whole = Math.floor(rounded + 1e-8);
  const fraction = Math.round((rounded - whole) * 8);
  const labels: Record<number, string> = { 1: "1/8", 2: "1/4", 3: "3/8", 4: "1/2", 5: "5/8", 6: "3/4", 7: "7/8" };
  if (!fraction) return String(whole);
  return whole ? `${whole} ${labels[fraction]}` : labels[fraction];
}

function formatAmount(parsed: ParsedAmount, baseValue: number) {
  const quantity = Math.max(0, baseValue) / parsed.factor;
  const number = formatNumber(quantity);
  if (!parsed.unit) return number;
  const unit = quantity <= 1 ? parsed.unit.singular : parsed.unit.plural;
  return `${number} ${unit}`;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ingredientAliases(ingredient: Ingredient) {
  const base = ingredient.item.toLowerCase().split(",")[0].replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9-]+/g, " ").trim();
  const words = base.split(/\s+/).filter(Boolean);
  const meaningful = words.filter((word) => !DESCRIPTORS.has(word));
  const candidates = [base, meaningful.join(" "), meaningful.slice(-2).join(" "), meaningful.at(-1) ?? ""];
  ingredient.item.toLowerCase().split(",")[0].split(/\s+(?:and|or)\s+/).forEach((component) => {
    const cleaned = component.replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9-]+/g, " ").trim();
    const componentWords = cleaned.split(/\s+/).filter((word) => word && !DESCRIPTORS.has(word));
    candidates.push(cleaned, componentWords.join(" "), componentWords.slice(-2).join(" "), componentWords.at(-1) ?? "");
  });
  const last = meaningful.at(-1);
  if (last === "extract" && meaningful.length > 1) candidates.push(meaningful.slice(0, -1).join(" "));
  if (last?.endsWith("ches") || last?.endsWith("shes")) candidates.push(last.slice(0, -2));
  else if (last?.endsWith("s") && last.length > 3) candidates.push(last.slice(0, -1));
  return [...new Set(candidates.filter((candidate) => candidate.length > 2))].sort((a, b) => b.length - a.length);
}

function quantityParts(step: string, ingredients: Ingredient[]): RenderedMethodPart[] {
  const ranges: Array<{ start: number; end: number }> = [];
  ingredients.forEach((ingredient) => {
    if (!parseAmount(ingredient.amount)) return;
    const aliases = ingredientAliases(ingredient);
    if (!aliases.length) return;
    const aliasSource = aliases.map(escapeRegExp).join("|");
    const reference = new RegExp(`(${NUMBER_SOURCE})(?:\\s+(${UNIT_SOURCE})\\b)?(?:\\s*\\([^)]*\\))?\\s+(?:of\\s+)?(?:the\\s+)?(?:[a-z-]+\\s+){0,3}(?:${aliasSource})\\b`, "gi");
    for (const match of step.matchAll(reference)) {
      if (match.index === undefined) continue;
      const prefix = match[0].match(new RegExp(`^${NUMBER_SOURCE}(?:\\s+${UNIT_SOURCE}\\b)?`, "i"));
      if (!prefix) continue;
      const range = { start: match.index, end: match.index + prefix[0].length };
      if (!ranges.some((candidate) => range.start < candidate.end && range.end > candidate.start)) ranges.push(range);
    }
  });
  if (!ranges.length) return [{ text: step, quantity: false }];
  ranges.sort((left, right) => left.start - right.start);
  const parts: RenderedMethodPart[] = [];
  let cursor = 0;
  ranges.forEach((range) => {
    if (range.start > cursor) parts.push({ text: step.slice(cursor, range.start), quantity: false });
    parts.push({ text: step.slice(range.start, range.end), quantity: true });
    cursor = range.end;
  });
  if (cursor < step.length) parts.push({ text: step.slice(cursor), quantity: false });
  return parts;
}

/** Expands ingredient references for display while preserving the concise stored steps. */
export function renderMethod(recipe: Recipe) {
  if (recipe.verbatimMethod) return recipe.steps.map((step) => quantityParts(step, recipe.ingredients));
  const used = new Map<number, number>();
  const aliasKeys = recipe.ingredients.map((ingredient) => ingredientAliases(ingredient).at(-1) ?? "");
  const aliasCounts = new Map<string, number>();
  aliasKeys.forEach((alias) => aliasCounts.set(alias, (aliasCounts.get(alias) ?? 0) + 1));
  const renderedSteps = recipe.steps.map((originalStep) => {
    let step = originalStep;
    recipe.ingredients.forEach((ingredient, ingredientIndex) => {
      const total = parseAmount(ingredient.amount);
      const aliases = ingredientAliases(ingredient);
      if (!total || !aliases.length || (aliasCounts.get(aliasKeys[ingredientIndex]) ?? 0) > 1) return;
      const aliasSource = aliases.map(escapeRegExp).join("|");

      const explicit = new RegExp(`(${NUMBER_SOURCE})(?:\\s+(${UNIT_SOURCE})\\b)?(?:\\s*\\([^)]*\\))?\\s+(?:of\\s+)?(?:the\\s+)?(?:[a-z-]+\\s+){0,3}(?:${aliasSource})\\b`, "gi");
      for (const match of step.matchAll(explicit)) {
        const amount = parseAmount(`${match[1]}${match[2] ? ` ${match[2]}` : ""}`);
        if (amount?.kind === total.kind) used.set(ingredientIndex, (used.get(ingredientIndex) ?? 0) + amount.baseValue);
      }

      const percentage = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*%\\s+(?:of\\s+)?(?:the\\s+)?(${aliasSource})\\b`, "gi");
      step = step.replace(percentage, (_match, percentText: string, itemText: string) => {
        const portion = total.baseValue * (Number(percentText) / 100);
        used.set(ingredientIndex, (used.get(ingredientIndex) ?? 0) + portion);
        return `${formatAmount(total, portion)} ${itemText}`;
      });

      const remaining = () => Math.max(0, total.baseValue - (used.get(ingredientIndex) ?? 0));
      const remainingReference = new RegExp(`\\bremaining\\s+(${aliasSource})\\b`, "i");
      if (remainingReference.test(step) && remaining() > 0) {
        step = step.replace(remainingReference, (_match, itemText: string) => `${formatAmount(total, remaining())} ${itemText}`);
        used.set(ingredientIndex, total.baseValue);
      }

      const bareReference = new RegExp(`\\b((?:(?:diced|chopped|minced|melted|softened|sliced|crushed|grated|toasted|beaten|cooked|shredded|warm|cold|hot|smoked|drained)\\s+)?)(${aliasSource})\\b`, "gi");
      step = step.replace(bareReference, (matchedText: string, descriptor: string, itemText: string, offset: number, fullText: string) => {
        const prefix = fullText.slice(Math.max(0, offset - 34), offset);
        const alreadyQuantified = new RegExp(`(?:(?:${NUMBER_SOURCE})\\s*(?:${UNIT_SOURCE})?|(?:one|two|three|four|five|six|half|first|second|third|another|an?|(?:a\\s+)?(?:pinch|dash|handful)))\\s+(?:of\\s+)?(?:the\\s+)?(?:[a-z-]+\\s+)?$`, "i").test(prefix);
        const describedPortion = /\b(?:half|quarter|third)-$/i.test(prefix);
        const suffix = fullText.slice(offset + matchedText.length, offset + matchedText.length + 16);
        if (alreadyQuantified || describedPortion || /^\s+(?:halves|pieces|slices)\b/i.test(suffix) || remaining() <= 0) return matchedText;
        const amount = formatAmount(total, remaining());
        used.set(ingredientIndex, total.baseValue);
        return `${amount} ${descriptor}${itemText}`;
      });
    });
    return step;
  });
  return renderedSteps.map((step) => quantityParts(step, recipe.ingredients));
}
