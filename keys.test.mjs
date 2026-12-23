import {accounts} from './accounts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {PGlite} from '@electric-sql/pglite'
import {auth} from './auth.mjs'
import {setupKeys} from './keys.mjs'
import {init,sync,ownMoons} from './store.mjs'
import {refreshQueue} from './refresh.mjs'

test('beta login, private binding, first import and restart',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  await init(db)
  const password='example-only-123456789'
  const users={alice:{password},bob:{password},existing:{password,key:'managed'}}
  const app=express()
  const secret='test-only-key-material'.repeat(2)
  const registry=await accounts(db,users,secret)
  auth(app,users,false,name=>!users[name].key,registry)
  const queue=refreshQueue((name,latest)=>sync(db,name,users[name],latest))
  const scheduled=new Set()
  await setupKeys(app,db,users,{...queue,schedule:login=>scheduled.add(login)})
  const server=app.listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const origin='http://127.0.0.1:'+server.address().port
  const request=globalThis.fetch
  const key='orbit_key_test_only_12345'
  let pages=0,overviewMode="normal"
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.ok(url.startsWith('https://orbitimperium.com/'))
    if(options.headers.authorization.endsWith('invalid'))return new Response(null,{status:403})
    if(url.includes('binding?'))return Response.json({binding:{universe:users.alice.universe,epoch:'season',player:options.headers.authorization==='Bearer '+key?'one':'two'}})
    if(url.endsWith('/overview')){
      if(overviewMode==='forbidden')return new Response(null,{status:403})
      const {binding,request_id}=JSON.parse(options.body)
      const coordinates={galaxy:1,system:19,position:5}
      const moon={kind:'Moon',id:'moon',moon:{parent:'planet'},coordinates,levels:{SensorPhalanx:5},amounts:{metal:999}}
      return Response.json({binding,request_id,sampled_at:Date.now(),bodies:overviewMode==='empty'?[]:[
        {id:'planet',kind:'Planet',coordinates},moon,{...moon,id:'other',moon:{parent:'missing'}}]})
    }
    pages++
    return Response.json({data:{items:[],has_more:false}})
  })
  const login=async username=>{
    const r=await request(origin+'/login',{method:'POST',headers:{origin},body:new URLSearchParams({username,password}),redirect:'manual'})
    assert.equal(r.headers.get('location'),users[username].key?'/haul':'/welcome')
    return r.headers.get('set-cookie').split(';')[0]
  }
  const post=(cookie,login,key,source=origin)=>request(origin+'/api/connection',{method:'POST',headers:{cookie,origin:source,'content-type':'application/json'},body:JSON.stringify({login,key})})
  const alice=await login('alice'),bob=await login('bob')
  assert.equal((await request(origin+'/welcome',{redirect:'manual'})).status,302)
  assert.match(await (await request(origin+'/welcome',{headers:{cookie:alice}})).text(),/Welcome to Orbit Archives/)
  assert.equal((await post('','alice',key)).status,401)
  assert.equal((await post(alice,'alice',key,'https://elsewhere.example')).status,403)
  assert.equal((await post(alice,'bob',key)).status,409)
  assert.equal((await post(await login('existing'),'existing',key)).status,409)
  assert.equal((await post(bob,'bob',key+'invalid')).status,422)
  assert.equal((await post(alice,'alice',key)).status,202)
  await queue.running.get('alice')
  assert.equal(pages,1)
  const scope=users.alice.universe+'/season/one'
  const moons=ownMoons(users.alice,scope)
  assert.equal(moons.length,1)
  assert.equal(moons[0].buildings.data.SensorPhalanx,5)
  assert.equal(moons[0].coords,'1:19:5')
  assert.equal(moons[0].amounts,undefined)
  assert.deepEqual(ownMoons(users.bob,scope),[])
  assert.deepEqual(ownMoons(users.alice,scope+'-other'),[])
  overviewMode='empty'
  await queue.run('alice',true)
  assert.deepEqual(ownMoons(users.alice,scope),[])
  overviewMode='forbidden'
  assert.equal((await queue.run('alice',true)).count,0)
  assert.equal(queue.paused.has('alice'),false)
  assert.equal((await post(alice,'alice',key+'other')).status,409)
  assert.equal(users.alice.key,key)
  assert.equal(users.bob.key,undefined)
  const row=(await db.query('select sealed from orbit_keys')).rows[0]
  assert.ok(!row.sealed.includes(key))
  const signup=(username,confirm=password,source=origin)=>request(origin+'/signup',{method:'POST',headers:{origin:source},body:new URLSearchParams({username,password,confirm}),redirect:'manual'})
  assert.equal((await signup('newbie',password,'https://elsewhere.example')).status,403)
  assert.equal((await signup('Newbie','wrong')).headers.get('location'),'/signup?error=mismatch')
  assert.equal((await signup('ALICE')).headers.get('location'),'/signup?error=taken')
  const signed=await signup('Newbie')
  assert.equal(signed.headers.get('location'),'/welcome')
  assert.equal((await signup('newbie')).headers.get('location'),'/signup?error=taken')
  const cookie=signed.headers.get('set-cookie').split(';')[0]
  assert.equal((await post(cookie,'newbie',key)).status,409)
  assert.equal((await post(cookie,'newbie',key+'other')).status,202)
  await queue.running.get('newbie')
  assert.ok(scheduled.has('newbie'))
  assert.equal(users.newbie.password,undefined)
  assert.equal((await request(origin+'/login',{method:'POST',headers:{origin},body:new URLSearchParams({username:'newbie',password:'wrong'}),redirect:'manual'})).headers.has('set-cookie'),false)
  await login('newbie')
  const restarted={alice:{password},bob:{password}}
  const restored=await accounts(db,restarted,secret)
  assert.equal(await restored.verify('newbie',password),true)
  await setupKeys(express(),db,restarted,queue)
  assert.equal(restarted.newbie.key,key+'other')
  assert.equal(restarted.alice.key,key)
  assert.equal(restarted.bob.key,undefined)
  await login('alice')
})
