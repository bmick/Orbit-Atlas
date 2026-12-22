import express from 'express'
import {randomBytes,scrypt,createCipheriv,createDecipheriv} from 'node:crypto'
import {promisify} from 'node:util'
import {bind} from './store.mjs'

const derive=promisify(scrypt)
const andromeda='d0cc4915-5e59-4b1b-a223-df1e2048ef18'
const aad=(login,user)=>Buffer.from(JSON.stringify([login,user.universe]))

async function seal(login,user,key){
  const salt=randomBytes(16),iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',await derive(user.keySecret??user.password,salt,32),iv)
  cipher.setAAD(aad(login,user))
  const data=Buffer.concat([cipher.update(key,'utf8'),cipher.final()])
  return Buffer.concat([salt,iv,cipher.getAuthTag(),data]).toString('base64')
}
async function open(login,user,value){
  const buf=Buffer.from(value,'base64')
  const decipher=createDecipheriv('aes-256-gcm',await derive(user.keySecret??user.password,buf.subarray(0,16),32),buf.subarray(16,28))
  decipher.setAAD(aad(login,user))
  decipher.setAuthTag(buf.subarray(28,44))
  return Buffer.concat([decipher.update(buf.subarray(44)),decipher.final()]).toString('utf8')
}

export async function setupKeys(app,db,users,{run,paused,schedule}){
  await db.query('CREATE TABLE IF NOT EXISTS orbit_keys(login text PRIMARY KEY REFERENCES connections(login), sealed text NOT NULL)')
  const managed=new Set(), busy=new Set(), retry=new Map()
  for(const [login,user] of Object.entries(users)){
    user.universe??=andromeda
    if(user.key){managed.add(login);continue}
    const row=(await db.query('SELECT sealed FROM orbit_keys WHERE login=$1',[login])).rows[0]
    if(row){
      try{user.key=await open(login,user,row.sealed)}
      catch{console.warn('Orbit key needs re-entry after credentials changed')}
    }
  }
  app.get('/api/connection',(req,res)=>{
    const login=req.login
    res.json({login,connected:!!users[login].key,managed:managed.has(login)})
  })
  app.post('/api/connection',express.json({limit:'2kb'}),async(req,res)=>{
    const login=req.login,user=users[login]
    user.universe??=andromeda
    if(user.registered&&!user.keySecret)return res.sendStatus(503)
    const key=typeof req.body?.key==='string'?req.body.key.trim():''
    if(req.body?.login!==login||managed.has(login)||busy.has(login))return res.sendStatus(409)
    if(!/^orbit_key_[A-Za-z0-9_-]{10,256}$/.test(key))return res.sendStatus(400)
    if(retry.get(login)>Date.now())return res.sendStatus(429)
    busy.add(login)
    try{
      const result=await bind(db,login,{universe:user.universe,key},true)
      if(result.retry)return res.sendStatus(429)
      const sealed=await seal(login,user,key)
      await db.query('INSERT INTO orbit_keys(login,sealed) VALUES($1,$2) ON CONFLICT(login) DO UPDATE SET sealed=excluded.sealed',[login,sealed])
      user.key=key
      paused.delete(login)
      schedule?.(login)
      void run(login)
      res.sendStatus(202)
    }catch(e){
      if(e.status===409||e.code==='23505')return res.sendStatus(409)
      if(e.status===401||e.status===403){
        retry.set(login,e.retryAfter||Date.now()+2000)
        return res.sendStatus(422)
      }
      if(e.retry)retry.set(login,e.retry)
      res.sendStatus(e.status===429?429:503)
    }finally{busy.delete(login)}
  })
}
