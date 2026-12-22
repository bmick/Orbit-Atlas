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
// Match a timed intercept, not an unrelated raid later that day.
function markIntercepts(flights,reports,player,now){
 if(!player)return
 const battles=reports.map(r=>r.payload).filter(p=>p.kind==='Combat'&&p.mission==='Attack'&&
   p.at<=now&&p.participants?.some(a=>a.side==='Attacker'&&a.owner===player))
   .sort((a,b)=>a.at-b.at)
 const matches=new Map()
 for(const scan of flights)for(const row of scan.rows){
  const dest=row.endpoints?.effective_destination, eta=row.deadline?.at, owner=row.owner?.id
  if(!dest?.coordinates||!owner||!eta||!row.ships?.length||
     !(row.phase==='Returning'||(row.phase==='Outbound'&&row.mission==='Deploy')))continue
  const combat=battles.find(p=>p.at>=eta&&p.at-eta<=120000&&p.target_kind===dest.kind&&
    p.target&&coords(p.target)===coords(dest.coordinates)&&
    p.participants.some(a=>a.side==='Defender'&&a.owner===owner))
  if(!combat)continue
  // Multiple scans of the same flight must not multiply the ships required.
  if(!matches.has(combat))matches.set(combat,new Map())
  const group=matches.get(combat)
  const key=JSON.stringify([owner,eta,row.endpoints.effective_origin?.body,row.ships])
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
// Allow some rebuilding between daily samples. A drop is evidence, not proof.
export function likelyLost(f,drops){
 return drops.get(f.owner)?.some(d=>d.at>f.at && d.points*1000>=f.value*0.8)??false
}
export function remember(best,f,drops){
 if(!f||likelyLost(f,drops))return
 const prev=best.get(f.owner)
 if(!prev||f.value>prev.value||(f.value===prev.value&&f.at>prev.at))best.set(f.owner,f)
}
export function intel(reports,now=Date.now(),player,drops=new Map(),saved=[]){
 const best=new Map()
 for(const f of saved)remember(best,f,drops)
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
  remember(best,f,drops)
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
   if(k==='fleet'&&f&&likelyLost(f,drops))t[k].uncertain=true
  }
 }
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
 const targets=[...bodies.values()].map(t=>({...t,debris:debris(t.fleet?.data)}))
 markIntercepts(flights,reports,player,now)
 return {targets,flights}
}
