import type { Recipe } from "./types";

export type Multiplier = 0.5 | 1 | 2 | 4;
const number = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])`;
const range = String.raw`${number}(?:\s*[–-]\s*${number})?`;
const fractions: Record<string, number> = {"¼":.25,"½":.5,"¾":.75,"⅓":1/3,"⅔":2/3,"⅛":.125,"⅜":.375,"⅝":.625,"⅞":.875};
function value(s: string):number {
  if (s in fractions) return fractions[s];
  if (s.includes(" ")) return s.split(/\s+/).reduce((n,p)=>n+value(p),0);
  if (s.includes("/")) {const [a,b]=s.split("/").map(Number);return a/b;}
  return Number(s);
}
function pretty(n:number):string {
  const whole=Math.floor(n+1e-9);
  const remainder=n-whole;
  if(Math.abs(remainder)<1e-7)return String(whole);
  for(const d of [2,3,4,6,8,12,16,24,32,48]) {
    const a=Math.round(remainder*d);
    if(a>0&&a<d&&Math.abs(remainder-a/d)<1e-7)return (whole?whole+" ":"")+a+"/"+d;
  }
  return String(Number(n.toFixed(2)));
}
function multiply(raw:string,m:Multiplier):string {
  return raw.split(/\s*[–-]\s*/).map(n=>pretty(value(n)*m)).join("–");
}
const unitPairs: [string,string][] = [["cup","cups"],["taza","tazas"],["cucharada","cucharadas"],["cucharadita","cucharaditas"],["clove","cloves"],["diente","dientes"],["stick","sticks"],["barra","barras"],["can","cans"],["lata","latas"],["box","boxes"],["caja","cajas"],["packet","packets"],["sobre","sobres"],["package","packages"],["paquete","paquetes"],["roll","rolls"],["rollo","rollos"],["slice","slices"],["rebanada","rebanadas"],["glass","glasses"],["vaso","vasos"],["waffle","waffles"],["pancake","pancakes"],["hot cake","hot cakes"],["loaf","loaves"],["pan","panes"],["panqué","panqués"],["rosca","roscas"],["sandwich","sandwiches"],["sándwich","sándwiches"],["mini quiche","mini quiches"],["Bundt cake","Bundt cakes"],["pie","pies"],["pay","payes"],["egg","eggs"],["person","people"],["persona","personas"],["huevo","huevos"],["apple","apples"],["manzana","manzanas"],["onion","onions"],["cebolla","cebollas"],["pepino","pepinos"],["cucumber","cucumbers"],["carrot","carrots"],["zanahoria","zanahorias"],["potato","potatoes"],["papa","papas"],["tomato","tomatoes"],["jitomate","jitomates"],["sprig","sprigs"],["ramita","ramitas"],["lime","limes"],["limón","limones"],["disco","discos"],["pimiento","pimientos"],["avocado","avocados"],["aguacate","aguacates"],["calabacita","calabacitas"],["half","halves"],["mitad","mitades"]];
function adjustUnit(text:string,scaled:string) {
  const plural=value(scaled.split("–").at(-1)!)>1;
  return text.replace(/^\s*(?:de\s+)?([\p{L}]+(?: (?:cakes?|quiches?))?)(?![\p{L}])/u,(whole,word)=>{
    const pair=unitPairs.find(p=>p.some(form=>form.toLowerCase()===word.toLowerCase()));
    return pair?whole.slice(0,whole.length-word.length)+pair[plural?1:0]:whole;
  });
}
export function scaleAmount(text:string,m:Multiplier):string {
  if(m===1||!text)return text;
  const piece=text.match(/^1 trozo de (.+) (pulgadas?)$/);
  if(piece){const n=multiply(piece[1],m);return "1 trozo de "+n+" "+(value(n)>1?"pulgadas":"pulgada");}
  // A package size is not a second total; an equivalent weight in parentheses is.
  const pattern=new RegExp(String.raw`(?<![\d/])${range}`,"g");
  let out="",cursor=0;
  for(const match of text.matchAll(pattern)){
    const start=match.index!,end=start+match[0].length;
    if(start>cursor)out+=text.slice(cursor,start);
    const prefix=text.slice(0,start);
    if(/(?:can|lata|box|caja|package|paquete)\s*\([^)]*$/i.test(prefix))out+=match[0];
    else out+=multiply(match[0],m);
    cursor=end;
  }
  out+=text.slice(cursor);
  return out.replace(/(\d+ \d+\/\d+) (g|ml)\b/g,(_,n,u)=>Number(value(n).toFixed(2))+" "+u).replace(new RegExp(String.raw`^((?:hasta |up to )?${range})(\s+(?:de\s+)?[\p{L}]+(?: (?:cakes?|quiches?))?)(?![\p{L}])`,"u"),(_,n,u)=>n+adjustUnit(u,n.replace(/^(hasta |up to )/,"")));
}
export function scaleYield(text:string,m:Multiplier):string {
  if(m===1)return text;
  if(text==="2 small loaves")return pretty(2*m)+" small "+(2*m>1?"loaves":"loaf");
  if(text==="2 panes pequeños")return pretty(2*m)+" "+(2*m>1?"panes pequeños":"pan pequeño");
  if(text==="1 six-inch mini pie")return pretty(m)+" six-inch mini "+(m>1?"pies":"pie");
  if(text==="1 pay de 6 pulgadas")return pretty(m)+" "+(m>1?"payes":"pay")+" de 6 pulgadas";
  if(text==="2 loaves or 1 Bundt cake")return pretty(2*m)+" "+(2*m>1?"loaves":"loaf")+" or "+pretty(m)+" Bundt "+(m>1?"cakes":"cake");
  return text.replace(new RegExp(String.raw`(?<![\d/])(${range})(?![\d/]|\s*(?:-inch|pulgadas?))(?=\s|$)`,"g"),n=>multiply(n,m))
    .replace(new RegExp(String.raw`(${range})(\s+[\p{L}]+(?: (?:cakes?|quiches?))?)(?![\p{L}])`,"gu"),(_,n,u)=>n+adjustUnit(u,n));
}

// Appliance setpoints are rounded to tens. Precision and minimum internal temperatures
// must not be rounded down; whole-degree internal targets round upwards.
export function celsius(text:string):string {
  const convert=(f:number,precise:boolean)=>precise?Math.ceil((f-32)*5/9):Math.round((f-32)*5/90)*10;
  // Use Fahrenheit as the source of truth when a dual-unit temperature is given.
  text=text.replace(/\d+(?:\.\d+)?\s*°C\s*\(\s*(\d+(?:\.\d+)?)\s*°F\s*\)/gi,"$1°F")
    .replace(/(\d+(?:\.\d+)?\s*°F)\s*\(\s*\d+(?:\.\d+)?\s*°C\s*\)/gi,"$1");
  return text.replace(/(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*°\s*F\b/gi,(match,a,b,offset,full)=>{
    const before=full.slice(Math.max(0,offset-100),offset).split(/[.;!?]/).at(-1)??"";
    const after=full.slice(offset+match.length,offset+match.length+24);
    const precise=Number(a)<150||/centro|parte más gruesa|alcancen?|alcanzar|llegue|intern[ao]|sous.vide|thickest|internal|register|reach/i.test(before)||/por dentro|inside|intern[ao]/i.test(after);
    const lo=convert(+a,precise),hi=b?convert(+b,precise):lo;
    return lo===hi?lo+"°C":lo+"–"+hi+"°C";
  });
}
const wordNumbers:Record<string,string>={one:"1",two:"2",three:"3",four:"4",five:"5",six:"6",twelve:"12",sixteen:"16",uno:"1",una:"1",dos:"2",tres:"3",cuatro:"4",cinco:"5",seis:"6",dieciséis:"16"};
// The known fixed portion sizes and pan dimensions must be multiplied by making
// more portions, never by changing the size of an individual pancake or sandwich.
const perPortion = new Set(["micks-pancakes:7","micks-pancakes:10","apple-carrot-pancakes:3","breakfast-sandwich:4"]);
export function scaleStep(text:string,m:Multiplier,id:string,index:number,es:boolean):string {
  if(m===1||perPortion.has(id+":"+index))return text;
  if(id==="micks-pancakes"){
    if(index===1)text=es?text.replace("el huevo o los huevos","1 huevo") : text.replace("the egg(s)","1 egg");
    if(index===2)text=es?text.replace("el buttermilk","1 taza de buttermilk"):text.replace("buttermilk","1 cup buttermilk");
    if(index===3)text=es?text.replace("la mantequilla derretida","2 cucharadas de mantequilla derretida"):text.replace("melted butter","2 tbsp melted butter");
    if(index===4)text=es?text.replace("todos los ingredientes secos","1 taza de harina, 1 cucharada de azúcar, 1/2 cucharadita de sal y 1 1/2 cucharaditas de bicarbonato"):text.replace("all dry ingredients","1 cup flour, 1 tbsp sugar, 1/2 tsp salt and 1 1/2 tsp baking soda");
  }
  if(id==="pig-mac"){
    if(index===0)text=es?text.replace("el cerdo","1 paquete de cerdo"):text.replace("the pulled pork","1 package pulled pork");
    if(index===1)text=es?text.replace("los macarrones","1 caja de macarrones"):text.replace("the mac and cheese","1 box mac and cheese");
    if(index===2&&!es)text=text.replace("the mayonnaise, apple cider vinegar, sugar","1/2 cup mayonnaise, 1 tbsp apple cider vinegar, 1 tbsp sugar").replace("the coleslaw mix","3 cups coleslaw mix");
    if(index===3&&!es)text=text.replace("the buns","4 buns");
  }
  if(id==="korean-fried-chicken"&&index===0&&!es)text=text.replace("chicken thighs in buttermilk","2 lb chicken thighs in 1 cup buttermilk");
  if(id==="micks-rolls"&&index===4)text=text.replace("1 cup at a time","a cup at a time");
  if(id==="mini-quiches"&&index===4&&es)text=text.replace("la taza de tocino","1 taza de tocino");
  if(id==="smoked-honey-roasted-peaches"&&index===4&&es)text=text.replace("la cucharada restante","1 cucharada restante");
  if(id==="breakfast-sandwich"&&index===3&&es)text=text.replace("la cucharada restante","1 cucharada restante");
  if(id==="chicken-tikka-masala"&&index===1&&es)text=text.replace("la cucharada restante","1 cucharada restante");
  if(id==="chicken-shawarma")text=text.replace(/half a lemon|half-lemon|medio limón(?: amarillo)?/gi,w=>w.toLowerCase().includes("limón")?"1/2 limón amarillo":"1/2 lemon");
  if(id==="quesabirria-tacos")text=text.replace(/half the onion|mitad de la cebolla/gi,w=>w.includes("cebolla")?"1/2 cebolla":"1/2 onion");
  // Convert spelled-out batch counts only for phrases known to describe batch totals.
  text=text.replace(/\b(one|two|four|sixteen|dos|cuatro|dieciséis|uno)\b(?=\s+(?:standard Bundt pan|(?:(?:8 1\/2|8½)\s*[×x])|15-oz can|(?:6-oz )?ramekins|tins\b|moldes\b|(?:3\.8-inch )?circles\b|de rosca estándar))/gi,w=>wordNumbers[w.toLowerCase()]??w);
  const matches=[...text.matchAll(new RegExp(String.raw`(?<![\d/\p{L}])(${range})(?![\d/\p{L}])`,"gu"))];
  let out="",cursor=0;
  for(const match of matches){
    const start=match.index!,raw=match[0],end=start+raw.length;
    const before=text.slice(0,start),after=text.slice(end);
    const last=before.slice(-65),next=after.slice(0,65);
    const fixed= /^\s*(?:°|%|[”″"]|(?:-|\s+)(?:inches?|inch|pulgadas?|cm|mm)\b|de pulgada|[×x]\s*\d|(?:minutes?|mins?|seconds?|hours?|days?|weeks?|minutos?|segundos?|horas?|días?|semanas?)\b)/i.test(next)
      || /(?:\d\s*[×x]\s*|(?:heat setting|nivel|setting|level)\s*|\b(?:oven to|horno a|oven at)\s*|\b(?:for|during|after|about|durante|por|unos?|hasta|entre)\s+\d+(?:\s*\/\s*\d+)?\s+(?:a|y|to|and)\s*)$/i.test(last)
      || /^\s*(?:a|y|to|and)\s+\d+(?:\s+\d+\/\d+)?\s+(?:minutos?|segundos?|horas?|minutes?|seconds?|hours?)\b/i.test(next)
      || /(?:de|from)\s*$/i.test(last)&&/^\s*$/i.test(next)&&/minut|second|segund|hour|hora/i.test(text)
      || /^\s*(?:(?:cups?|tazas?|tbsp|tsp|cucharadas?|cucharaditas?)\s+)?(?:at a time|a la vez|per |por (?:cada|pieza|molde|lado|hot cake)|each)/i.test(next)&&!/each/i.test(next)
      || id==="lava-cakes"&&index===3&&/^\s*(?:porción|frozen ganache nugget)/i.test(next)
      || id==="banana-bread"&&index===5&&/a partir (?:de los|de|del)\s*$/i.test(last)
      || id==="mini-quiches"&&index===1&&/^\s*3\.8-inch/.test(next)
      || /^\s*(?:-oz|-ounce)\b/i.test(next)
      || /\b(?:can|lata|balls?|bolas?|moldes individuales)\s+(?:[^.,;]{0,24}\s)?(?:de|of)\s*$/i.test(last)&&/^\s*oz\b/i.test(next)
      || /(?:a (?:cup|taza) of coffee|a la vez)/i.test(last)
      || /\b(?:each|cada)\s*[^.;,]{0,32}$/i.test(last)&&/^\s*(?:cheese slice|egg|hash brown|rebanada|huevo|tortita)\b/i.test(next)
      || id==="micks-cheeseburgers"&&index===3&&/^\s*of the\b/i.test(next)
      || id==="banana-bread"&&index===5&&/checking from\s*$/i.test(last)
      || id==="archies-pumpkin-bread"&&index===6&&/^\s*para la rosca/i.test(next)
      || id==="mini-quiches"&&index===1&&/^\s*3\.8-inch/.test(next);
    // Ginger and cinnamon are measured by the length of the piece, not the size
    // of the individual pieces being cut in the other recipes.
    const measuredLength=(id==="green-juice"&&index===1||id==="beet-juice"&&index===1||id==="indian-rice"&&index===1)&&/^\s*(?:-inch|inch|pulgadas?|cm)\b/i.test(next);
    const scaled=fixed&&!measuredLength?raw:multiply(raw,m);
    out+=text.slice(cursor,start)+scaled;
    cursor=end;
  }
  out+=text.slice(cursor);
  return out.replace(/\beggs (yolks?|whites?)\b/g,"egg $1").replace(new RegExp(String.raw`(${range})(\s+(?:de\s+)?(?:cups?|tazas?|cucharadas?|cucharaditas?|cloves?|dientes?|rolls?|rollos?|latas?|cans?|eggs?|huevos?|apples?|manzanas?|onions?|cebollas?|cucumbers?|pepinos?|carrots?|zanahorias?|potatoes|potato|papas?|sticks?|barras?|packets?|sobres?|sprigs?|ramitas?|jitomates?|tomatoes|tomato|limones|limón|limes?|discos?|pimientos?|aguacates?|avocados?|calabacitas?)\b)`,"gu"),(_,n,u)=>n+adjustUnit(u,n)).replace(/\beggs (yolks?|whites?)\b/g,"egg $1").replace(/\b1 egg (yolks|whites)\b/g,(_,w)=>"1 egg "+w.slice(0,-1));
}
export function scaledRecipe(recipe:Recipe,m:Multiplier,es:boolean):Recipe {
  const temperature=(s:string)=>es?celsius(s):s;
  return {...recipe,servings:scaleYield(recipe.servings,m),
    notes:recipe.notes.map(temperature),
    summary:temperature(recipe.summary),
    makeAheadNote:recipe.makeAheadNote&&temperature(recipe.makeAheadNote),
    ingredients:recipe.ingredients.map(i=>({...i,amount:scaleAmount(i.amount,m),note:i.note&&temperature(i.note),
      // Keep descriptive dimensions fixed but scale alternate batch weights.
      item:recipe.id==="banana-bread"?i.item.replace("650 g",String(650*m)+" g").replace(/2 1\/2 (cups|tazas)/,(_,u)=>pretty(2.5*m)+" "+u):i.item})),
    steps:recipe.steps.map((s,i)=>temperature(scaleStep(s,m,recipe.id,i,es)))};
}
