import express from 'express'
import {timingSafeEqual,createHash} from 'node:crypto'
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
 res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'})
 next()
})
app.get('/health',async(req,res)=>{await db.query('SELECT 1');res.send('ok')})
await mount(app,db)
app.get('/',(req,res)=>res.redirect('/recon/'))

const running=new Set(),paused=new Set(),retry=new Map()
const digest=x=>createHash('sha256').update(x).digest()
app.use(['/api','/haul','/haul.html','/intel','/intel.html'],(req,res,next)=>{
 res.set('Cache-Control','private, no-store')
 if(!Object.keys(users).length)return res.status(401).send('Private views require a configured Orbit connection. Public rankings: /recon/')
 const auth=req.headers.authorization||''
 const s=auth.startsWith('Basic ')?Buffer.from(auth.slice(6),'base64').toString():''
 const split=s.indexOf(':'),login=s.slice(0,split)
 if(split>0&&Object.hasOwn(users,login)&&timingSafeEqual(digest(users[login].password),digest(s.slice(split+1)))){
  req.login=login;return next()
 }
 if(!req.headers['x-atlas-overlay'])res.set('WWW-Authenticate','Basic realm="Orbit Atlas"')
 res.sendStatus(401)
})
app.use(express.static('public',{extensions:['html']}))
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
