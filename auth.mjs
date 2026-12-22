import express from 'express'
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'

const digest=s=>createHash('sha256').update(s).digest()
const lifetime=24*60*60*1000
const loginPage=fileURLToPath(new URL('./login.html',import.meta.url))

function destination(value){
  try {
    const url=new URL(value,'https://atlas.invalid')
    if(url.origin==='https://atlas.invalid' && ['/haul','/intel','/recon/','/welcome'].includes(url.pathname))
      return url.pathname+url.search+url.hash
  } catch {}
  return '/haul'
}

export function auth(app,users,production,needsKey=()=>false,accounts){
  // One Render instance. Restarting it also revokes outstanding sessions.
  const sessions=new Map(), attempts=new Map(),signups=new Map()
  const cookie=production?'__Host-atlas':'atlas'
  const flags={httpOnly:true,secure:production,sameSite:'lax',path:'/'}
  const token=req=>req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1)
  setInterval(()=>{
    for(const map of [sessions,attempts,signups])
      for(const [key,row] of map)if(row.until<=Date.now())map.delete(key)
  },60000).unref()
  app.use(['/signup','/welcome','/welcome.html','/login','/logout','/session','/api','/haul','/intel','/haul.html','/intel.html'],(req,res,next)=>{
    res.set('Cache-Control','private, no-store')
    const session=sessions.get(token(req))
    if(session?.until>Date.now())req.login=session.login
    if(req.method==='POST' && req.headers.origin!==(production?'https://':'http://')+req.headers.host)
      return res.sendStatus(403)
    next()
  })
  app.get('/session',(req,res)=>res.json({login:req.login??null}))
  app.get('/login',(req,res)=>{
    if(req.login&&needsKey(req.login))return res.redirect('/welcome')
    if(req.login)return res.redirect(destination(req.query.next))
    res.set('Content-Security-Policy',"default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
    res.sendFile(loginPage)
  })
  function signIn(req,res,login,dest){
    sessions.delete(token(req))
    const id=randomBytes(32).toString('hex')
    sessions.set(id,{login,until:Date.now()+lifetime})
    res.cookie(cookie,id,{...flags,maxAge:lifetime}).redirect(303,needsKey(login)?'/welcome':dest)
  }
  const address=req=>production?req.headers['x-forwarded-for']?.split(',').at(-1).trim()||req.ip:req.ip
  const form=express.urlencoded({extended:false,limit:'4kb'})
  app.get('/signup',(req,res)=>{
    if(req.login)return res.redirect(needsKey(req.login)?'/welcome':'/haul')
    if(!accounts?.enabled)return res.status(503).send('Registration is temporarily unavailable.')
    res.set('Content-Security-Policy',"default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
    res.sendFile(fileURLToPath(new URL('./signup.html',import.meta.url)))
  })
  app.post('/signup',form,async(req,res)=>{
    if(req.login)return res.redirect(303,'/welcome')
    if(!accounts?.enabled)return res.sendStatus(503)
    const ip=address(req)
    let attempt=signups.get(ip)
    if(!attempt||attempt.until<=Date.now()){
      attempt={count:0,until:Date.now()+600000}
      signups.set(ip,attempt)
    }
    const deny=error=>res.redirect(303,'/signup?error='+error)
    if(++attempt.count>8)return deny('limit')
    const {username,password,confirm}=req.body??{}
    const name=typeof username==='string'?username.trim():''
    if(password!==confirm)return deny('mismatch')
    const error=await accounts.register(name,password)
    if(error)return deny(error)
    signIn(req,res,name.toLowerCase(),'/welcome')
  })
  app.post('/login',form,async(req,res)=>{
    const {username,password,next}=req.body??{}
    const name=typeof username==='string'?username.trim():''
    const login=Object.hasOwn(users,name)?name:name.toLowerCase()
    const dest=destination(next)
    const deny=error=>res.redirect(303,'/login?'+new URLSearchParams({error,next:dest}))
    const ip=address(req)
    const now=Date.now()
    let attempt=attempts.get(ip)
    if(!attempt || attempt.until<=now){
      attempt={count:0,until:now+600000}
      attempts.set(ip,attempt)
    }
    if(attempt.count>=12)return deny('limit')
    const user=Object.hasOwn(users,login)?users[login]:null
    attempt.count++
    const value=typeof password==='string'?password:''
    const matches=user&&!user.registered?timingSafeEqual(digest(value),digest(user.password)):await accounts?.verify(login,value)
    if(matches!==true || !user){
      return deny('invalid')
    }
    attempts.delete(ip)
    signIn(req,res,login,dest)
  })
  app.post('/logout',(req,res)=>{
    sessions.delete(token(req))
    res.clearCookie(cookie,flags).redirect(303,'/recon/')
  })
  app.use('/api',(req,res,next)=>req.login?next():res.sendStatus(401))
  for(const page of ['haul','intel','welcome']){
    app.get(['/'+page,'/'+page+'.html'],(req,res)=>{
      if(!req.login)return res.redirect('/login?next='+encodeURIComponent('/'+page+new URL(req.originalUrl,'http://localhost').search))
      if(page!=='welcome'&&needsKey(req.login))return res.redirect('/welcome')
      if(page==='welcome')res.set('Content-Security-Policy',"default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
      res.sendFile(fileURLToPath(new URL('./public/'+page+'.html',import.meta.url)))
    })
  }
}
