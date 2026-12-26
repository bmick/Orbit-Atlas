"use client";
/* eslint-disable @next/next/no-img-element */

import { mx, translate, normalize, spanishSteps } from "./lib/localize";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { renderMethod } from "./lib/method-quantities";
import type { Recipe } from "./lib/types";

const Language = createContext({es:false, toggle:()=>{}});
function LanguageSwitch() {
  const {es,toggle} = useContext(Language);
  return <button type="button" className="language-switch" role="switch" aria-checked={es}
    aria-label="Español latinoamericano" title={es ? "English" : "Español latinoamericano"} onClick={() => toggle()}>
    <svg aria-hidden="true" viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><path stroke="#b22234" strokeWidth="1.55" d="M0 .8H30M0 3.85H30M0 6.92H30M0 10H30M0 13.08H30M0 16.15H30M0 19.2H30"/><rect width="13" height="10.8" fill="#3c3b6e"/>{Array.from({length:50},(_,i)=><circle key={i} cx={1+(i%11<6?i%11*2.2:(i%11-6)*2.2+1.1)} cy={1+Math.floor(i/11)*2.2+(i%11<6?0:1.1)} r=".42" fill="white"/>)}</svg>
    <svg aria-hidden="true" viewBox="0 0 30 20"><path fill="#006847" d="M0 0h10v20H0z"/><path fill="white" d="M10 0h10v20H10z"/><path fill="#ce1126" d="M20 0h10v20H20z"/><path stroke="#487348" fill="none" d="M11.5 10a3.5 3.5 0 0 0 7 0"/><path fill="#93652c" d="M12 8l2-1 1 1 2-1 1 5-3-2-1 2-1-1 1-2z"/></svg>
  </button>;
}
const TABS = ["home", "breakfast", "lunch", "dinner", "dessert"] as const;
const MEALS = ["breakfast", "lunch", "dinner", "dessert"] as const;
type Tab = (typeof TABS)[number];
type Meal = (typeof MEALS)[number];
type MealPlanItem = { meal: Meal; recipe: Recipe };

function shuffle<T>(values: T[]) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

function buildMealPlan(recipes: Recipe[], random = true): MealPlanItem[] {
  const used = new Set<string>();
  return MEALS.flatMap((meal) => {
    const candidates = recipes.filter((recipe) => recipe.tags.includes(meal) && !used.has(recipe.id));
    const recipe = (random ? shuffle(candidates) : candidates)[0];
    if (!recipe) return [];
    used.add(recipe.id);
    return [{ meal, recipe }];
  });
}

function searchable(recipe: Recipe) {
  return [recipe.title, recipe.summary, recipe.tags.join(" "), recipe.ratingNote ?? "", recipe.ingredients.map((ingredient) => `${ingredient.group ?? ""} ${ingredient.amount} ${ingredient.item} ${ingredient.note ?? ""}`).join(" "), recipe.equipment?.join(" ") ?? "", recipe.steps.join(" ")].join(" ").toLowerCase();
}

function recipeHue(recipe: Recipe) {
  return recipe.id.split("").reduce((total, letter) => total + letter.charCodeAt(0), 0) % 5;
}

