export const day=86400000
export const ttl={Espionage:28*day,Phalanx:7*day}
const coords=c=>[c.galaxy,c.system,c.position].join(':')
const costs={
 SmallCargo:[2000,2000,0],LargeCargo:[6000,6000,0],LightFighter:[3000,1000,0],
 HeavyFighter:[6000,4000,0],Cruiser:[20000,7000,2000],Battleship:[45000,15000,0],
 ColonyShip:[10000,20000,10000],Recycler:[10000,6000,2000],Bomber:[50000,25000,15000],
 Destroyer:[60000,50000,15000],Battlecruiser:[30000,40000,15000],Dreadnought:[5000000,4000000,1000000],
 EspionageProbe:[0,1000,0],SolarSatellite:[0,2000,500],Crawler:[2000,2000,1000]
}
const res=['metal','crystal','deuterium']
function amounts(r){
 return Object.fromEntries(res.map(k=>[k,Number(BigInt(r[k])/1000000n)]))
}
function debris(fleet){
 if(!fleet||Object.keys(fleet).some(k=>!Object.hasOwn(costs,k))) return null
 return Object.fromEntries(res.map((r,i)=>[r,Math.floor(Object.entries(fleet).reduce((s,[k,n])=>s+costs[k][i]*n,0)/2)]))
}
export function haul(reports,player){
 const rows=[]
 for(const {payload:p,header:h,player_names:names} of reports){
  const common={id:h.id,at:p.at??h.observed_at}
  if(p.kind==='Harvested'&&p.harvested){
   rows.push({...common,kind:'harvest',target:coords(p.destination_coordinates??p.destination.coordinates),name:'Debris field',opponent:'',outcome:'Collected',...amounts(p.harvested)})
  }else if(p.kind==='Combat'&&p.loot){
   const owners=new Set(p.participants.filter(a=>a.side==='Attacker').map(a=>a.owner))
   if(owners.size!==1||!owners.has(player))continue
   rows.push({...common,kind:'raid',name:p.target_name,target:coords(p.target),opponent:names?.[p.participants.find(a=>a.side==='Defender')?.owner]??'',outcome:({AttackerVictory:'Victory',DefenderVictory:'Defeat',Draw:'Draw'})[p.outcome]||p.outcome,...amounts(p.loot)})
  }
 }
 return rows.sort((a,b)=>b.at-a.at)
}
function flightKey(row){
 const {effective_origin:from,effective_destination:to}=row.endpoints??{}
 if(!row.owner?.id||!from?.coordinates||!to?.coordinates||!row.deadline?.at||
    !row.mission||!row.phase||!row.ships?.length)return
 const endpoint=p=>p && [p.kind,p.body,coords(p.coordinates)]
 return JSON.stringify([row.owner.id,row.mission,row.phase,row.deadline.kind,row.deadline.at,
  endpoint(from),endpoint(to),endpoint(row.endpoints.original_origin),endpoint(row.endpoints.original_destination),
  row.ships.map(s=>[s.ship_type,String(s.count)]).sort()])
}
function salvageEstimate(ships){
 if(!ships?.length)return null
 const fleet=Object.create(null)
 for(const s of ships){
  const n=Number(s.count)
  if(s.count==null||!Number.isSafeInteger(n)||n<0)return null
  fleet[s.ship_type]=(fleet[s.ship_type]??0)+n
 }
 const field=debris(fleet)
 if(!field)return null
 const total=field.metal+field.crystal+field.deuterium
 return {...field,total,recyclers:Math.ceil(total/20000)}
}
function latestFlights(scans){
 const seen=new Map(), result=[]
 for(const scan of scans.sort((a,b)=>b.at-a.at)){
  // Match across scans only. A pair flying together can have identical manifests.
  const occurrences=new Map()
  const rows=scan.rows.filter(row=>{
   const key=flightKey(row)
   if(key){
    const n=(occurrences.get(key)??0)+1
    occurrences.set(key,n)
    if(n<=(seen.get(key)??0))return false
    seen.set(key,n)
   }
   if(row.ships)row.estimate=salvageEstimate(row.ships)
   return true
  })
  if(rows.length||!scan.rows.length)result.push({...scan,rows})
 }
 return result
}
// Match a timed intercept, not an unrelated raid later that day.
// Apply raids only to the derived view. A fresh observation replaces the estimate.
function applyRaids(bodies,battles){
 for(const p of battles){
  if(!p.target)continue
  const t=bodies.get(p.target_kind+':'+coords(p.target))
  if(!t)continue
  const defenders=p.participants.filter(a=>a.side==='Defender')
  if(defenders.length&&!defenders.some(a=>a.owner===t.owner))continue
  if(p.at>t.at)t.hitAt=p.at // Battles are ordered oldest first.
  // A partial scan can update the world without replacing the resource reading.
  if(!t.resources||p.at<=t.resources.at||!p.loot)continue
  const loot=amounts(p.loot)
  for(const k of res)t.resources.data[k]=Math.max(0,t.resources.data[k]-loot[k])
  t.resources.adjusted=true
 }
}
function markIntercepts(flights,battles,now){
 const matches=new Map()
 for(const scan of flights)for(const row of scan.rows){
  const dest=row.endpoints?.effective_destination, eta=row.deadline?.at, owner=row.owner?.id
  if(!dest?.coordinates||!owner||!eta||!row.ships?.length||
     !(row.phase==='Returning'||(row.phase==='Outbound'&&row.mission==='Deploy')))continue
  const combat=battles.find(p=>p.at>=eta&&p.at-eta<=120000&&p.target_kind===dest.kind&&
    p.target&&coords(p.target)===coords(dest.coordinates)&&
    p.participants.some(a=>a.side==='Defender'&&a.owner===owner))
  if(!combat)continue
  // Fully identified flights have already been deduplicated; preserve simultaneous twins.
  if(!matches.has(combat))matches.set(combat,new Map())
  const group=matches.get(combat)
  const key=flightKey(row) ? row : JSON.stringify([owner,eta,row.endpoints.effective_origin?.body,row.ships])
  if(!group.has(key))group.set(key,[])
  group.get(key).push(row)
 }
 for(const [combat,group] of matches){
  const required=new Map()
  for(const [row] of group.values())for(const s of row.ships){
   const key=row.owner.id+':'+s.ship_type
   required.set(key,(required.get(key)||0)+Number(s.count))
  }
  for(const rows of group.values()){
   const row=rows[0], owner=row.owner.id
   const units=side=>side?.filter(a=>a.side==='Defender'&&a.owner===owner)
   const before=units(combat.participants),after=units(combat.survivors)
   if(!before.every(a=>Array.isArray(a.units)))continue
   const count=(side,type)=>side.flatMap(a=>a.units).reduce((n,u)=>
     n+(u.item.kind==='Ship'&&u.item.id===type?Number(u.count):0),0)
   const absent=row.ships.every(s=>count(before,s.ship_type)===0)
   const destroyed=after?.length&&after.every(a=>Array.isArray(a.units))&&row.ships.every(s=>
     count(before,s.ship_type)-count(after,s.ship_type)>=required.get(owner+':'+s.ship_type))
   if(absent||destroyed)for(const r of rows)r.intercept=absent?'missed':'crashed'
  }
 }
}
// A sighting is one mobile fleet, never a sum of observations across worlds.
export function sighting({payload:p,header,player_names,source}){
 if(p.kind!=='Espionage'||!p.target?.owner||p.fleet?.visibility!=='Known'||!Array.isArray(p.fleet.value))return
 const b=p.target, data={}
 let value=0
 for(const {item:{id},count} of p.fleet.value){
  if(id==='SolarSatellite'||id==='Crawler'||!(Number(count)>0))continue
  data[id]=Number(count)
  if(Object.hasOwn(costs,id))value+=Number(count)*costs[id].reduce((a,b)=>a+b,0)
 }
 if(!value||Object.keys(data).every(k=>k==='EspionageProbe'))return
 return {owner:b.owner,id:b.body,name:b.name,player:player_names?.[b.owner]??'Unknown',
  kind:b.kind.toLowerCase(),coords:coords(b.coordinates),at:p.observed_at??header.observed_at,
  data,value,by:source||'You'}
}
// Match one later battle against a single mobile sighting, even if it moved.
// A report can contain several fleets per owner. Never pool different owners,
// count repaired ships as losses, or treat omitted survivor data as zero.
export function combatLosses(reports,now){
 const events=new Map()
 for(const {payload:p,source} of reports){
  if(source==='Alliance'||p.kind!=='Combat'||!Number.isFinite(p.at)||p.at>now)continue
  const net=Array.isArray(p.permanent_losses)
  const gross=Array.isArray(p.gross_losses)
  const initial=net?p.permanent_losses:gross?p.gross_losses:p.participants
  if(!Array.isArray(initial)||(!net&&!gross&&!Array.isArray(p.survivors)))continue
  const totals=new Map()
  function add(rows,sign){
   for(const row of rows){
    if(!row.owner||!Array.isArray(row.units))return false
    if(!totals.has(row.owner))totals.set(row.owner,new Map())
    const ships=totals.get(row.owner)
    for(const {item,count} of row.units){
     if(item?.kind!=='Ship')continue
     if(!Number.isSafeInteger(Number(count))||Number(count)<0)return false
     ships.set(item.id,(ships.get(item.id)||0)+sign*Number(count))
    }
   }
   return true
  }
  if(!add(initial,1))continue
  if(!net){
   if(!gross&&!add(p.survivors,-1))continue
   if(p.recovered&&!add(p.recovered,-1))continue
  }
  for(const [owner,ships] of totals){
   if(!events.has(owner))events.set(owner,[])
   events.get(owner).push({at:p.at,ships})
  }
 }
 for(const rows of events.values())rows.sort((a,b)=>a.at-b.at)
 return events
}
export function destroyedAt(f,events){
 return f.destroyedAt??events.get(f.owner)?.find(e=>e.at>f.at&&
  Object.entries(f.data).every(([id,n])=>(e.ships.get(id)||0)>=n))?.at
}
export const destroyedTTL=2*day

