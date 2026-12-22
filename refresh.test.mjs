import test from 'node:test'
import assert from 'node:assert/strict'
import {refreshQueue} from './refresh.mjs'
test('one fresh read after a scheduled run, per login, respecting backoff',async()=>{
 const calls=[],retry=Date.now()+60000
 let done
 const q=refreshQueue(async (name,manual)=>{
   calls.push([name,manual])
   if(name==='b')throw {retry}
   if(!manual) await new Promise(resolve=>done=resolve)
   return {count:1}
 })
 const bg=q.run('a'),first=q.pull('a')
 assert.equal(q.pull('a'),first)
 assert.deepEqual(await q.pull('b'),{retry})
 assert.deepEqual(await q.pull('b'),{retry})
 done()
 await bg
 assert.deepEqual(await first,{count:1})
 assert.deepEqual(calls,[['a',false],['b',true],['a',true]])
})
