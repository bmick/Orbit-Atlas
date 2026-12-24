import {ttl,sighting,remember,intel,combatLosses,destroyedAt,destroyedTTL} from './model.mjs'
import {randomUUID} from 'node:crypto'
const pendingFleetChecks=new WeakMap()
export async function init(db){
 await db.query('CREATE TABLE IF NOT EXISTS connections(login text PRIMARY KEY, scope text UNIQUE NOT NULL, player text NOT NULL, updated bigint, complete boolean DEFAULT false, cursor text, retry bigint)')
 await db.query('CREATE TABLE IF NOT EXISTS reports(scope text, id text, kind text, at bigint, expires bigint, body jsonb NOT NULL, PRIMARY KEY(scope,id))')
 await db.query('CREATE TABLE IF NOT EXISTS fleet_memory (scope text, owner text, fleet jsonb NOT NULL, PRIMARY KEY(scope,owner))')
 // Check existing memory against historical battles once on startup, including
 // combat reports too old for the normal Recon window.
 pendingFleetChecks.set(db,new Set((await db.query('SELECT DISTINCT scope FROM fleet_memory')).rows.map(r=>r.scope)))
 // Only explicitly contributed intel and approved readers; never infer access from a public tag.
 await db.query('CREATE TABLE IF NOT EXISTS alliance_readers (scope text, alliance text, PRIMARY KEY(scope,alliance))')
 await db.query('CREATE TABLE IF NOT EXISTS alliance_intel (alliance text, scope text, id text, PRIMARY KEY(alliance,scope,id), FOREIGN KEY(scope,id) REFERENCES reports(scope,id) ON DELETE CASCADE)')
 await db.query('CREATE INDEX IF NOT EXISTS expiry ON reports(expires)')
}
export async function save(db,scope,d){
 const h=d.header,p=d.payload
 const at=Number(p.observed_at??p.observation?.report?.at??p.at??h.observed_at)
 const expires=ttl[p.kind]?at+ttl[p.kind]:null
 if(expires&&expires<=Date.now())return
 await db.query('INSERT INTO reports VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT DO NOTHING',[scope,h.id,p.kind,at,expires,JSON.stringify(d)])
 if(p.kind==='Combat')pendingFleetChecks.get(db)?.add(scope)
}
export async function load(db,scope,haul){
 if(haul)return (await db.query("SELECT body FROM reports WHERE scope=$1 AND kind IN ('Combat','Harvested') ORDER BY at DESC",[scope])).rows.map(r=>r.body)
 const {rows}=await db.query(`SELECT r.body, r.scope=$1 AS personal FROM reports r
   WHERE (r.scope=$1 AND r.kind='Combat' AND r.at>$3)
      OR r.kind IN ('Espionage','Phalanx') AND r.expires>$2 AND (r.scope=$1 OR (
     split_part(r.scope,'/',1)=split_part($1::text,'/',1) AND split_part(r.scope,'/',2)=split_part($1::text,'/',2)
     AND EXISTS (SELECT 1 FROM alliance_intel i JOIN alliance_readers a ON a.alliance=i.alliance
                 WHERE a.scope=$1 AND i.scope=r.scope AND i.id=r.id)))
   ORDER BY r.at DESC, personal DESC`,[scope,Date.now(),Date.now()-Math.max(ttl.Phalanx,ttl.Espionage)])
 return rows.map(r=>({...r.body,source:r.personal?'You':'Alliance'}))
}
export async function bind(db,login,user,setup=false){
 const prev=(await db.query('SELECT * FROM connections WHERE login=$1',[login])).rows[0]
 if(prev?.retry>Date.now())return {retry:Number(prev.retry)}
 if(!/^[a-f0-9-]{36}$/.test(user.universe))throw Error('Invalid universe')
 const url='https://orbitimperium.com/v1/universes/'+user.universe+'/'
 async function call(path,body){
  const r=await fetch(url+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(30000),
   headers:{authorization:'Bearer '+user.key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined})
  if(!r.ok){
   const s=r.headers.get('retry-after')
   const retryAfter=Number(s)>0?Date.now()+Number(s)*1000:Date.parse(s)||0
   const retry=Math.max(Date.now()+300000,retryAfter)
   if(!setup)await db.query('UPDATE connections SET retry=$1 WHERE login=$2',[[401,403].includes(r.status)?retryAfter:retry,login])
   throw Object.assign(Error('Orbit error'),{status:r.status,retry,retryAfter})
  }
  return r.json()
 }
 const {binding:b}=await call('binding?request_id='+randomUUID())
 if(b.universe!==user.universe||!b.epoch||!b.player)throw Error('Binding mismatch')
 const scope=[b.universe,b.epoch,b.player].join('/')
 if(prev&&prev.scope!==scope)throw Object.assign(Error('Changed binding: use a new season login'),{status:409})
 await db.query('INSERT INTO connections(login,scope,player) VALUES($1,$2,$3) ON CONFLICT(login) DO NOTHING',[login,scope,b.player])
 if((await db.query('SELECT scope FROM connections WHERE login=$1',[login])).rows[0]?.scope!==scope)throw Object.assign(Error('Changed binding'),{status:409})
 return {prev,scope,b,call}
}
// Keep only the current account's moon projection. Never persist the full overview
// or mix it into espionage, alliance contributions or public Recon snapshots.
const moonCache=new WeakMap()
export function ownMoons(user,scope){
 const snapshot=moonCache.get(user)
 return snapshot && snapshot.scope===scope && Date.now()-snapshot.fetched<900000 ? snapshot.moons : []
}
async function refreshMoons(user,{scope,b,call},context){
 const key=user.key
 try{
  const view=await call('overview',context)
  if(view.request_id!==context.request_id||view.binding?.universe!==b.universe||
     view.binding?.epoch!==b.epoch||view.binding?.player!==b.player||!Array.isArray(view.bodies))
   throw Error('Overview mismatch')
  const planets=new Map(view.bodies.filter(body=>body.kind==='Planet').map(p=>[p.id,p]))
  const moons=[]
  for(const body of view.bodies){
   if(body.kind!=='Moon'||!body.id)continue
   const parent=planets.get(body.moon?.parent)
   const c=body.coordinates
   if(!parent||!['galaxy','system','position'].every(k=>Number.isInteger(c?.[k])&&c[k]===parent.coordinates?.[k]))continue
   const at=view.sampled_at??Date.now()
   const data=Object.fromEntries(Object.entries(body.levels??{}).filter(([,v])=>Number.isInteger(v)&&v>=0))
   moons.push({id:body.id,parent:parent.id,owner:b.player,player:view.player_names?.[b.player]||'You',
    coords:[c.galaxy,c.system,c.position].join(':'),kind:'moon',name:body.name||'Moon',at,own:true,
    buildings:body.levels?{at,data,by:'Empire overview'}:null})
  }
  if(user.key===key)moonCache.set(user,{scope,moons,fetched:Date.now()})
 }catch(e){
  // An optional overview grant must not disable a working reports-only key.
  if(e.status===403){moonCache.delete(user);return}
  if(e.status===401||e.status===429||e.retryAfter)throw e
  console.warn('Moon overview unavailable',e.status||e.name)
 }
}
export async function sync(db,login,user,latestOnly=false){
 if(!user.key)return
 const binding=await bind(db,login,user)
 if(binding.retry)return binding
 const {prev,scope,b,call}=binding
 const ctx=()=>({binding:b,request_id:randomUUID()})
 async function page(cursor){
  const {data}=await call('reports',{context:ctx(),cursor,kind:null,limit:50,include_hidden:true})
  let fresh=0
  for(const h of data.items){
   if(!['Combat','Harvested','Espionage','Phalanx','ContactLost'].includes(h.kind))continue
   if(ttl[h.kind]&&Number(h.observed_at)+ttl[h.kind]<=Date.now())continue
   if((await db.query('SELECT id FROM reports WHERE scope=$1 AND id=$2',[scope,h.id])).rows.length)continue
   const {data:d}=await call('reports/'+encodeURIComponent(h.id),ctx())
   if(d.header.id!==h.id)throw Error('Report mismatch')
   await save(db,scope,d); fresh++
  }
  if(data.has_more&&!data.next_cursor)throw Error('Missing cursor')
  return {next:data.has_more?data.next_cursor:null,fresh}
 }
 // Revisit the head even during a long backfill, and periodically walk older pages.
 let {next,fresh}=await page(null)
 await refreshMoons(user,binding,ctx())
 if(latestOnly){
  // Preserve the scheduled importer's backfill cursor and completeness checks.
  await db.query('UPDATE connections SET updated=$2 WHERE login=$1',[login,Date.now()])
  return {count:fresh,more:!!next&&fresh===50}
 }
 const history=prev?.cursor
 if(history&&next&&!fresh)next=history
 else if(prev?.complete && !fresh && !history && new Date().getUTCHours()!==0)next=null
 for(let n=0;next&&n<4;n++){
  const result=await page(next)
  if(result.next===next)throw Error('Repeated cursor')
  next=result.next
 }
 await db.query('UPDATE connections SET updated=$2,complete=complete OR $3,cursor=$4 WHERE login=$1',[login,Date.now(),!next,next])
}

