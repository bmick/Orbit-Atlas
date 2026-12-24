import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {init,load,save,readIntel,purge} from './store.mjs'
import {intel,haul,day} from './model.mjs'
const now=Date.now()
const coordinates={galaxy:1,system:12,position:3}
const spy=(age,ships,body='a')=>({header:{id:String(age)},payload:{kind:'Espionage',observed_at:now-age,target:{coordinates,body,kind:'Planet'},fleet:ships===null?{visibility:'Unknown'}:{visibility:'Known',value:ships?[{count:ships,item:{id:'LargeCargo'}}]:[]}}})
test('partial and empty fleet sightings are distinct; colonies and expiry isolate data',()=>{
 const old=spy(day,2)
 assert.equal(intel([old,spy(0,null)],now).targets[0].debris.metal,6000)
 assert.equal(intel([spy(0,0),old],now).targets[0].debris.metal,0)
 assert.equal(intel([spy(0,null,'new'),old],now).targets[0].debris,null)
 assert.equal(intel([spy(28*day,5)],now).targets.length,0)
})
test('only solo attacker proceeds and actual harvest count, never existing cargo',()=>{
 const amount=n=>({metal:String(n*1e6),crystal:'0',deuterium:'0'})
 const attack={header:{id:'a'},payload:{kind:'Combat',participants:[{side:'Attacker',owner:'A'}],target:coordinates,loot:amount(10)}}
 const rec={header:{id:'b'},payload:{kind:'Harvested',destination_coordinates:coordinates,cargo:amount(200),harvested:amount(50)}}
 assert.deepEqual(haul([attack,rec],'A').map(r=>r.metal),[10,50])
 assert.equal(haul([attack],'B').length,0)
})
test('private scopes, retention and duplicate imports',async()=>{
 const db=new PGlite()
 try{
 await init(db)
 for(const r of [spy(day,10),spy(day,10),spy(29*day,10),{header:{id:'ph',observed_at:now-8*day},payload:{kind:'Phalanx'}}])await save(db,'A',r)
 assert.equal((await load(db,'A',false)).length,1)
 assert.equal((await load(db,'B',false)).length,0)
 assert.equal((await db.query('select id from reports')).rows.length,1)
 await save(db,'u/e/alice',spy(0,5))
 await db.query("insert into alliance_readers values ('u/e/bob','team'),('u/old/charlie','team')")
 assert.equal((await load(db,'u/e/bob',false)).length,0)
 await db.query("insert into alliance_intel values ('team','u/e/alice','0')")
 assert.equal((await load(db,'u/e/bob',false))[0].source,'Alliance')
 assert.equal((await load(db,'u/e/bob',true)).length,0)
 assert.equal((await load(db,'u/old/charlie',false)).length,0)
 assert.equal((await load(db,'u/e/other',false)).length,0)
 await db.query("delete from reports where scope='u/e/alice'")
 assert.equal((await load(db,'u/e/bob',false)).length,0)
 }finally{await db.close()}
})

test('phalanx separates close arrivals, repeated observations and unconfirmed outcomes',()=>{
 const eta=now-600000
 const row={owner:{id:'B'},mission:'Deploy',phase:'Outbound',deadline:{at:eta},
  endpoints:{effective_destination:{coordinates,kind:'Planet'}},ships:[{ship_type:'LargeCargo',count:'10'}]}
 const scan={header:{},payload:{kind:'Phalanx',observation:{report:{at:eta-1000,target:{coordinates},
  rows:[row,row,{...row,deadline:{at:eta+270000}},{...row,deadline:{at:now}}]}}}}
 const defender=n=>({owner:'B',side:'Defender',units:n?[{item:{kind:'Ship',id:'LargeCargo'},count:String(n)}]:[]})
 const battle=(at,n,left)=>({header:{},payload:{kind:'Combat',at,mission:'Attack',target:coordinates,target_kind:'Planet',
  participants:[{owner:'A',side:'Attacker'},defender(n)],survivors:[defender(left)]}})
 const results=(...reports)=>intel([scan,...reports],now,'A').flights[0].rows.map(r=>r.intercept)
 assert.deepEqual(results(battle(eta+2000,10,0),battle(eta+271000,0,0)),['crashed','crashed','missed',undefined])
 assert.ok(results(battle(eta-1,10,0),battle(eta+500,10,2)).every(x=>!x))
 assert.ok(results().every(x=>!x))
})

