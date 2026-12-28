import {readFileSync} from 'node:fs';
import {publicRecipe} from './recipe-display.mjs';
const file=path=>readFileSync(new URL(path,import.meta.url));
async function seed(db){
 await db.query('CREATE TABLE IF NOT EXISTS breakfast_recipes(id TEXT PRIMARY KEY,data TEXT NOT NULL,position BIGSERIAL)');
 await db.query('ALTER TABLE breakfast_recipes ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE');
 await db.query('CREATE TABLE IF NOT EXISTS breakfast_photos(id TEXT PRIMARY KEY,mime TEXT,bytes BYTEA)');
 const rows=JSON.parse(file('./recipes.json'));
 await db.query('INSERT INTO breakfast_recipes(id,data) SELECT * FROM unnest($1::text[],$2::text[]) ON CONFLICT(id) DO NOTHING',[rows.map(r=>r.id),rows.map(r=>JSON.stringify(r))]);
 // Versioned additions to the family cookbook. Keep the database authoritative
 // and apply a revision only to its expected predecessor, never to later edits.
 const additions=JSON.parse(file('./recipe-additions.json'));
 for(const r of additions.newRecipes){
  await db.query('INSERT INTO breakfast_recipes(id,data) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',[r.id,JSON.stringify(r)]);
 }
 for(const {id,previousSummary,patch,revision} of additions.updates){
  await db.query(`UPDATE breakfast_recipes SET data=((data::jsonb || $2::jsonb) || jsonb_build_object('revisions',COALESCE(data::jsonb->'revisions','[]'::jsonb) || $3::jsonb))::text
   WHERE id=$1 AND NOT archived AND data::jsonb->>'summary'=$4
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(data::jsonb->'revisions','[]'::jsonb)) AS r WHERE (r->>'version')::int >= $5)`,
   [id,JSON.stringify(patch),JSON.stringify([revision]),previousSummary,revision.version]);
 }
 // Attach the supplied photos only if a recipe does not already have an image.
 // The database remains authoritative for later owner edits.
 for(const [id,image,alt] of [
  ['potatoes-au-gratin','/recipe-photos/potatoes-au-gratin.webp','Golden cheese crust on potatoes au gratin in round baking dishes'],
  ['spicy-sesame-chicken-sandwich','/recipe-photos/spicy-sesame-chicken-sandwich.webp','Spicy sesame chicken sandwiches topped with sliced cucumbers'],
  ['micks-cheeseburgers','/recipe-photos/micks-cheeseburgers.webp','Two cheeseburgers with lettuce and melted cheese on toasted buns'],
  ['sous-vide-steak','/recipe-photos/sous-vide-steak.webp','Two bone-in ribeyes searing over flames on the grill'],
  ['sausage-spinach-tortellini','/recipe-photos/sausage-spinach-tortellini.webp','Tortellini and spinach simmering in creamy tomato broth'],
  ['creamy-poblano-enchiladas','/recipe-photos/creamy-poblano-enchiladas.webp','Pan of poblano chicken enchiladas with golden melted cheese'],
  ['maple-balsamic-brussels-sprouts','/recipe-photos/maple-balsamic-brussels-sprouts.webp','Roasted Brussels sprouts with browned edges in a glass serving bowl'],
  ['chicken-shawarma','/recipe-photos/chicken-shawarma.webp','Chicken shawarma with pita, yellow rice, cucumber and tomato salad'],
  ['beef-a-roni','/recipe-photos/beef-a-roni.webp','Macaroni and ground beef in tomato sauce topped with melted cheddar'],
  ['breakfast-sandwich','/recipe-photos/breakfast-sandwich.webp','Breakfast sandwich on a seeded bagel with egg, cheese, sausage and hash brown, cut in half'],
  ['micks-pancakes','/recipe-photos/micks-pancakes.webp','Stack of buttermilk pancakes with butter and maple syrup'],
  ['apple-carrot-pancakes','/recipe-photos/apple-carrot-pancakes.webp','Golden apple carrot pancake on a cast-iron griddle']
 ]){
  await db.query("UPDATE breakfast_recipes SET data=jsonb_set(jsonb_set(data::jsonb,'{image}',to_jsonb($2::text)),'{imageAlt}',to_jsonb($3::text))::text WHERE id=$1 AND NOT archived AND COALESCE(data::jsonb->>'image','')=''",[id,image,alt]);
 }
 // Archive poor performers once they have been imported. Null and missing ratings are retained.
 await db.query("UPDATE breakfast_recipes SET archived=TRUE WHERE NOT archived AND jsonb_typeof(data::jsonb->'rating')='number' AND (data::jsonb->>'rating')::numeric<=3");
}
let ready;
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {spanishForRequest} from './src/lib/language.ts';
const password=process.env.BREAKFAST_OWNER_PASSWORD||'';
const digest=s=>createHash('sha256').update(s).digest();
const sessions=new Map(), failures=[];
const prod=!!process.env.RENDER||process.env.NODE_ENV==='production';
const cookie=(token,age)=>'kitchen_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(prod?'; Secure':'');
const mime={js:'text/javascript',css:'text/css',svg:'image/svg+xml',jpeg:'image/jpeg',jpg:'image/jpeg',png:'image/png',webp:'image/webp'};
const html=(es,body)=>'<!doctype html><html lang="'+(es?'es-MX':'en')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Mick’s Breakfast Spot</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/site.css"></head><body>'+body+'</body></html>';
async function body(req,max){
 let size=0;const chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>max)throw Error('size');chunks.push(chunk)}
 return Buffer.concat(chunks);
}
export async function breakfast(req,res,db){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:");
 const send=(status,data,type='application/json')=>{res.writeHead(status,{'Content-Type':type});res.end(type==='application/json'?JSON.stringify(data):data)};
 const error=(status,error)=>send(status,{error});
 try{
 await (ready??=seed(db).catch(e=>{ready=null; throw e}));
 const path=new URL(req.url,'http://localhost').pathname;
 const cookies=req.headers.cookie||'';
 const spanish=spanishForRequest(cookies,req.headers['cf-ipcountry']);
 const token=cookies.match(/(?:^|;\s*)kitchen_session=([a-f0-9]+)/)?.[1];
 const owner=(sessions.get(token)||0)>Date.now();
 const page=s=>send(200,html(spanish,s),'text/html; charset=utf-8');
 if(req.method==='GET'||req.method==='HEAD'){
 if(path==='/health')return send(200,{ok:true});
 if(path==='/')return page('<main id="root"></main><script src="/site.js" defer></script>');
 if(path==='/api/recipes')return send(200,{spanish,owner,recipes:(await db.query('SELECT data FROM breakfast_recipes WHERE NOT archived ORDER BY position')).rows.map(r=>publicRecipe(JSON.parse(r.data)))});
 if(path==='/login'||path==='/logout'){
 const logout=path==='/logout';
 const title=logout?(spanish?'Cerrar sesión':'Sign out'):(spanish?'Acceso del propietario':'Owner sign in');
 return page('<main style="max-width:420px;margin:12vh auto;padding:24px"><h1>Mick’s Breakfast Spot</h1><form method="post" style="display:grid;gap:18px;margin:24px 0">'+(logout?'':'<label>'+(spanish?'Contraseña':'Password')+'<input style="width:100%;padding:12px;border:1px solid" type="password" required autocomplete="current-password" name="password"></label>')+'<button class="button-primary">'+title+'</button></form><a href="/">Mick’s Breakfast Spot</a></main>');
 }
 if(/^\/api\/photos\/[a-f0-9]+$/.test(path)){
 const photo=(await db.query('SELECT * FROM breakfast_photos WHERE id=$1',[path.split('/').pop()])).rows[0];
 return photo?send(200,Buffer.from(photo.bytes),photo.mime):error(404,'Photo missing');
 }
 if(/^\/api\/recipes\/[a-zA-Z0-9_-]+$/.test(path)){
 const r=(await db.query('SELECT data FROM breakfast_recipes WHERE id=$1 AND NOT archived',[path.split('/').pop()])).rows[0];
 return r?send(200,publicRecipe(JSON.parse(r.data))):error(404,'Recipe missing');
 }
 if(/^\/(?:site\.js|site\.css|favicon\.svg|recipe-(?:images|photos)\/[a-zA-Z0-9_-]+\.(?:jpe?g|webp|png))$/.test(path)){
 res.setHeader('Cache-Control','public, max-age=0, must-revalidate');
 return send(200,file('./public'+path),mime[path.split('.').pop()]);
 }
 return error(404,'Not found');
 }
 if(req.method!=='POST'||req.headers.origin!==(prod?'https':'http')+'://'+req.headers.host)return error(403,'Origin rejected');
 if(path==='/login'||path==='/logout'){
 sessions.delete(token);
 let id='';
 if(path==='/login'){
 const now=Date.now();while(failures.length&&failures[0]<now-60000)failures.shift();
 if(failures.length>=15)return error(429,'Try again in one minute');
 const input=new URLSearchParams((await body(req,4096)).toString()).get('password')||'';
 if(password.length<16||!timingSafeEqual(digest(input),digest(password))){failures.push(now);return error(401,spanish?'Acceso denegado':'Sign in failed')}
 for(const [k,v] of sessions)if(v<=now)sessions.delete(k);
 id=randomBytes(32).toString('hex');sessions.set(id,Date.now()+86400000*14);
 }
 res.writeHead(303,{Location:'/','Set-Cookie':cookie(id,id?1209600:0)});return res.end();
 }
 if(!owner)return error(403,'Owner access required');
 if(path==='/api/recipes'){
 const r=JSON.parse((await body(req,524288)).toString());
 if(r.schemaVersion!==1||typeof r.id!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(r.id)||!r.title?.trim()||!['tags','steps','notes','ingredients','revisions'].every(k=>Array.isArray(r[k]))||r.image&&!/^\/(recipe-(images|photos)|api\/photos)\/[\w.-]+$/.test(r.image))return error(400,'Invalid recipe');
 const previous=(await db.query('SELECT data,archived FROM breakfast_recipes WHERE id=$1',[r.id])).rows[0];
 if(previous?.archived)return error(404,'Recipe missing');
 // Retain legacy rating metadata privately; new recipes have no rating.
 const saved=publicRecipe(r);
 if(previous){const old=JSON.parse(previous.data);for(const k of ['rating','ratingNote','ratingVersion'])if(k in old)saved[k]=old[k];}
 await db.query('INSERT INTO breakfast_recipes(id,data) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET data=excluded.data',[r.id,JSON.stringify(saved)]);
 return send(200,{recipe:publicRecipe(saved)});
 }
 if(/^\/api\/recipes\/[\w-]+\/photo$/.test(path)){
 const form=await new Request('http://localhost/',{method:'POST',headers:{'content-type':req.headers['content-type']},body:await body(req,8454144)}).formData();
 const f=form.get('photo');if(!f||f.size>8388608)return error(400,'Invalid photo');
 const bytes=Buffer.from(await f.arrayBuffer());
 const type=bytes.subarray(0,3).toString('hex')==='ffd8ff'?'image/jpeg':bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'image/webp':null;
 if(!type)return error(400,'Use JPG, PNG or WebP');
 const key=randomBytes(18).toString('hex');await db.query('INSERT INTO breakfast_photos VALUES($1,$2,$3)',[key,type,bytes]);
 return send(200,{image:'/api/photos/'+key});
 }
 return error(404,'Not found');
 }catch(e){return error(e.message==='size'?413:400,'Invalid request')}
}
