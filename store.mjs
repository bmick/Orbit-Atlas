import {ttl} from './model.mjs'
import {randomUUID} from 'node:crypto'
export async function init(db){
 await db.query('CREATE TABLE IF NOT EXISTS connections(login text PRIMARY KEY, scope text UNIQUE NOT NULL, player text NOT NULL, updated bigint, complete boolean DEFAULT false, cursor text, retry bigint)')
 await db.query('CREATE TABLE IF NOT EXISTS reports(scope text, id text, kind text, at bigint, expires bigint, body jsonb NOT NULL, PRIMARY KEY(scope,id))')
 await db.query('CREATE INDEX IF NOT EXISTS expiry ON reports(expires)')
}
export async function save(db,scope,d){
 const h=d.header,p=d.payload
 const at=Number(p.observed_at??p.observation?.report?.at??p.at??h.observed_at)
 const expires=ttl[p.kind]?at+ttl[p.kind]:null
 if(expires&&expires<=Date.now())return
 await db.query('INSERT INTO reports VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT DO NOTHING',[scope,h.id,p.kind,at,expires,JSON.stringify(d)])
}
export async function load(db,scope,haul){
 const kinds=haul?['Combat','Harvested']:['Espionage','Phalanx']
 return (await db.query('SELECT body FROM reports WHERE scope=$1 AND kind IN ($2,$3) AND (expires IS NULL OR expires>$4) ORDER BY at DESC',[scope,...kinds,Date.now()])).rows.map(r=>r.body)
}
export async function sync(db,login,user){
 const prev=(await db.query('SELECT * FROM connections WHERE login=$1',[login])).rows[0]
 if(prev?.retry>Date.now())return
 if(!/^[a-f0-9-]{36}$/.test(user.universe))throw Error('Invalid universe')
 const url='https://orbitimperium.com/v1/universes/'+user.universe+'/'
 async function call(path,body){
  const r=await fetch(url+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(30000),
   headers:{authorization:'Bearer '+user.key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined})
  if(!r.ok){
   const s=r.headers.get('retry-after')
   const retry=Math.max(Date.now()+300000,Number(s)>0?Date.now()+Number(s)*1000:Date.parse(s)||0)
   await db.query('UPDATE connections SET retry=$1 WHERE login=$2',[retry,login])
   throw Object.assign(Error('Orbit error'),{status:r.status,retry})
  }
  return r.json()
 }
 const {binding:b}=await call('binding?request_id='+randomUUID())
 if(b.universe!==user.universe||!b.epoch||!b.player)throw Error('Binding mismatch')
 const scope=[b.universe,b.epoch,b.player].join('/')
 if(prev&&prev.scope!==scope)throw Error('Changed binding: use a new season login')
 await db.query('INSERT INTO connections(login,scope,player) VALUES($1,$2,$3) ON CONFLICT(login) DO NOTHING',[login,scope,b.player])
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