function observed(age,n,position=3,metal=0){
 const r=spy(age,n,'body'+position)
 Object.assign(r.payload.target,{owner:'P',coordinates:{...coordinates,position}})
 r.payload.resources={visibility:'Known',value:{metal:String(metal*1e6),crystal:'0',deuterium:'0'}}
 return r
}
test('one mobile lead follows the player without inflating current loot or debris',()=>{
 const fleet=observed(day,1221,3,1000000), empty=observed(1000,0,3,15), small=observed(500,2,4)
 const scans=[small,empty,fleet]
 const lead=rows=>intel(rows,now).targets.filter(t=>t.lastFleet)
 const [world]=lead(scans)
 assert.equal(world.lastFleet.data.LargeCargo,1221)
 assert.equal(world.resources.data.metal,15)
 assert.equal(world.debris.metal,0)
 assert.deepEqual(lead([...scans,observed(0,1221,5)]).map(t=>t.coords),['1:12:5'])
 const sats=observed(0,9000,6)
 sats.payload.fleet.value[0].item.id='SolarSatellite'
 assert.deepEqual(lead([sats,...scans]),[world])
})
test('private fleet lead survives expiry until a matching score loss; a later scan can restore it',async()=>{
 const db=new PGlite(),scope='u/e/me'
 try{
  await init(db)
  await db.query('CREATE TABLE atlas_public_editions(feed text,epoch text,sampled_at bigint,payload jsonb)')
  const sample=(at,points)=>db.query("INSERT INTO atlas_public_editions VALUES ('players','e',$1,$2)",[at,JSON.stringify({universe:'u',sampled_at:at,players:[{player:'P',points}]})])
  await sample(now-2*day,30000)
  await sample(now,29900)
  const report=observed(day,1000,3,1000000)
  await save(db,scope,report)
  await purge(db,now+28*day)
  const read=async s=>(await readIntel(db,s,[],null,now+28*day)).targets
  const [old]=await read(scope)
  assert.equal(old.lastFleet.data.LargeCargo,1000)
  assert.equal(old.resources,undefined)
  assert.equal(old.debris,null)
  assert.deepEqual(await read('u/e/other'),[])
  await sample(now+day,19000)
  assert.deepEqual(await read(scope),[])
  const fresh=observed(-2*day,1000)
  assert.equal((await readIntel(db,scope,[fresh],null,now+3*day)).targets[0].lastFleet.at,now+2*day)
 }finally{await db.close()}
})

test('Phalanx keeps latest observation per flight, simultaneous twins and true blank scans',()=>{
 const origin={coordinates:{...coordinates,system:1},kind:'Planet'}
 const row={owner:{id:'P'},mission:'Deploy',phase:'Outbound',deadline:{at:now+1000},
  endpoints:{effective_origin:origin,effective_destination:{coordinates,kind:'Planet'}},
  ships:[{ship_type:'SmallCargo',count:'1000'},{ship_type:'LargeCargo',count:'200'},{ship_type:'EspionageProbe',count:'3'}]}
 const scan=(at,rows)=>({header:{},payload:{kind:'Phalanx',observation:{report:{at,target:{coordinates},rows}}}})
 const latest={...row,ships:row.ships.slice().reverse()}
 const reports=[scan(now-300,[row,row]),scan(now-100,[latest,latest]),scan(now-200,[row,{...row,deadline:{at:now+2000}}]),scan(now-50,[])]
 const {flights}=intel(reports,now)
 assert.deepEqual(flights.map(f=>[f.at,f.rows.length]),[[now-50,0],[now-100,2],[now-200,1]])
 assert.deepEqual(flights[1].rows[0].estimate,{metal:1600000,crystal:1601500,deuterium:0,total:3201500,recyclers:161})
 const unknown=scan(now,[{...row,ships:[{ship_type:'Unpriced',count:1}]},{...row,ships:[]}])
 assert.deepEqual(intel([unknown],now).flights[0].rows.map(r=>r.estimate),[null,null])
})

