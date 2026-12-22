const form=document.querySelector('#connect'),key=document.querySelector('#key')
const statusLine=document.querySelector('#status'),button=form.querySelector('button')
let account
function enable(value){
  button.disabled=key.disabled=!value
}
function expired(){location.replace('/login?next=/welcome')}
async function init(){
  try{
    const r=await fetch('/api/connection')
    if(r.status===401)return expired()
    if(!r.ok)throw Error()
    account=await r.json()
    if(account.connected){
      document.querySelector('h1').textContent='Your Orbit API key'
      document.title='Orbit API key · Orbit Archives'
      button.textContent='Replace key'
    }
    if(account.managed){
      form.querySelector('.entry').hidden=true
      statusLine.textContent='Your key is managed by the site administrator.'
      return
    }
    statusLine.textContent=account.connected?'Connected as '+account.login+'. Use a new key for the same empire.':'Signed in as '+account.login+' · Reports are private by default.'
    enable(true)
  }catch{statusLine.textContent='Could not load your account. Reload this page.'}
}
form.addEventListener('submit',async event=>{
  event.preventDefault()
  if(!account||button.disabled)return
  const value=key.value.trim()
  key.value=''
  enable(false)
  statusLine.textContent='Checking your key with Orbit…'
  try{
    const r=await fetch('/api/connection',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:value,login:account.login})})
    if(r.status===401)return expired()
    if(r.ok){
      statusLine.textContent='Connected. Importing reports…'
      return location.replace('/haul')
    }
    statusLine.textContent=({
      400:'Paste the full key beginning with orbit_key_, not its name.',
      422:'Orbit rejected this key. Copy a valid Andromeda key and try again.',
      409:'Cannot link this empire to this account. Check your login and empire.',
      429:'Orbit is limiting requests. Try again later.'
    })[r.status]||'Could not connect to Orbit. Please try again later.'
  }catch{statusLine.textContent='Connection interrupted. Reload to check your account.'}
  enable(true)
})
init()
