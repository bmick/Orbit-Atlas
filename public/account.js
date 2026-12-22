{
  const form=document.querySelector('#login')
  if(form){
    const params=new URLSearchParams(location.search)
    form.elements.next.value=params.get('next')||'/haul'
    if(params.has('error')){
      const alert=form.querySelector('[role=alert]')
      alert.textContent=params.get('error')==='limit'?'Too many attempts. Try again in 10 minutes.':'Incorrect username or password.'
      alert.hidden=false
    }
  }else{
    const host=document.querySelector('#nav nav')||document.querySelector('header')
    const account=document.createElement('aside')
    account.className='atlas-account'
    host.append(account)
    const link=document.createElement('a')
    link.href='/login'
    link.textContent='Log in'
    account.append(link)
    let current
    async function check(){
      const response=await fetch('/session',{cache:'no-store'})
      if(!response.ok)return
      const {login}=await response.json()
      if(current!==undefined && login!==current)return location.reload()
      current=login
      if(!login || !link.isConnected)return
      const logout=document.createElement('form')
      logout.method='post'
      logout.action='/logout'
      const name=document.createElement('span')
      name.textContent=login
      const button=document.createElement('button')
      button.textContent='Log out'
      logout.append(name,button)
      account.replaceChildren(logout)
    }
    const refresh=()=>check().catch(()=>{})
    refresh()
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  }
}