test('personal raids adjust the latest known stock once per report until rescanned',async()=>{
 const db=new PGlite(),scope='u/e/A'
 const scan=observed(12*day,0,3,6000000)
 scan.payload.resources.value.crystal='7000000'
 const raid=(id,age,metal,extra={})=>({header:{id},payload:{
  kind:'Combat',mission:'Attack',target:coordinates,target_kind:'Planet',at:now-age,
  participants:[{side:'Attacker',owner:'A'},{side:'Defender',owner:'P'}],
  loot:{metal:String(metal*1e6),crystal:'5000000',deuterium:'0'},...extra
 }})
 try{
  await init(db)
  const first=raid('first',10*day,3000000)
  for(const r of [scan,first,first,raid('old',12*day,1),raid('moon',day,1,{target_kind:'Moon'}),
   raid('incoming',day,1,{participants:[{side:'Defender',owner:'A'}]}),
   raid('other',day,1,{participants:[{side:'Attacker',owner:'A'},{side:'Defender',owner:'Q'}]})])
    await save(db,scope,r)
  const rows=await load(db,scope,false)
  const read=(...more)=>intel([...more,...rows],now,'A').targets[0]
  assert.equal(read().hitAt,now-10*day)
  assert.deepEqual(read().resources.data,{metal:3000000,crystal:2,deuterium:0})
  const second=raid('second',day,1000000)
  assert.deepEqual(read(second).resources.data,{metal:2000000,crystal:0,deuterium:0})
  assert.equal(read(second).hitAt,now-day)
  const fresh=observed(1000,0,3,4200000)
  assert.equal(read(second,fresh).hitAt,undefined)
  assert.equal(read(second,fresh).resources.data.metal,4200000)
  assert.equal(read(fresh,raid('empty',500,0,{loot:null})).hitAt,now-500)
 }finally{await db.close()}
})

test('weekly attacks include incoming, shared, zero-loot and repeated battles in personal reports only',()=>{
 const attack=(age,extra={})=>({header:{observed_at:now-age},player_names:{P:'Pilot'},
  payload:{kind:'Combat',mission:'Attack',at:now-age,target:coordinates,target_kind:'Planet',
   participants:[{owner:'A',side:'Attacker'},{owner:'P',side:'Defender'}],...extra}})
 const reports=[attack(7*day),attack(7*day+1),attack(-1),attack(day,{mission:'Transport'}),
  {...attack(day),source:'Alliance'},attack(5,{participants:[{owner:'P',side:'Attacker'}]}),
  attack(3,{loot:{metal:'0',crystal:'0',deuterium:'0'}}),attack(3),
  attack(2,{participants:[{owner:'P',side:'Attacker'},{owner:'B',side:'Attacker'},{owner:'A',side:'Defender'}]})]
 const {attacks}=intel(reports,now,'A')
 assert.deepEqual(attacks.map(a=>now-a.at),[2,3,3,7*day])
 assert.equal(attacks[0].defenders[0].name,'You')
 assert.deepEqual(attacks[0].attackers.map(p=>p.id),['P','B'])
 assert.equal(attacks[1].loot.metal,0)
 assert.equal(attacks[2].loot,null)
 assert.equal(attacks[3].defenders[0].name,'Pilot')
 assert.deepEqual(intel(reports,now).attacks,[])
})

