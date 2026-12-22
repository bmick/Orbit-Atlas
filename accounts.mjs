import {randomBytes,scrypt,timingSafeEqual,createHmac} from 'node:crypto'
import {promisify} from 'node:util'

const derive=promisify(scrypt)
const hash=(password,salt)=>derive(password,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024})

export async function accounts(db,users,secret){
  await db.query('CREATE TABLE IF NOT EXISTS archive_accounts(login text PRIMARY KEY, salt text NOT NULL, verifier text NOT NULL)')
  const reserved=new Set(Object.keys(users).map(x=>x.toLowerCase()))
  // A removed legacy login must never expose its old report archive to a new signup.
  for(const {login} of (await db.query('SELECT login FROM connections')).rows)reserved.add(login.toLowerCase())
  const enabled=!!secret && secret.length>=32
  function attach(login){
    const user={registered:true}
    if(enabled)user.keySecret=createHmac('sha256',secret).update('orbit-key:'+login).digest()
    users[login]=user
    reserved.add(login)
    return user
  }
  for(const {login} of (await db.query('SELECT login FROM archive_accounts')).rows){
    if(Object.hasOwn(users,login))throw Error('Account already exists in ATLAS_USERS')
    attach(login)
  }
  let pending=0
  async function limited(fn){
    if(pending>=3)return 'busy'
    pending++
    try{return await fn()}finally{pending--}
  }
  return {
    enabled,
    register(name,password){
      if(!enabled)return 'busy'
      const login=name.toLowerCase()
      if(!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(login)||Object.hasOwn(Object.prototype,login))return 'username'
      if(typeof password!=='string'||password.trim().length<15||password.length>128)return 'password'
      if(reserved.has(login))return 'taken'
      return limited(async()=>{
        const salt=randomBytes(16).toString('hex')
        const verifier=(await hash(password,salt)).toString('hex')
        const result=await db.query('INSERT INTO archive_accounts(login,salt,verifier) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING login',[login,salt,verifier])
        if(!result.rows.length)return 'taken'
        attach(login)
        return null
      })
    },
    verify(login,password){
      return limited(async()=>{
        const {rows:[row]}=await db.query('SELECT salt,verifier FROM archive_accounts WHERE login=$1',[login])
        const derived=await hash(password,row?.salt??'0'.repeat(32))
        return !!row&&timingSafeEqual(derived,Buffer.from(row.verifier,'hex'))
      })
    }
  }
}