// Allow some rebuilding between daily samples. A drop is evidence, not proof.
export function likelyLost(f,drops){
 return drops.get(f.owner)?.some(d=>d.at>f.at && d.points*1000>=f.value*0.8)??false
}
export function remember(best,f,drops){
 if(!f||likelyLost(f,drops))return
 const prev=best.get(f.owner)
 if(!prev||f.value>prev.value||(f.value===prev.value&&f.at>prev.at))best.set(f.owner,f)
}
// Combine multiple fleets from one player on the same side, including defenses.
function battleUnits(p,role,owner){
 const totals=new Map()
 function collect(rows,key){
  for(const row of rows??[]){
   if(row.owner!==owner||row.side!==role)continue
   for(const {item,count} of row.units??[]){
    if(!totals.has(item.id))totals.set(item.id,{id:item.id,start:0,lost:0,repaired:0,left:0})
    totals.get(item.id)[key]+=Number(count)
   }
  }
 }
 collect(p.participants,'start')
 collect(p.permanent_losses??p.gross_losses,'lost')
 collect(p.recovered,'repaired')
 collect(p.survivors,'left')
 return [...totals.values()].map(({id,start,lost,repaired,left})=>{
  if(!p.permanent_losses)lost=p.gross_losses?lost-repaired:p.survivors?start-left-repaired:null
  return {id,start,lost,remaining:lost==null?null:start-lost}
 })
}
// Only personal combat reports establish an attack. Keep each battle, even with no loot.
function weeklyAttacks(reports,now,player){
 const rows=[]
 if(!player)return rows
 for(const {payload:p,header,source,player_names:names} of reports){
  if(source==='Alliance'||p.kind!=='Combat'||p.mission!=='Attack')continue
  const at=p.at??header.observed_at
  if(!Number.isFinite(at)||at<now-7*day||at>now)continue
  const participants=p.participants??[]
  if(!participants.some(a=>a.owner===player))continue
  const side=role=>[...new Set(participants.filter(a=>a.side===role&&a.owner).map(a=>a.owner))]
   .map(id=>({id,name:id===player?'You':names?.[id]||'Unknown',units:battleUnits(p,role,id)}))
  rows.push({rounds:p.rounds?.length,debris:p.debris?amounts(p.debris):null,at,attackers:side('Attacker'),defenders:side('Defender'),
   coords:p.target?coords(p.target):null,kind:p.target_kind,name:p.target_name,
   outcome:p.outcome,loot:p.loot?amounts(p.loot):null})
 }
 return rows.sort((a,b)=>b.at-a.at)
}