const cargo=(small,large)=>[
 {item:{kind:'Ship',id:'SmallCargo'},count:String(small)},
 {item:{kind:'Ship',id:'LargeCargo'},count:String(large)}
]
function cargoScan(age){
 const scan=observed(age,52)
 scan.payload.fleet.value=cargo(762,52)
 return scan
}
function crash(at,extra={}){
 const defender={owner:'P',side:'Defender',units:cargo(762,67)}
 return {header:{id:'combat'},payload:{kind:'Combat',at,mission:'Attack',target_kind:'Planet',
  target:{...coordinates,position:9},participants:[{side:'Attacker',owner:'A',units:[]},defender],
  survivors:[{...defender,units:[]}],permanent_losses:[defender],...extra}}
}
test('a later mobile cargo loss clears the sighting for good, labels it for 48 hours and allows fresh intel',()=>{
 const scan=cargoScan(day),battle=crash(now)
 const view=(at,...more)=>intel([battle,scan,...more],at,'A').targets[0]
 const t=view(now)
 assert.equal(t.destroyedAt,now)
 assert.equal(t.lastFleet,undefined)
 assert.equal(t.fleet,undefined)
 assert.equal(t.debris,null)
 assert.equal(view(now+2*day-1).destroyedAt,now)
 assert.equal(view(now+2*day).destroyedAt,undefined)
 assert.equal(view(now+2*day).lastFleet,undefined)
 assert.equal(view(now+2*day).fleet,undefined)
 const fresh=view(now+1,observed(-1,3))
 assert.equal(fresh.lastFleet.data.LargeCargo,3)
 assert.equal(fresh.destroyedAt,undefined)
 assert.equal(scan.payload.fleet.value[0].count,'762')
})
test('fleet matches require sufficient losses of every type by one owner after the scan',()=>{
 const scan=cargoScan(day)
 const defender=(s,l,owner='P')=>({owner,side:'Defender',units:cargo(s,l)})
 const view=b=>intel([scan,b],now,'A').targets[0]
 for(const battle of [
  crash(now-2*day),crash(now+1),{...crash(now),source:'Alliance'},
  crash(now,{permanent_losses:[defender(761,1000),defender(1,67,'other')]}),
  crash(now,{permanent_losses:[],gross_losses:[defender(762,67)]}),
  crash(now,{permanent_losses:undefined,gross_losses:[defender(762,67)],recovered:[defender(0,16)]}),
  crash(now,{permanent_losses:undefined,survivors:[defender(1,0)]}),
  crash(now,{permanent_losses:undefined,survivors:undefined})
 ]){
  assert.equal(view(battle).lastFleet.data.SmallCargo,762)
  assert.equal(view(battle).destroyedAt,undefined)
 }
 assert.equal(view(crash(now,{permanent_losses:undefined})).destroyedAt,now)
 assert.equal(view(crash(now,{permanent_losses:[defender(762,0),defender(0,52)]})).destroyedAt,now)
})
test('stored fleet memory expires after a kill without deleting combat history or resurrecting an expired scan',async()=>{
 const db=new PGlite(),scope='u/e/A',other='u/e/B'
 try{
  await init(db)
  await db.query('CREATE TABLE atlas_public_editions(feed text,epoch text,sampled_at bigint,payload jsonb)')
  for(const s of [scope,other])await save(db,s,cargoScan(27*day))
  await purge(db,now+day)
  const memory=async s=>(await db.query('SELECT fleet FROM fleet_memory WHERE scope=$1',[s])).rows[0]?.fleet
  assert.equal((await memory(scope)).data.SmallCargo,762)
  const at=now+day+1
  await save(db,scope,crash(at))
  await purge(db,at)
  assert.equal((await memory(scope)).destroyedAt,at)
  assert.equal((await memory(scope)).data,undefined)
  assert.equal((await memory(other)).data.SmallCargo,762)
  assert.equal((await readIntel(db,scope,[],'A',at)).targets[0].destroyedAt,at)
  await purge(db,at+2*day)
  assert.equal(await memory(scope),undefined)
  assert.equal((await load(db,scope,true)).length,1)
  await save(db,scope,cargoScan(2*day))
  await purge(db,at+30*day)
  assert.equal(await memory(scope),undefined)
 }finally{await db.close()}
})

test('combat preview combines fleets per side and shows net losses after repairs',()=>{
 const fleet=(owner,n)=>({owner,side:owner==='A'?'Attacker':'Defender',units:[{item:{kind:'Ship',id:'SmallCargo'},count:String(n)}]})
 const payload={kind:'Combat',mission:'Attack',at:now,participants:[fleet('A',10),fleet('P',760),fleet('P',2)],
  gross_losses:[fleet('A',4),fleet('P',762)],recovered:[fleet('A',1)],rounds:[{},{}],
  debris:{metal:'2000000',crystal:'0',deuterium:'0'}}
 const preview=()=>intel([{header:{},payload}],now,'A').attacks[0]
 assert.equal(preview().rounds,2)
 assert.equal(preview().debris.metal,2)
 assert.deepEqual(preview().defenders[0].units,[{id:'SmallCargo',start:762,lost:762,remaining:0}])
 assert.equal(preview().attackers[0].units[0].remaining,7)
 payload.permanent_losses=[fleet('A',2)]
 assert.equal(preview().attackers[0].units[0].lost,2)
 delete payload.permanent_losses
 delete payload.gross_losses
 assert.equal(preview().attackers[0].units[0].lost,null)
 payload.survivors=[fleet('A',6)]
 assert.equal(preview().attackers[0].units[0].remaining,7)
})
