import {createInterface} from 'node:readline/promises'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {Writable} from 'node:stream'
import {chdir} from 'node:process'
import {fileURLToPath} from 'node:url'
chdir(fileURLToPath(new URL('.',import.meta.url)))
if(process.env.RENDER||process.env.DATABASE_URL)throw Error('Local-only launcher')
const universe='d0cc4915-5e59-4b1b-a223-df1e2048ef18'
const quiet=new Writable({write(c,e,done){done()}})
const rl=createInterface({input:process.stdin,output:quiet,terminal:true})
console.log('Orbit Archives • Andromeda\nPaste your read-only Orbit key (hidden) and press Enter, or leave blank for public Recon only.')
const key=(await rl.question('')).trim()
rl.close()
const password=randomBytes(18).toString('hex')
if(key)console.log('Local sign-in for this session only: atlas / '+password)
Object.assign(process.env,{PORT:'3010',NODE_ENV:'development',RECON_SYNC:'on',
 ATLAS_USERS:JSON.stringify(key?{atlas:{password,key,universe}}:{})})
const url='http://127.0.0.1:3010/'+(key?'haul':'recon/')
console.log('Opening '+url+' when ready. Keep this terminal open. Initial report imports can take several minutes.')
if(process.platform==='win32'){
 const timer=setInterval(async()=>{
  try{
   if((await fetch('http://127.0.0.1:3010/health')).ok){
    clearInterval(timer)
    spawn('explorer.exe',[url],{stdio:'ignore',detached:true}).unref()
   }
  }catch{}
 },1500)
 timer.unref()
}
await import('./server.mjs')