function StarRating({ value, compact = false, interactive = false, onChange }: { value: number | null; compact?: boolean; interactive?: boolean; onChange?: (value: number) => void }) {
  const {es} = useContext(Language);
  if (value === null && !interactive) return <span className="unrated">{es?"Sin calificar":"Not rated"}</span>;
  const rating = value ?? 0;
  const choose = (event: React.MouseEvent<HTMLButtonElement>, star: number) => {
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    onChange?.(event.clientX - bounds.left < bounds.width / 2 ? star - 0.5 : star);
  };
  return (
    <span className={`stars ${compact ? "stars-compact" : ""} ${interactive ? "stars-interactive" : ""} ${rating === 6 ? "stars-legendary" : ""}`} aria-label={es ? (value === null ? "Sin calificar" : rating === 6 ? "6 estrellas legendarias" : rating+" de 5 estrellas") : rating === 6 ? "Legendary 6-star rating" : `${value ?? "No rating"} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const fill = Math.max(0, Math.min(1, rating - star + 1));
        const contents = <><span className="star-empty">★</span><span className="star-fill" style={{ width: `${fill * 100}%` }}>★</span></>;
        return interactive ? <button type="button" className="star" key={star} onClick={(event) => choose(event, star)} aria-label={es ? `Dar ${star-0.5} o ${star} estrellas` : `Set rating to ${star - 0.5} or ${star} stars`} title={es?"Mitad izquierda para media estrella · derecha para una estrella":"Left half = half star · right half = full star"}>{contents}</button> : <span className="star" key={star} aria-hidden="true">{contents}</span>;
      })}
      {interactive ? <button type="button" className="star legendary-star" onClick={(event) => { event.stopPropagation(); onChange?.(6); }} aria-label={es?"Otorgar 6 estrellas legendarias":"Award legendary 6-star rating"} title={es?"6 estrellas legendarias":"Legendary 6 stars"}><span className="star-fill">★</span></button> : rating === 6 ? <span className="star legendary-star" aria-hidden="true" title={es?"Sexta estrella legendaria":"Legendary sixth star"}><span className="star-fill">★</span></span> : null}
    </span>
  );
}

function FoodArt({ recipe, large = false }: { recipe: Recipe; large?: boolean }) {
  const {es} = useContext(Language);
  if (recipe.image) return <img className="food-photo" src={recipe.image} alt={recipe.imageAlt} />;
  const mark = recipe.title.replace(/^the /i, "").charAt(0);
  return <div className={`food-art hue-${recipeHue(recipe)} ${large ? "food-art-large" : ""}`} aria-label={es?`Sin foto de ${recipe.title}`:`${recipe.title} photo placeholder`}><span className="art-plate" /><span className="art-sun" /><span className="art-mark">{mark}</span><span className="art-leaf art-leaf-one" /><span className="art-leaf art-leaf-two" /></div>;
}

function RecipeCard({ recipe, meal, canEdit, onOpen, onEdit, onRate }: { recipe: Recipe; meal?: Meal; canEdit: boolean; onOpen: () => void; onEdit: () => void; onRate: (value: number) => void }) {
  const {es} = useContext(Language);
  return (
    <article className="recipe-card" onClick={onOpen} tabIndex={0} onKeyDown={(event) => event.key === "Enter" && onOpen()}>
      <div className="card-art-wrap"><FoodArt recipe={recipe} />{canEdit && <button className="card-edit" onClick={(event) => { event.stopPropagation(); onEdit(); }} aria-label={`${es?"Editar":"Edit"} ${recipe.title}`}>{es?"Editar":"Edit"}</button>}{meal && <span className="meal-label">{es?mx(meal):meal}</span>}</div>
      <div className="card-body"><div className="card-heading"><h3>{recipe.title}</h3><div className="card-stats"><StarRating value={recipe.rating} compact interactive={canEdit} onChange={canEdit ? onRate : undefined} /><span>{recipe.prepMinutes + recipe.cookMinutes} min</span></div></div><p>{recipe.summary}</p></div>
    </article>
  );
}

function SearchBar({ value, onChange, large = false, onFocusChange }: { value: string; onChange: (value: string) => void; large?: boolean; onFocusChange?: (focused: boolean) => void }) {
  const {es} = useContext(Language);
  return <form className={`search-bar ${large ? "search-bar-large" : ""}`} role="search" onSubmit={(event) => { event.preventDefault(); const input = event.currentTarget.elements.namedItem("recipe-search") as HTMLInputElement | null; input?.blur(); onFocusChange?.(false); }} onFocusCapture={() => onFocusChange?.(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onFocusChange?.(false); }}><span aria-hidden="true">⌕</span><input name="recipe-search" type="search" enterKeyHint="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={es?"Busca recetas, ingredientes, etiquetas…":"Search recipes, ingredients, tags…"} aria-label={es?"Buscar recetas":"Search recipes"} />{value && <button type="button" onClick={() => { onChange(""); onFocusChange?.(false); }} aria-label={es?"Borrar búsqueda":"Clear search"}>×</button>}</form>;
}

function describeChanges(before: Recipe, after: Recipe, es: boolean) {
  const changes: string[] = [];
  if (before.title !== after.title) changes.push(es ? `se cambió el título de “${before.title}” a “${after.title}”` : `renamed “${before.title}” to “${after.title}”`);
  if (before.rating !== after.rating) changes.push(es ? `calificación de ${before.rating ?? "sin calificar"} a ${after.rating ?? "sin calificar"}` : `changed rating from ${before.rating ?? "unrated"} to ${after.rating ?? "unrated"}`);
  const beforeIngredients = new Map(before.ingredients.map((ingredient) => [ingredient.item.toLowerCase(), ingredient.amount]));
  const afterIngredients = new Map(after.ingredients.map((ingredient) => [ingredient.item.toLowerCase(), ingredient.amount]));
  const added = [...afterIngredients.keys()].filter((item) => !beforeIngredients.has(item));
  const removed = [...beforeIngredients.keys()].filter((item) => !afterIngredients.has(item));
  const changed = [...afterIngredients.entries()].filter(([item, amount]) => beforeIngredients.has(item) && beforeIngredients.get(item) !== amount);
  if (removed.length) changes.push(es ? `se quitó ${removed.map(mx).join(", ")}` : `removed ${removed.slice(0, 3).join(", ")}`);
  if (added.length) changes.push(es ? `se agregó ${added.map(mx).join(", ")}` : `added ${added.slice(0, 3).join(", ")}`);
  changed.slice(0, 2).forEach(([item, amount]) => changes.push(es ? `${mx(item)} cambió de ${beforeIngredients.get(item)} a ${amount}` : `changed ${item} from ${beforeIngredients.get(item)} to ${amount}`));
  if (before.steps.join("\n") !== after.steps.join("\n")) changes.push(es?"se actualizó la preparación":"updated the method");
  if (before.tags.join(",") !== after.tags.join(",")) changes.push(es?"se actualizaron las etiquetas":"updated tags");
  return changes.length ? changes.join("; ") : es?"Se actualizaron los detalles de la receta":"Updated recipe details";
}

function parseIngredients(value: string) {
  let group = "";
  return value.split("\n").map((line) => line.trim()).filter(Boolean).flatMap((line) => {
    if (line.startsWith("#")) { group = line.replace(/^#+\s*/, "").trim(); return []; }
    const [amount = "", item = "", ...noteParts] = line.split("|").map((part) => part.trim());
    const note = noteParts.join(" | ").trim();
    return [{ amount, item, ...(note ? { note } : {}), ...(group ? { group } : {}) }];
  });
}

function formatIngredients(recipe: Recipe) {
  let previousGroup = "";
  const lines: string[] = [];
  recipe.ingredients.forEach((ingredient) => {
    if (ingredient.group && ingredient.group !== previousGroup) lines.push(`# ${ingredient.group}`);
    previousGroup = ingredient.group ?? "";
    lines.push(`${ingredient.amount} | ${ingredient.item}${ingredient.note ? ` | ${ingredient.note}` : ""}`);
  });
  return lines.join("\n");
}

