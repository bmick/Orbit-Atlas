{
  const header=document.getElementById('nav')
  header.innerHTML=`<div class="atlas-top">
    <a class="atlas-brand" href="/recon/"><img src="/recon/favicon.svg" alt="" width="40" height="40"><span>Orbit Archives<small>ANDROMEDA</small></span></a>
    <aside class="atlas-account"><a id="sign-in" href="/login">Log in</a></aside>
  </div>
  <nav aria-label="Views">
    <a href="/recon/#galaxy">Galaxies</a><a href="/recon/#rankings">High scores</a><a href="/recon/#players">Players</a>
    <a hidden href="/haul">My Haul</a><a hidden href="/intel">Intelligence</a>
  </nav>`
  function highlight(){
    const hash=location.hash||'#galaxy'
    for(const a of header.querySelectorAll('nav a')){
      const active=a.hash ? location.pathname.startsWith('/recon') && (hash===a.hash || a.hash==='#players' && /^#players?[/?]/.test(hash)) : a.pathname===location.pathname.replace(/\.html$/,'')
      if(active)a.setAttribute('aria-current','page')
      else a.removeAttribute('aria-current')
    }
  }
  highlight()
  addEventListener('hashchange',highlight)
}
