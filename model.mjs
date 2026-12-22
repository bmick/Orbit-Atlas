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
export function intel(reports,now=Date.now()){
 const bodies=new Map(),flights=[]
 for(const {payload:p,header:h,player_names:names,source} of reports){
  const at=p.observed_at??p.observation?.report?.at??h.observed_at
  if(!ttl[p.kind]||at+ttl[p.kind]<=now)continue
  if(p.kind==='Phalanx'){
   const r=p.observation?.report
   if(r)flights.push({by:source,coords:coords(r.target.coordinates),at,rows:r.rows})
   continue
  }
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
  }
 }
 const targets=[...bodies.values()].map(t=>({...t,debris:debris(t.fleet?.data)}))
 return {targets,flights}
}