function IngredientsList({ recipe }: { recipe: Recipe }) {
  return <ul className="ingredients-list">{recipe.ingredients.flatMap((ingredient, index) => {
    const previousGroup = index > 0 ? recipe.ingredients[index - 1].group ?? "" : "";
    const heading = ingredient.group && ingredient.group !== previousGroup ? <li className="ingredient-group" key={`group-${ingredient.group}-${index}`}>{ingredient.group}</li> : null;
    return [heading, <li key={`${ingredient.item}-${index}`}><b>{ingredient.amount}</b><span>{ingredient.item}{ingredient.note ? <small>{ingredient.note}</small> : null}</span></li>].filter(Boolean);
  })}</ul>;
}

function EquipmentList({ equipment }: { equipment: string[] }) {
  const {es} = useContext(Language);
  return <div className="equipment-block"><h4>{es?"Utensilios":"Equipment"}</h4><ul>{equipment.map((item) => <li key={item}>{item}</li>)}</ul></div>;
}

function parseLines(value: string) { return value.split("\n").map((line) => line.trim()).filter(Boolean); }

function RecipeEditor({ recipe, onClose, onProposeSave }: { recipe: Recipe; onClose: () => void; onProposeSave: (recipe: Recipe, suggestion: string) => void }) {
  const {es} = useContext(Language);
  const [draft, setDraft] = useState<Recipe>(() => JSON.parse(JSON.stringify(recipe)) as Recipe);
  const [tagText,setTagText] = useState(recipe.tags.join(", "));
  const [photoState, setPhotoState] = useState("");
  const [ingredientsText, setIngredientsText] = useState(() => formatIngredients(recipe));
  const [stepsText, setStepsText] = useState(() => recipe.steps.join("\n"));
  const patch = <K extends keyof Recipe>(key: K, value: Recipe[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const reviewSave = () => { const nextDraft = { ...draft, tags:tagText.split(",").map(t=>t.trim().toLowerCase()).filter(Boolean).map(t=>MEALS.find(m=>mx(m)===t)??t), ingredients: parseIngredients(ingredientsText), steps: parseLines(stepsText) }; onProposeSave(nextDraft, describeChanges(recipe, nextDraft, es)); };
  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    setPhotoState(es?"Subiendo foto…":"Uploading photo…");
    try { const form = new FormData(); form.append("photo", file); const response = await fetch(`/api/recipes/${encodeURIComponent(recipe.id)}/photo`, { method: "POST", body: form }); const result = await response.json() as { image?: string; error?: string }; if (!response.ok || !result.image) throw new Error(result.error || "Upload failed"); patch("image", result.image); setPhotoState(es?"Foto lista. Guarda la receta para conservarla.":"Photo ready — save the recipe to keep it."); }
    catch (error) { setPhotoState(es?"No se pudo subir la foto":error instanceof Error ? error.message : "Could not upload photo"); }
  };
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal editor-modal" role="dialog" aria-modal="true" aria-label={`${es?"Editar":"Edit"} ${recipe.title}`}>
        <div className="modal-top"><div><span className="eyebrow">{es?"Editor de recetas":"Recipe editor"}</span><h2>{es?"Editar receta":"Edit recipe"}</h2></div><button className="icon-button" onClick={onClose} aria-label={es?"Cerrar el editor":"Close editor"}>×</button></div>
        {es && <p>Estás editando el texto original de la receta.</p>}<div className="editor-grid">
          <label>{es?"Título":"Title"}<input value={draft.title} onChange={(event) => patch("title", event.target.value)} /></label>
          <div className="rating-field"><span>{es?"Calificación":"Rating"}</span><StarRating value={draft.rating} interactive onChange={(value) => patch("rating", value)} /><small>{es?"Pulsa la mitad izquierda para dar media estrella.":"Click a star’s left half for a half-star."}</small></div>
          <label className="span-two">{es?"Subtítulo":"Subtitle"}<textarea rows={2} value={draft.summary} onChange={(event) => patch("summary", event.target.value)} /></label>
          <label className="span-two photo-field">{es?"Foto de la receta":"Recipe photo"} <small>{es?"JPG, PNG o WebP · hasta 8 MB":"JPG, PNG, or WebP · up to 8 MB"}</small><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void uploadPhoto(event.target.files?.[0])} />{photoState && <em>{photoState}</em>}</label>
          <label className="span-two">{es?"Etiquetas":"Tags"} <small>{es?"separa con comas e incluye todas las comidas que correspondan":"comma-separated; include every applicable meal"}</small><input value={tagText} onChange={(event) => setTagText(event.target.value)} /></label>
          <label>{es?"Porciones":"Servings"}<input value={draft.servings} onChange={(event) => patch("servings", event.target.value)} /></label>
          <div className="time-fields"><label>{es?"Preparación":"Prep"}<input type="number" value={draft.prepMinutes} onChange={(event) => patch("prepMinutes", Number(event.target.value))} /></label><label>{es?"Cocción":"Cook"}<input type="number" value={draft.cookMinutes} onChange={(event) => patch("cookMinutes", Number(event.target.value))} /></label></div>
          <label className="span-two">{es?"Ingredientes":"Ingredients"} <small>{es?"usa # Grupo como subtítulo y luego cantidad | ingrediente | nota opcional":"use # Group name for a subheading; then amount | ingredient | optional note"}</small><textarea rows={9} value={ingredientsText} onChange={(event) => setIngredientsText(event.target.value)} /></label>
          <label className="span-two">{es?"Instrucciones":"Instructions"} <small>{es?"un paso por línea · en inglés, “Add flour” añade el resto y “Add 50% of the flour” calcula la mitad. Se restan las cantidades indicadas.":"one step per line · “Add flour” inserts the remaining amount · “Add 50% of the flour” calculates a share · explicit amounts are subtracted"}</small><textarea rows={10} value={stepsText} onChange={(event) => setStepsText(event.target.value)} /></label>
        </div>
        <div className="modal-actions"><button className="button-secondary" onClick={onClose}>{es?"Cancelar":"Cancel"}</button><button className="button-primary" onClick={reviewSave}>{es?"Revisar y guardar":"Review & save"}</button></div>
      </section>
    </div>
  );
}