const scoreCache=new WeakMap()
async function losses(db,scope){
 const [universe,epoch]=scope.split('/')
 const latest=await db.query("SELECT max(sampled_at) AS at FROM atlas_public_editions WHERE feed='players' AND epoch=$1",[epoch])
 const key=JSON.stringify([universe,epoch,latest.rows[0].at])
 if(scoreCache.get(db)?.key===key)return scoreCache.get(db).drops
 const drops=new Map(), previous=new Map()
 const {rows}=await db.query(`SELECT payload FROM atlas_public_editions
  WHERE feed='players' AND epoch=$1 AND payload->>'universe'=$2 ORDER BY sampled_at`,[epoch,universe])
 for(const {payload:s} of rows)for(const p of s.players){
  if(p.points==null)continue
  const points=Number(p.points), decrease=previous.get(p.player)-points
  if(decrease>0){
   if(!drops.has(p.player))drops.set(p.player,[])
   drops.get(p.player).push({at:s.sampled_at,points:decrease})
  }
  previous.set(p.player,points)
 }
 scoreCache.set(db,{key,drops})
 return drops
}
async function savedFleets(db,scope){
 return (await db.query('SELECT fleet FROM fleet_memory WHERE scope=$1',[scope])).rows.map(r=>r.fleet)
}
export async function readIntel(db,scope,items,player,now=Date.now()){
 if(!scope)return intel([],now,player)
 return intel(items,now,player,await losses(db,scope),await savedFleets(db,scope))
}

