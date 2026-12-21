{
 const path=location.pathname
 const view=new URLSearchParams(location.search).get('view')||'galaxy'
 const pages=[['Recon','/recon/'],['My haul','/haul'],['Galaxy','/intel'],['Players','/intel?view=player'],['Prime targets','/intel?view=prime'],['Phalanx','/intel?view=phalanx']]
 const current=path==='/intel'?pages.findIndex((p,i)=>i>1&&(new URL(p[1],location.href).searchParams.get('view')||'galaxy')===view):1
 document.getElementById('nav').innerHTML='<nav><a class="brand" href="/"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2"><circle cx="24" cy="24" r="16"/><ellipse cx="24" cy="24" rx="24" ry="6" transform="rotate(-32 24 24)"/><circle fill="currentColor" cx="40" cy="10" r="3"/></svg>Orbit Atlas</a><div>'+pages.map(([name,url],i)=>'<a href="'+url+'" '+(i===current?'aria-current="page"':'')+'>'+name+'</a>').join('')+'</div></nav>'
}