function RevisionPrompt({ suggestion, onCancel, onSave }: { suggestion: string; onCancel: () => void; onSave: (note: string) => void }) {
  const {es} = useContext(Language);
  const [note, setNote] = useState(suggestion);
  return <div className="modal-backdrop modal-backdrop-top"><section className="revision-modal" role="dialog" aria-modal="true" aria-label={es?"Describe los cambios":"Describe recipe changes"}><span className="revision-icon">✓</span><h2>{es?"¿Qué cambió?":"What changed?"}</h2><p>{es?"Puedes ajustar este resumen de los cambios.":"I drafted this from the differences. Tweak it if you want."}</p><textarea autoFocus value={note} onChange={(event) => setNote(event.target.value)} rows={4} /><div className="modal-actions"><button className="button-secondary" onClick={onCancel}>{es?"Volver":"Back"}</button><button className="button-primary" onClick={() => onSave(note.trim() || (es?"Receta actualizada":"Updated recipe"))}>{es?"Guardar cambios":"Save revision"}</button></div></section></div>;
}

function spanishWaffles(source: Recipe): Recipe {
  const names: Record<string,string> = {
    flour: "harina de trigo", cornstarch: "fécula de maíz", salt: "sal", "baking soda": "bicarbonato de sodio",
    "egg yolks": "yemas de huevo", buttermilk: "suero de mantequilla (buttermilk)", "whole milk": "leche entera",
    "butter, melted": "mantequilla derretida", "vegetable oil": "aceite vegetal", "egg whites": "claras de huevo", sugar: "azúcar",
    "Dry Ingredients": "Ingredientes secos", "Wet Ingredients": "Ingredientes líquidos", "Whipped Egg Whites": "Claras batidas",
    breakfast: "desayuno", american: "estadounidense", "waffle iron": "waflera", sweet: "dulce", "kid friendly": "para niños"
  };
  const ingredients = source.ingredients.map(i => ({ ...i, item: names[i.item] ?? i.item, group: i.group && (names[i.group] ?? i.group),
    amount: i.amount.replace("cups","tazas").replace("cup","taza").replace("tsp",i.amount === "1 tsp" ? "cucharadita" : "cucharaditas").replace("tbsp",i.amount === "1 tbsp" ? "cucharada" : "cucharadas") }));
  const parts = ingredients.map(i => "[" + i.amount + "] " + (/^\d+$/.test(i.amount) ? "" : "de ") + i.item);
  return { ...source, title: "Waffles de Maddie", summary: "La receta del cuaderno familiar. Las claras batidas les dan a estos waffles de buttermilk una textura ligera y esponjosa.",
    imageAlt: "Waffles caseros dorados con fresas, azúcar glas y miel de maple", tags: source.tags.map(t => names[t] ?? t),
    ratingNote: "9/10 — Deliciosos y dulces, aunque no llenan mucho.", ingredients,
    notes: ["Rinde 10 waffles.", "Acompáñalos con huevos o salchichas para un desayuno más sustancioso."],
    steps: [
      "Cierne juntos " + parts.slice(0,3).join(", ") + " y " + parts[3] + ".",
      "Con un batidor de globo, mezcla " + parts.slice(4,8).join(", ") + " y " + parts[8] + ".",
      "Bate las " + parts[9] + " hasta que formen picos suaves. Agrega " + parts[10] + " y sigue batiendo hasta que las claras se vean brillantes.",
      "Mezcla los ingredientes líquidos con los secos usando el batidor. Incorpora las claras con movimientos envolventes para que no pierdan aire.",
      "Selecciona «Buttermilk» en la waflera y ajusta la temperatura al nivel 4. Vierte poca mezcla y cocina cada waffle hasta que quede dorado y crujiente."
    ],
    revisions: source.revisions.map(r => ({...r, summary: r.version === 1 ? "Se registraron la calificación de 9/10 y el comentario sobre qué tanto llenan." : r.version === 2 ? "Se recuperó la receta original del cuaderno familiar y se conservaron la calificación y los comentarios." : r.summary}))
  };
}

