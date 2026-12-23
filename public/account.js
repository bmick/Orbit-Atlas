{
  const form=document.querySelector('#login')
  if(form){
    const params=new URLSearchParams(location.search)
    if(form.elements.next)form.elements.next.value=params.get('next')||'/haul'
    if(params.has('error')){
      const alert=form.querySelector('[role=alert]')
      const messages=new Map([
        ['limit','Too many attempts. Try again in 10 minutes.'],
        ['username','Start with a letter or number and use 3–32 letters, numbers, underscores or hyphens.'],
        ['password','Choose a password with 15–128 characters.'],
        ['mismatch','The passwords did not match.'],
        ['busy','Registration is busy. Try again shortly.'],
        ['taken','That username is unavailable. Choose another or log in.']
      ])
      alert.textContent=messages.get(params.get('error'))||'Incorrect username or password.'
      alert.hidden=false
    }
  }else{
    const account=document.querySelector('.atlas-account')
    const link=document.querySelector('#sign-in')
    link.addEventListener('click',()=>{link.href='/login?next='+encodeURIComponent(location.pathname+location.search+location.hash)})
    let current
    function signedIn(login){
      document.querySelectorAll('#nav nav a').forEach(a=>a.hidden=false)
      account.innerHTML=`<button id="pull" aria-label="Pull fresh data" title="Pull fresh data">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/></svg><span>Pull fresh data</span></button>
        <details><summary aria-label="Account"><b></b></summary>
          <form method="post" action="/logout"><strong></strong><a href="/welcome">Orbit API key</a><button>Log out</button></form>
        </details><output hidden></output>`
      const menu=account.querySelector('details'),pull=account.querySelector('#pull'),result=account.querySelector('output')
      if(location.pathname.startsWith('/welcome'))pull.hidden=true
      menu.querySelector('b').textContent=login.slice(0,2).toUpperCase()
      menu.querySelector('strong').textContent=login
      document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false})
      document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.open=false})
      let timer
      pull.onclick=async()=>{
        clearTimeout(timer)
        menu.open=false
        result.hidden=false
        result.textContent='Pulling reports…'
        pull.disabled=true
        try{
          const r=await fetch('/api/refresh',{method:'POST'})
          if(r.status===401)return location.reload()
          const state=await r.json()
          if(!r.ok){
            if(state.setup)return location.assign('/welcome')
            result.textContent=state.retry?'Try again after '+new Date(state.retry).toLocaleTimeString():state.paused?'Check your Orbit API key.':'Could not pull reports.'
          }else{
            window.dispatchEvent(new Event('atlas-refresh'))
            result.textContent=state.count?state.count+' new report'+(state.count===1?'':'s'):'Reports up to date'
          }
        }catch{result.textContent='Could not pull reports.'}
        finally{
          pull.disabled=false
          timer=setTimeout(()=>result.hidden=true,5000)
        }
      }
    }
    async function check(){
      const response=await fetch('/session',{cache:'no-store'})
      if(!response.ok)return
      const {login}=await response.json()
      if(current!==undefined && login!==current)return location.reload()
      if(current===undefined && login){
        signedIn(login)
        window.dispatchEvent(new CustomEvent('atlas-login',{detail:login}))
      }
      current=login
    }
    const refresh=()=>check().catch(()=>{})
    refresh()
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  }
}
