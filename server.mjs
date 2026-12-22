import express from 'express'
import {auth} from './auth.mjs'
import {mkdir} from 'node:fs/promises'
import {init,load,sync} from './store.mjs'
import {haul,intel} from './model.mjs'
import {mount} from './recon/index.mjs'
const env=process.env, production=env.NODE_ENV==='production'||!!env.RENDER
if(production&&!env.DATABASE_URL)throw Error('DATABASE_URL required')
const users=JSON.parse(env.ATLAS_USERS||'{}')
for(const u of Object.values(users))if(typeof u.password!=='string'||u.password.length<16)throw Error('Use a unique random Atlas password of at least 16 characters')
if(!production)env.RECON_SYNC??='off'
if(!env.DATABASE_URL)await mkdir('data',{recursive:true,mode:0o700})
const db=env.DATABASE_URL?new (await import('pg')).Pool({connectionString:env.DATABASE_URL,max:4}):new (await import('@electric-sql/pglite')).PGlite('data/db')
await init(db)
const app=express()
app.disable('x-powered-by')
const purge=()=>db.query('DELETE FROM reports WHERE expires <= $1',[Date.now()])
await purge()
setInterval(()=>purge().catch(()=>console.error('Retention job failed')),60000).unref()
app.use((req,res,next)=>{
 if(!production&&!['localhost','127.0.0.1','[::1]'].includes(req.hostname))return res.sendStatus(403)
 res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY'})
 next()
})
app.get('/health',async(req,res)=>{await db.query('SELECT 1');res.send('ok')})
await mount(app,db)
app.get('/',(req,res)=>res.redirect('/recon/'))

const running=new Set(),paused=new Set(),retry=new Map()
auth(app,users,production)
app.get(/\.(css|js)$/,express.static('public'))
for(const type of ['haul','intel'])app.get('/api/'+type,async(req,res)=>{
 const login=req.login,c=(await db.query('SELECT * FROM connections WHERE login=$1',[login])).rows[0]
 const items=c?await load(db,c.scope,type==='haul'):[]
 res.json({...(type==='haul'?{rows:haul(items,c?.player)}:intel(items)),updatedAt:Number(c?.updated)||null,syncing:running.has(login),complete:!!c?.complete,paused:paused.has(login)})
})
app.use((err,req,res,next)=>{console.error('Request failed',err.code||err.name);res.sendStatus(500)})
app.listen(Number(env.PORT||3010),production?'0.0.0.0':'127.0.0.1',()=>console.log('Orbit Atlas ready on port',env.PORT||3010))
async function run(login,user){
 if(running.has(login)||paused.has(login)||retry.get(login)>Date.now())return
 running.add(login)
 try{await sync(db,login,user)}catch(e){
  if([401,403].includes(e.status))paused.add(login)
  if(e.retry)retry.set(login,e.retry)
  console.error('Private sync failed',e.status||e.name)
 }finally{running.delete(login)}
}
Object.entries(users).forEach(([name,u],i)=>{
 setTimeout(()=>{void run(name,u);setInterval(()=>run(name,u),300000).unref()},i*3000)
})
