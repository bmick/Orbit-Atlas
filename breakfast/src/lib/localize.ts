import type { Recipe } from "./types";
import strings from "./es-MX.json";
const entries: Record<string,string> = strings;
export function mx(value: string) {
  if (Object.hasOwn(entries,value)) return entries[value];
  return value.replace(/^Changed rating from (unrated|[\d.]+) to ([\d.]+) stars\.$/, (_,a,b) => "Calificación de " + (a === "unrated" ? "sin calificar" : a) + " a " + b + " estrellas.");
}
export function amount(value: string) {
  if (Object.hasOwn(entries,value)) return entries[value];
  return value.replace(/\bcups?\b/g, unit => unit === "cup" ? "taza" : "tazas")
    .replace(/\b(tsp|tbsp)\b/g, unit => (unit === "tsp" ? "cucharadita" : "cucharada") + (/^(?:1|1\/\d+) /.test(value) && !value.startsWith("1 1/") ? "" : "s"));
}
export function translate(r: Recipe): Recipe {
  return { ...r, title: mx(r.title), summary: mx(r.summary), imageAlt: mx(r.title),
    tags:r.tags.map(mx), servings:mx(r.servings), ratingNote:mx(r.ratingNote || ""), notes:r.notes.map(mx),
    equipment:r.equipment?.map(mx), makeAheadNote:mx(r.makeAheadNote || ""),
    methodSections:r.methodSections?.map(s => ({...s,title:mx(s.title)})),
    ingredients:r.ingredients.map(i=>({...i,item:mx(i.item),amount:amount(i.amount),group:i.group && mx(i.group),note:i.note && mx(i.note)})),
    steps:r.steps.map(mx), revisions:r.revisions.map(v=>({...v,summary:mx(v.summary),notes:v.notes?.map(mx)})) };
}
export const normalize = (s:string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
export function spanishSteps(steps:string[]) {
  return steps.map(s=>s.split(/(\d+(?: \d+\/\d+|\/\d+|\.\d+)?(?:–\d+)?(?: (?:de )?(?:tazas?|cucharaditas?|cucharadas?|oz|lb|ml|g|minutos?|segundos?|horas?|pulgadas?)\b|°F)?)/g)
    .map((text,i)=>({text,quantity:i%2===1})));
}