function localRecipe(r:Recipe) {
  if(r.id !== "waffles") return translate(r);
  const translated = spanishWaffles(r);
  return {...translated, steps:translated.steps.map(s=>s.replace(/[\[\]]/g,""))};
}
function RecipeDetail({ recipe: original, canEdit, onClose, onEdit, onRate, onShare }: { recipe: Recipe; canEdit: boolean; onClose: () => void; onEdit: () => void; onRate: (value: number) => void; onShare: () => void }) {
  const {es} = useContext(Language);
  const recipe = es ? localRecipe(original) : original;
  const renderedSteps = es ? spanishSteps(recipe.steps) : renderMethod(recipe);
  const methodSections = new Map(recipe.methodSections?.map((section) => [section.beforeStep, section.title]) ?? []);
  const backdropRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const resetScroll = () => backdropRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    resetScroll();
    const frame = requestAnimationFrame(resetScroll);
    const timer = window.setTimeout(resetScroll, 350);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); };
  }, [recipe.id]);
  return (
    <div ref={backdropRef} className="modal-backdrop recipe-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <article lang={es ? "es-MX" : "en"} className="modal recipe-modal bilingual-card" role="dialog" aria-modal="true" aria-label={recipe.title}>
        <aside className="detail-sidebar">
          <div className="language-mobile"><LanguageSwitch /></div><div className="detail-photo"><FoodArt recipe={recipe} large /></div>
        </aside>
        <div className="detail-main">
          <div className="detail-toolbar"><LanguageSwitch />{canEdit && <button className="button-primary" onClick={onEdit}>{es ? "Editar receta" : "Edit recipe"}</button>}<button className="button-secondary share-button" onClick={onShare}>{es ? "Compartir" : "Share"}</button><button className="icon-button" onClick={onClose} aria-label={es ? "Cerrar receta" : "Close recipe"}>×</button></div>
          <header className="detail-title"><div className="card-tags">{recipe.tags.map((tag) => <span key={tag}>{tag}</span>)}</div><h2>{recipe.title}</h2><p>{recipe.summary}</p><div className="detail-meta-row"><div className="detail-rating"><StarRating value={recipe.rating} interactive={canEdit} onChange={canEdit ? onRate : undefined} /><span>{recipe.ratingNote}</span></div><div className="detail-facts"><span><b>{recipe.prepMinutes} min</b> {es ? "preparación" : "prep"}</span><span><b>{recipe.cookMinutes} min</b> {es ? "cocción" : "cook"}</span><span><b>{recipe.servings}</b> {es ? "rendimiento" : "makes"}</span></div></div></header>
          <div className="recipe-content"><section><span className="eyebrow">{es ? "Antes de empezar" : "Mise en place"}</span><h3>{es ? "Ingredientes" : "Ingredients"}</h3><IngredientsList recipe={recipe} />{recipe.equipment?.length ? <EquipmentList equipment={recipe.equipment} /> : null}</section><section><span className="eyebrow">{es ? "En la cocina" : "At the stove"}</span><h3>{es ? "Preparación" : "Method"}</h3><ol className="steps-list">{renderedSteps.flatMap((step, index) => { const stepNumber = index + 1; const heading = methodSections.get(stepNumber); return [heading ? <li className="method-section" key={`section-${stepNumber}`}>{heading}</li> : null, <li key={stepNumber}><span>{stepNumber}</span><p>{step.map((part, partIndex) => part.quantity ? <strong className="method-amount" key={partIndex}>{part.text}</strong> : part.text)}</p></li>].filter(Boolean); })}</ol></section></div>
          {recipe.revisions.length > 0 && <section className="history"><span className="eyebrow">{es ? "Cambios" : "Change log"}</span><h3>{es ? "Historial de cambios" : "Revision history"}</h3>{(recipe.revisionOrder === "ascending" ? recipe.revisions : [...recipe.revisions].reverse()).map((revision) => <div key={revision.version}><b>{revision.label ?? `v${revision.version}`}</b><span>{revision.date}</span>{revision.notes ? <ul>{revision.notes.map((note) => <li key={note}>{note}</li>)}</ul> : <p>{revision.summary}</p>}</div>)}</section>}
          {recipe.makeAheadNote && <section className="make-ahead-note"><span className="eyebrow">{es?"Para mañana":"Tomorrow morning"}</span><h3>{es?"Preparación anticipada":"Make-ahead note"}</h3><p>{recipe.makeAheadNote}</p></section>}
        </div>
      </article>
    </div>
  );
}

