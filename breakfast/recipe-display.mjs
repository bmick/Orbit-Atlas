// Store legacy scores privately. Remove score fields and score-only history from public recipes.
function clean(text) {
 return text
  .replace(/^Imported with the user's [\d.–-]+\/\d+ rating\.$/i, 'Imported from the family recipe collection.')
  .replace(/\s*,?\s+and its [\d.]+\/\d+ rating(?=\.)/gi, '')
  .replace(/\s*; retained the [\d.]+\/\d+ rating(?=\.)/gi, '')
  .replace(/\s+while retaining (?:its prior|the) rating and feedback(?=\.)/gi, '')
  .replace(/\s+while retaining the rating and /gi, ' and retained the ')
  .replace(/, retaining the rating(?=\.)/gi, '')
  .replace(/\s*(?:;|,)\s*(?:rated [\d.]+\/\d+|official rating still needed)(?=\.)/gi, '')
  .replace(/\s+and added [^;]+? [\d.]+\/\d+ rating(?=\.)/gi, '')
  .replace(/\s+with the user's [\d.]+\/\d+ rating(?=\.)/gi, '')
  .replace(/\s*; the family rating is retained(?=\.)/gi, '')
  .replace(/\s*The retained [\d.]+\/\d+ feedback came from that earlier variation\./gi, '')
  .replace(/\bRated [\d.]+\/\d+ as cooked\b/gi, 'Tested')
  .replace(/\bthe user's [\d.]+\/\d+ /gi, 'the ')
  .replace(/\bthe [\d.]+\/\d+ review\b/gi, 'testing')
  .replace(/\bin response to the [\d.]+\/\d+ tasting note\b/gi, 'after testing')
  .replace(/\bwith the rating and\b/gi, 'with')
  .replace(/\bwith the user's\b/gi, 'with')
  .replace(/\brating and\b/gi, '')
  .replace(/\bwith the ganache-center rating\b/gi, 'the ganache-center version')
  .replace(/\bwith (fillingness|repetition|difficulty|healthy-side) note\b/gi, 'with a $1 note')
  .replace(/\b(?:the )?10\/10(?=\s)/gi, match=>match.toLowerCase().startsWith('the')?'the ':'')
  .replace(/^10\/10\s+/,'')

  .replace(/ {2,}/g,' ').trim();
}
const pureRating = s => /^Changed rating from .* to .* stars\.$/i.test(s);
export function publicRecipe(value){
 const {rating,ratingNote,ratingVersion,...recipe}=value;
 return {...recipe,tags:mealTags(recipe),title:clean(recipe.title).replace(/^the /,'The '),summary:clean(recipe.summary),notes:recipe.notes.map(clean),
 revisions:recipe.revisions.filter(v=>!pureRating(v.summary)).map(v=>({...v,summary:clean(v.summary),...(v.notes?{notes:v.notes.map(clean)}:{})}))};
}

const meals = ['breakfast', 'dinner', 'lunch', 'dessert'];
function mealTags({id, tags}) {
 const other = tags.filter(tag => !meals.includes(tag) && tag !== 'drinks');
 // The original Paloma was seeded as dinner in existing databases.
 if (id === 'grapefruit-paloma' || tags.includes('drinks')) return ['drinks', ...other];
 let meal = meals.find(tag => tags.includes(tag)) ?? 'dinner';
 if (tags.includes('juice') || /-quiches?$/.test(id)) meal = 'breakfast';
 else if (id.endsWith('-bread') || (tags.includes('bread') && tags.includes('baking'))) meal = 'dessert';
 else if (id.endsWith('-tacos')) meal = 'dinner';
 else if (id === 'pig-mac' || (tags.includes('lunch') && (tags.includes('sandwich') || id === 'micks-cheeseburgers'))) meal = 'lunch';
 return [meal, ...other];
}