// When raw scans expire, retain only the owner's best personal fleet lead.
// Shared reports still require the live alliance grants in load().
export async function purge(db,now=Date.now()){
 const {rows}=await db.query("SELECT scope,body FROM reports WHERE kind='Espionage' AND expires <= $1",[now])
 const groups=new Map()
 for(const {scope,body} of rows){
  const f=sighting(body)
  if(!f)continue
  if(!groups.has(scope))groups.set(scope,[])
  groups.get(scope).push(f)
 }
 const pending=pendingFleetChecks.get(db)
 for(const scope of pending??[])if(!groups.has(scope))groups.set(scope,[])
 for(const [scope,expired] of groups){
  pending?.delete(scope)
  try{
   const candidates=[...await savedFleets(db,scope),...expired]
   if(!candidates.length)continue
   const drops=await losses(db,scope),best=new Map(),dead=new Map()
   const since=Math.min(...candidates.map(f=>f.at))
   const {rows}=await db.query(`SELECT (body->'payload') - 'rounds' AS payload
     FROM reports WHERE scope=$1 AND kind='Combat' AND at>$2 AND at<=$3`,[scope,since,now])
   const events=combatLosses(rows,now)
   for(const f of candidates){
    const at=destroyedAt(f,events)
    if(!at){remember(best,f,drops);continue}
    if(!dead.has(f.owner)||at>dead.get(f.owner).destroyedAt){
     const {data,value,...world}=f
     dead.set(f.owner,{...world,destroyedAt:at})
    }
   }
   for(const [owner,f] of dead)if(!best.has(owner))best.set(owner,f)
   if(best.size)await db.query(`INSERT INTO fleet_memory(scope,owner,fleet)
    SELECT $1,f->>'owner',f FROM jsonb_array_elements($2::jsonb) f
    ON CONFLICT(scope,owner) DO UPDATE SET fleet=excluded.fleet WHERE fleet_memory.fleet<>excluded.fleet`,[scope,JSON.stringify([...best.values()])])
  }catch(error){pending?.add(scope);throw error}
 }
 await db.query("DELETE FROM fleet_memory WHERE (fleet->>'destroyedAt')::bigint <= $1",[now-destroyedTTL])
 await db.query('DELETE FROM reports WHERE expires <= $1',[now])
}