export default function RecipeLibrary({ initialSpanish, initialRecipes, canEdit, authHref, authLabel }: { initialSpanish: boolean; initialRecipes: Recipe[]; canEdit: boolean; authHref: string; authLabel: string }) {
  const [es,setEs] = useState(initialSpanish);
  useEffect(() => {
    const sync = () => { try { const lang = localStorage.getItem("micks_lang"); if(lang==="es"||lang==="en") setEs(lang==="es"); } catch {} };
    sync(); window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  useLayoutEffect(()=>{document.documentElement.lang=es?"es-MX":"en-US";},[es]);
  const toggle = () => {
    const lang = es ? "en" : "es";
    setEs(!es);
    try { localStorage.setItem("micks_lang",lang); } catch {}
    try { document.cookie = "micks_lang="+lang+"; Path=/; Max-Age=31536000; SameSite=Lax; Secure"; } catch {}
  };
  const label = (s:string)=>es?mx(s):s;
  const [recipes, setRecipes] = useState(initialRecipes); const [activeTab, setActiveTab] = useState<Tab>("home"); const [query, setQuery] = useState(""); const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [mealPlan, setMealPlan] = useState(() => buildMealPlan(initialRecipes, false)); const [selected, setSelected] = useState<Recipe | null>(null); const [editing, setEditing] = useState<Recipe | null>(null); const [pendingSave, setPendingSave] = useState<{ recipe: Recipe; suggestion: string } | null>(null); const [toast, setToast] = useState(""); const [homeSearchFocused, setHomeSearchFocused] = useState(false);
  useEffect(() => { fetch("/api/recipes").then(async (response) => { if (!response.ok) throw new Error("Could not load saved recipes"); return response.json() as Promise<{ recipes: Recipe[] }>; }).then((result) => { setRecipes(result.recipes); setMealPlan(buildMealPlan(result.recipes)); }).catch(() => setMealPlan(buildMealPlan(initialRecipes))); }, [initialRecipes]);
  useEffect(() => {
    const syncRecipeFromUrl = () => {
      const recipeId = new URL(window.location.href).searchParams.get("recipe");
      setSelected(recipeId ? recipes.find((recipe) => recipe.id === recipeId) ?? null : null);
      setEditing(null);
    };
    syncRecipeFromUrl();
    window.addEventListener("popstate", syncRecipeFromUrl);
    return () => window.removeEventListener("popstate", syncRecipeFromUrl);
  }, [recipes]);
  const index = useMemo(()=>new Map(recipes.map(r=>[r.id,normalize(searchable(r)+" "+searchable(localRecipe(r)))])),[recipes]);
  const visible = useMemo(() => { const normalized = normalize(query.trim()); return recipes.filter((recipe) => (activeTab === "home" || recipe.tags.includes(activeTab)) && (!tagFilter || recipe.tags.includes(tagFilter)) && (!normalized || index.get(recipe.id)?.includes(normalized))).sort((left, right) => (right.rating ?? -1) - (left.rating ?? -1) || label(left.title).localeCompare(label(right.title),es?"es":"en")); }, [recipes, activeTab, query, tagFilter, index, es]);
  const availableTags = useMemo(() => Array.from(new Set(recipes.filter((recipe) => activeTab === "home" || recipe.tags.includes(activeTab)).flatMap((recipe) => recipe.tags).filter((tag) => !TABS.includes(tag as Tab)))).sort((a,b)=>label(a).localeCompare(label(b),es?"es":"en")), [recipes, activeTab, es]);
  const selectTab = (tab: Tab) => { setActiveTab(tab); setQuery(""); setTagFilter(null); setHomeSearchFocused(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const updateRecipeEverywhere = (saved: Recipe) => { setRecipes((current) => current.some((recipe) => recipe.id === saved.id) ? current.map((recipe) => recipe.id === saved.id ? saved : recipe) : [...current, saved]); setSelected((current) => current?.id === saved.id ? saved : current); setMealPlan((current) => current.map((item) => item.recipe.id === saved.id ? { ...item, recipe: saved } : item)); };
  const persistRecipe = async (saved: Recipe) => { const response = await fetch("/api/recipes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(saved) }); const result = await response.json() as { recipe?: Recipe; error?: string }; if (!response.ok) throw new Error(result.error || "Save failed"); updateRecipeEverywhere(saved); };
  const rateRecipe = async (recipe: Recipe, rating: number) => {
    const original = recipes.find((candidate) => candidate.id === recipe.id) ?? recipe;
    if (original.rating === rating) return;
    const version = Math.max(0, ...original.revisions.map((revision) => revision.version)) + 1;
    const saved: Recipe = { ...original, rating, ratingVersion: (original.ratingVersion ?? 0) + 1, revisions: [...original.revisions, { version, date: new Date().toISOString().slice(0, 10), summary: `Changed rating from ${original.rating ?? "unrated"} to ${rating} stars.` }] };
    try { await persistRecipe(saved); setToast(es?`${mx(saved.title)} · ${rating} estrellas`:`Rated ${saved.title} ${rating} stars`); window.setTimeout(() => setToast(""), 2600); }
    catch (error) { setToast(es?"No se pudieron guardar los cambios":error instanceof Error ? error.message : "Could not save rating"); window.setTimeout(() => setToast(""), 4200); }
  };
  const completeSave = async (note: string) => {
    if (!pendingSave) return;
    const original = recipes.find((recipe) => recipe.id === pendingSave.recipe.id);
    const version = Math.max(0, ...(original?.revisions.map((revision) => revision.version) ?? [0])) + 1;
    const ratingChanged = original?.rating !== pendingSave.recipe.rating;
    const saved: Recipe = { ...pendingSave.recipe, ratingVersion: ratingChanged ? (original?.ratingVersion ?? 0) + 1 : original?.ratingVersion, revisions: [...(original?.revisions ?? []), { version, date: new Date().toISOString().slice(0, 10), summary: note }] };
    try { await persistRecipe(saved); setEditing(null); setPendingSave(null); setToast(es?`Se guardó ${mx(saved.title)} · versión ${version}`:`Saved ${saved.title} · revision ${version}`); window.setTimeout(() => setToast(""), 3200); }
    catch (error) { setToast(es?"No se pudieron guardar los cambios":error instanceof Error ? error.message : "Could not save recipe"); window.setTimeout(() => setToast(""), 4200); }
  };
  const recipeLink = (recipe: Recipe) => { const url = new URL(window.location.href); url.searchParams.set("recipe", recipe.id); return url; };
  const openRecipe = (recipe: Recipe) => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setHomeSearchFocused(false); window.history.pushState({ ...window.history.state, micksRecipe: true }, "", recipeLink(recipe)); setSelected(recipe); };
  const closeRecipe = () => { setSelected(null); const url = new URL(window.location.href); url.searchParams.delete("recipe"); window.history.replaceState({ ...window.history.state, micksRecipe: false }, "", url); };
  const shareRecipe = async (recipe: Recipe) => {
    const url = recipeLink(recipe).toString();
    if (navigator.share) {
      try { await navigator.share({ title: recipe.title, text: recipe.summary || "A recipe from Mick’s Breakfast Spot", url }); return; }
      catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); setToast(es?"Enlace copiado":"Recipe link copied"); }
    catch { setToast(es?"El enlace está en la barra de direcciones":"The recipe link is ready in your address bar"); }
    window.setTimeout(() => setToast(""), 2600);
  };
  const card = (recipe: Recipe, meal?: Meal) => <RecipeCard key={`${meal ?? "library"}-${recipe.id}`} recipe={es ? localRecipe(recipe) : recipe} meal={meal} canEdit={canEdit} onOpen={() => openRecipe(recipe)} onEdit={() => canEdit && setEditing(recipe)} onRate={(value) => canEdit && void rateRecipe(recipe, value)} />;
  const compactHomeSearch = homeSearchFocused || Boolean(query.trim());
  const mobileSearchActive = homeSearchFocused || Boolean(query.trim());
  const mobileSearchHasQuery = Boolean(query.trim());
  return (
    <Language.Provider value={{es,toggle}}><main lang={es?"es-MX":"en-US"} className={`${mobileSearchActive ? "mobile-search-active" : ""} ${mobileSearchHasQuery ? "mobile-search-has-query" : ""}`}>
      <header className="site-header"><button className="brand" onClick={() => selectTab("home")}><span className="brand-mark">M</span><span><b>Mick’s</b><small>Breakfast Spot</small></span></button><nav aria-label={es?"Categorías de recetas":"Recipe categories"}>{TABS.map((tab) => <button className={activeTab === tab ? "active" : ""} onClick={() => selectTab(tab)} key={tab}>{label(tab)}</button>)}</nav><div className="owner-actions"><LanguageSwitch /><a className={`owner-access ${canEdit ? "owner-active" : ""}`} href={authHref}>{label(authLabel)}</a>{canEdit && <button className="add-button" onClick={() => setEditing({ ...initialRecipes[0], id: `recipe-${Date.now()}`, title: es?"Nueva receta":"New recipe", summary: "", rating: null, ratingNote: "", notes: [], tags: [activeTab === "home" ? "dinner" : activeTab], ingredients: [], steps: [], revisions: [] })}>{es?"+ Agregar receta":"+ Add recipe"}</button>}</div></header>
      {activeTab === "home" ? <><section className={`hero ${compactHomeSearch ? "hero-searching" : ""}`}><div className="hero-pattern"><span className="hero-arch arch-one" /><span className="hero-arch arch-two" /><span className="hero-tile tile-one" /><span className="hero-tile tile-two" /><span className="hero-vase"><i /><b /><em /></span></div><div className="hero-content"><span className="eyebrow">{es?"Recetas que vale la pena repetir":"The recipes worth making again"}</span><h1>Mick’s Breakfast Spot</h1><p>{es?"De la cocina de Bri y Brian a la tuya":"From Bri & Brian’s kitchen to yours"}</p><SearchBar value={query} onChange={setQuery} onFocusChange={setHomeSearchFocused} large /></div></section><section className={`page-section featured-section ${compactHomeSearch ? "search-results-section" : ""}`}><div className="section-heading"><div><span className="eyebrow">{es?"Del recetario":"From the recipe box"}</span>{!query && <h2>{es?"Menú del día":"Meal Planner"}</h2>}</div>{!query && <button className="text-button" onClick={() => setMealPlan(buildMealPlan(recipes))}>{es?"Otro menú ↻":"Plan another day ↻"}</button>}</div><div className={query ? "recipe-grid" : "meal-plan-grid"}>{query ? visible.map((recipe) => card(recipe)) : mealPlan.map((item) => card(item.recipe, item.meal))}</div>{query && visible.length === 0 && <div className="empty-state"><b>{es?"No se encontró ninguna receta.":"No recipe found."}</b><span>{es?"Prueba con un ingrediente, una cocina, una técnica o un subtítulo.":"Try an ingredient, cuisine, technique, or subtitle."}</span></div>}</section></> : <section className="page-section library-page"><div className="library-heading"><div><span className="eyebrow">{es?"El recetario":"The recipe box"}</span><h1>{label(activeTab)}</h1><p>{visible.length} {es?"receta":"recipe"}{visible.length === 1 ? "" : "s"} · {es?"busca en ingredientes, pasos, etiquetas y subtítulos":"search every ingredient, step, tag, and subtitle"}</p></div><SearchBar value={query} onChange={setQuery} onFocusChange={setHomeSearchFocused} /></div><div className="tag-rail"><button className={!tagFilter ? "active" : ""} onClick={() => setTagFilter(null)}>{es?"todas":"all"}</button>{availableTags.map((tag) => <button className={tagFilter === tag ? "active" : ""} onClick={() => setTagFilter(tagFilter === tag ? null : tag)} key={tag}>{label(tag)}</button>)}</div><div className="sort-line"><span>{es?"Mejor calificadas primero":"Highest rated first"}</span><i /></div><div className="recipe-grid">{visible.map((recipe) => card(recipe))}</div>{visible.length === 0 && <div className="empty-state"><b>{es?"No hay coincidencias.":"No recipes match."}</b><span>{es?"Quita un filtro o prueba otra búsqueda.":"Clear a filter or search for something else."}</span></div>}</section>}
      <footer><span className="brand-mark">M</span><p><b>Mick’s Breakfast Spot</b><br />{es?"Para las recetas que merecen repetirse.":"Made for recipes that have earned another round."}</p><span>{recipes.length} {es?"recetas y contando":"recipes and counting"}</span></footer>
      {selected && !editing && <RecipeDetail recipe={selected} canEdit={canEdit} onClose={closeRecipe} onEdit={() => canEdit && setEditing(selected)} onRate={(value) => canEdit && void rateRecipe(selected, value)} onShare={() => void shareRecipe(es ? localRecipe(selected) : selected)} />}{canEdit && editing && <RecipeEditor recipe={editing} onClose={() => setEditing(null)} onProposeSave={(recipe, suggestion) => setPendingSave({ recipe, suggestion })} />}{canEdit && pendingSave && <RevisionPrompt suggestion={pendingSave.suggestion} onCancel={() => setPendingSave(null)} onSave={(note) => void completeSave(note)} />}{toast && <div className="save-toast" role="status">{toast}</div>}
    </main></Language.Provider>
  );
}
