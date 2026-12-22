import {test} from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {auth} from './auth.mjs'

test('private pages, session isolation, safe redirects and logout',async t=>{
  const app=express()
  const password='temporary-test-value'
  auth(app,{first:{password},second:{password}},false)
  app.get('/api/me',(req,res)=>res.send(req.login))
  const server=app.listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const origin='http://127.0.0.1:'+server.address().port
  const get=(path,cookie='')=>fetch(origin+path,{headers:{cookie},redirect:'manual'})
  const post=(path,data,cookie='',source=origin)=>fetch(origin+path,{method:'POST',headers:{cookie,origin:source},body:new URLSearchParams(data),redirect:'manual'})
  assert.equal((await get('/intel?view=prime')).headers.get('location'),'/login?next=%2Fintel%3Fview%3Dprime')
  assert.equal((await get('/api/me')).status,401)
  assert.equal((await post('/login',{username:'first',password:'wrong'})).headers.has('set-cookie'),false)
  const a=await post('/login',{username:'first',password,next:'/intel?view=prime'})
  assert.equal(a.headers.get('location'),'/intel?view=prime')
  const b=await post('/login',{username:'second',password,next:'//outside.example'})
  assert.equal(b.headers.get('location'),'/haul')
  const cookies=[a,b].map(r=>r.headers.get('set-cookie').split(';')[0])
  const who=async c=>(await get('/api/me',c)).text()
  assert.deepEqual(await Promise.all(cookies.map(who)),['first','second'])
  assert.equal((await post('/logout',{},cookies[0],'https://outside.example')).status,403)
  assert.equal(await who(cookies[0]),'first')
  await post('/logout',{},cookies[0])
  assert.equal((await get('/api/me',cookies[0])).status,401)
  assert.equal(await who(cookies[1]),'second')
})