export function intel(reports,now=Date.now(),player,drops=new Map(),saved=[]){
 const best=new Map(),destroyed=new Map(),events=combatLosses(reports,now)
 function track(f){
  if(!f)return
  const at=destroyedAt(f,events)
  if(!at){remember(best,f,drops);return}
  const prev=destroyed.get(f.owner)
  if(at+destroyedTTL>now && (!prev||at>prev.destroyedAt||at===prev.destroyedAt&&f.at>prev.at)){
   const {data,value,...world}=f
   destroyed.set(f.owner,{...world,destroyedAt:at})
  }
  return at
 }
 for(const f of saved)track(f)
 const bodies=new Map(),flights=[]
 for(const {payload:p,header:h,player_names:names,source} of reports){
  const at=p.observed_at??p.observation?.report?.at??h.observed_at
  if(!ttl[p.kind]||at+ttl[p.kind]<=now)continue
  if(p.kind==='Phalanx'){
   const r=p.observation?.report
   if(r)flights.push({by:source,coords:coords(r.target.coordinates),at,rows:r.rows.map(row=>({...row}))})
   continue
  }
  const f=sighting({payload:p,header:h,player_names:names,source})
  const killed=track(f)
  const b=p.target, key=b.kind+':'+coords(b.coordinates)
  let t=bodies.get(key)
  if(t&&t.at>at&&(t.id!==b.body||t.owner!==b.owner))continue
  if(!t||t.id!==b.body||t.owner!==b.owner){
   t={id:b.body,owner:b.owner,coords:coords(b.coordinates),kind:b.kind.toLowerCase(),at}
   bodies.set(key,t)
  }
  if(at>=t.at)Object.assign(t,{name:b.name,by:source,player:names?.[b.owner]??'Unknown',at})
  for(const k of ['resources','fleet','defenses','buildings','research']){
   const s=p[k]
   if(s?.visibility!=='Known'||s.value==null||t[k]?.at>=at)continue
   let data=s.value
   if(k==='resources')data=amounts(data)
   if(Array.isArray(data))data=Object.fromEntries(data.map(i=>[i.item.id,Number(i.count)]))
   t[k]={at,data,by:source||'You'}
   if(k==='fleet'&&killed){
    // Leave stationary units intact; the destroyed mobile ships cannot produce debris twice.
    for(const id of Object.keys(f.data))delete data[id]
    if(!Object.keys(data).length)t[k].uncertain=true
   }else if(k==='fleet'&&f&&likelyLost(f,drops))t[k].uncertain=true
  }
 }
 const battles=player ? reports.filter(r=>r.source!=='Alliance').map(r=>r.payload)
  .filter(p=>p.kind==='Combat'&&p.mission==='Attack'&&p.at<=now&&
    p.participants?.some(a=>a.side==='Attacker'&&a.owner===player))
  .sort((a,b)=>a.at-b.at) : []
 applyRaids(bodies,battles)
 for(const t of bodies.values())if(t.fleet?.uncertain)delete t.fleet
 for(const f of best.values()){
  const key=(f.kind==='moon'?'Moon':'Planet')+':'+f.coords
  const t=bodies.get(key)
  if(t&&(t.id!==f.id||t.owner!==f.owner))continue
  if(t)t.lastFleet=f
  else {
   const {data,value,...world}=f
   bodies.set(key,{...world,lastFleet:f,memoryOnly:true})
  }
 }
 for(const f of destroyed.values()){
  if(best.has(f.owner))continue
  const key=(f.kind==='moon'?'Moon':'Planet')+':'+f.coords
  const t=bodies.get(key)
  if(!t)bodies.set(key,{...f,memoryOnly:true})
  else if(t.owner===f.owner&&t.id===f.id)t.destroyedAt=f.destroyedAt
 }
 const targets=[...bodies.values()].map(t=>({...t,debris:debris(t.fleet?.data)}))
 const latest=latestFlights(flights)
 markIntercepts(latest,battles,now)
 return {targets,flights:latest,attacks:weeklyAttacks(reports,now,player)}
}
