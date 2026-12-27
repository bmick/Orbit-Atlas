import {accounts} from './accounts.mjs'
import {setupKeys} from './keys.mjs'
import express from 'express'
import {auth} from './auth.mjs'
import {mkdir} from 'node:fs/promises'
import {init,load,sync,purge,readIntel,ownMoons} from './store.mjs'
import {haul} from './model.mjs'
import {refreshQueue} from './refresh.mjs'
import {mount} from './recon/index.mjs'
const env=process.env, production=env.NODE_ENV==='production'||!!env.RENDER
if(production&&!env.DATABASE_URL)throw Error('DATABASE_URL required')
const users=Object.assign(Object.create(null),JSON.parse(env.ATLAS_USERS||'{}'))
for(const u of Object.values(users))if(typeof u.password!=='string'||u.password.length<16)throw Error('Use a unique random Orbit Archives password of at least 16 characters')
if(!production)env.RECON_SYNC??='off'
if(!env.DATABASE_URL)await mkdir('data',{recursive:true,mode:0o700})
const db=env.DATABASE_URL?new (await import('pg')).Pool({connectionString:env.DATABASE_URL,max:4}):new (await import('@electric-sql/pglite')).PGlite('data/db')
await init(db)
if(env.RENDER_SERVICE_ID==='srv-dckscprl550s73fee7v0' && Date.now()<Date.parse('2026-12-27T02:00:00Z')){
 const {runMaintenance}=await import('./maintenance.mjs')
 await runMaintenance(db,users)
}
const app=express()
app.disable('x-powered-by')
app.use((req,res,next)=>{
 if(!production&&!['localhost','127.0.0.1','[::1]'].includes(req.hostname))return res.sendStatus(403)
 res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY'})
 next()
})
app.use(async(req,res,next)=>{
 const host=req.hostname?.toLowerCase()
 if(host!=='micksbreakfastspot.com'&&host!=='www.micksbreakfastspot.com')return next()
 const {breakfast}=await import('./breakfast/shared.mjs')
 return breakfast(req,res,db)
})
app.get('/health',async(req,res)=>{await db.query('SELECT 1');res.send('ok')})
await mount(app,db)
await purge(db)
setInterval(()=>purge(db).catch(()=>console.error('Retention job failed')),60000).unref()
app.get('/',(req,res)=>res.redirect('/recon/'))

const {running,paused,run,pull}=refreshQueue((login,manual)=>sync(db,login,users[login],manual))
const registry=await accounts(db,users,env.ARCHIVES_KEY_SECRET)
auth(app,users,production,login=>!users[login].key,registry)
const scheduled=new Set()
function schedule(login){
 if(scheduled.has(login))return
 scheduled.add(login)
 setInterval(()=>run(login),300000).unref()
}
await setupKeys(app,db,users,{run,paused,schedule})
app.use('/api',(req,res,next)=>users[req.login].key?next():res.status(409).json({setup:true}))
app.post('/api/refresh',async(req,res)=>{
 const state=await pull(req.login)
 res.status(state.paused?403:state.retry?429:state.failed?502:200).json(state)
})
app.get(/\.(css|js|webp)$/,express.static('public'))
for(const type of ['haul','intel'])app.get('/api/'+type,async(req,res)=>{
 const login=req.login,c=(await db.query('SELECT * FROM connections WHERE login=$1',[login])).rows[0]
 const items=c?await load(db,c.scope,type==='haul'):[]
 const moons=type==='intel' && req.get('x-atlas-overlay')==='1' && !paused.has(login) ? ownMoons(users[login],c?.scope) : undefined
 res.json({moons,...(type==='haul'?{rows:haul(items,c?.player)}:await readIntel(db,c?.scope,items,c?.player)),updatedAt:Number(c?.updated)||null,syncing:running.has(login),complete:!!c?.complete,paused:paused.has(login)})
})
app.use((err,req,res,next)=>{console.error('Request failed',err.code||err.name);res.sendStatus(500)})
app.listen(Number(env.PORT||3010),production?'0.0.0.0':'127.0.0.1',()=>console.log('Orbit Archives ready on port',env.PORT||3010))
Object.keys(users).filter(name=>users[name].key).forEach((name,i)=>{
 setTimeout(()=>{void run(name);schedule(name)},i*3000)
})
