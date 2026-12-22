import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {init,load,save} from './store.mjs'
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
