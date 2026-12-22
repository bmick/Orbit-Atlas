(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const compact = new Intl.NumberFormat('en-US', {notation:'compact', maximumFractionDigits:1});
  const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const pacific = options => new Intl.DateTimeFormat('en-US', {timeZone:'America/Los_Angeles', ...options});
  const dayFmt = pacific({year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  const timeFmt = pacific({hour:'numeric',minute:'2-digit',second:'2-digit'});
  const stampFmt = pacific({month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const humanDay = (day, opts = {month:'short', day:'numeric'}) =>
    new Date(day * 86400000).toLocaleDateString('en-US', {timeZone:'UTC', ...opts});

  // Use Pacific calendar days, not 24-hour offsets across DST changes.
  function localParts(at) {
    const {year, month, day, hour} = Object.fromEntries(dayFmt.formatToParts(at).map(p=>[p.type,p.value]));
    return {day:Date.UTC(+year,+month-1,+day)/86400000, hour:+hour};
  }

  const names = {metal:'Metal',crystal:'Crystal',deuterium:'Deuterium'};
  const icons = {
    metal:'M2 17 6 7 15 4 22 16 14 20Z M2 17 11 13 6 7 M15 4 11 13 14 20 M11 13 22 16',
    crystal:'M12 2 7 9 9 19 12 22 16 18 17 8Z M12 2 12 22 M7 9 12 12 17 8 M7 9 3 6 4 16 9 19 M17 8 21 6 20 15 16 18',
    deuterium:'M14 6 19 16 M10 6 5 16 M7 18H17 M9.5 4.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0 -5 0 M2 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0 -5 0 M17 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0 -5 0'
  };
  $('resource-head').insertAdjacentHTML('beforeend', Object.entries(names).map(([k,name])=>
    '<th scope="col"><svg aria-hidden="true" viewBox="0 0 24 24" class="'+k+'"><path d="'+icons[k]+'"/></svg>'+name+'</th>').join(''));
  let days=1, page=0, sortKey='at', direction=-1, rows=[], selected=[], complete=false;
  const size=25;
  const blank = () => ({metal:0,crystal:0,deuterium:0,total:0,count:0});
  const keys = [...Object.keys(names),'total'];
  function summary() {
    const sums = {raid:blank(),harvest:blank(),all:blank()};
    for (const r of selected) {
      for (const v of [sums[r.kind],sums.all]) {
        for (const k of keys) v[k]+=r[k];
        v.count++;
      }
    }
    const {raid,harvest,all}=sums;
    $('total').textContent=fmt(all.total);
    $('split').firstElementChild.style.width=(all.total?100*raid.total/all.total:0)+'%';
    $('split').lastElementChild.style.width=(all.total?100*harvest.total/all.total:0)+'%';
    $('sources').innerHTML=[['raid',raid],['harvest',harvest]].map(([type,v])=>
      '<div><span class="h-'+type+'">'+fmt(v.count)+' '+type+(v.count===1?'':'s')+'</span><strong>'+fmt(v.total)+'</strong></div>').join('');
    $('resources').innerHTML=[['Raided',raid],['Recycled',harvest],['Total',all]].map(([label,values])=>
      '<tr><th scope="row">'+label+'</th>'+
      Object.keys(names).map(k=>'<td>'+fmt(values[k])+'</td>').join('')+'</tr>').join('');
  }

  function chart(first,last) {
    $('tooltip').hidden=true;
    const hourly=days===1;
    const step=hourly?1:Math.ceil((last-first+1)/40);
    const len=hourly?24:Math.ceil((last-first+1)/step);
    const buckets=Array.from({length:len},(_,i)=>{
      const d=first+i*step;
      const label=hourly?(i%12||12)+(i<12?'am':'pm'):humanDay(d);
      const title=step===1?label:label+' – '+humanDay(Math.min(last,d+step-1));
      return {label,title,raid:0,harvest:0};
    });
    for(const r of selected) buckets[hourly?r.hour:Math.floor((r.day-first)/step)][r.kind]+=r.total;
    const peak=Math.max(...buckets.map(b=>b.raid+b.harvest));
    $('granularity').textContent=hourly?'Haul by hour':step===1?'Haul by day':'Haul by '+step+'-day period';
    if(!peak) {
      $('bars').innerHTML='<p>No haul recorded for this period.</p>';
      return;
    }
    $('bars').innerHTML='<div class="h-axis"><span>'+compact.format(peak)+'</span><span>'+compact.format(peak/2)+'</span><span>0</span></div>'+
      '<div id="plot">'+buckets.map(b=>{
        const desc=b.title+' · '+fmt(b.raid+b.harvest)+' total\nRaided '+fmt(b.raid)+' · Recycled '+fmt(b.harvest);
        return '<button aria-label="'+desc+'" style="--r:'+100*b.raid/peak+'%;--h:'+100*b.harvest/peak+'%"><i></i><i></i><span>'+b.label+'</span></button>';
      }).join('')+'</div>';
    const plot=$('plot'),tip=$('tooltip');
    const show=b=>{
      tip.innerText=b.getAttribute('aria-label');
      tip.hidden=false;
      const card=tip.parentElement.getBoundingClientRect(), rect=b.getBoundingClientRect();
      tip.style.left=Math.max(4,Math.min(card.width-tip.offsetWidth-6,rect.left-card.left+rect.width/2-tip.offsetWidth/2))+'px';
    };
    plot.querySelectorAll('button').forEach((b,i)=>{
      if(i % Math.ceil(len/(plot.clientWidth < 500 ? 5 : 10))) b.lastElementChild.hidden=true;
      b.onmouseenter=b.onfocus=b.onclick=()=>show(b);
      b.onblur=()=>tip.hidden=true;
    });
    plot.onmouseleave=()=>tip.hidden=true;
    plot.onkeydown=e=>{ if(e.key==='Escape') tip.hidden=true; };
  }

  function ledger() {
    const q=$('search').value.toLowerCase().trim().replace(/[\[\]]/g,''), f=$('filter').value;
    const visible=selected.filter(r=>(!f||r.kind===f)&&r.index.includes(q))
      .sort((a,b)=>direction*(a[sortKey]-b[sortKey])||b.at-a.at);
    const count=visible.length;
    page=Math.min(page,Math.max(0,Math.ceil(count/size)-1));
    $('count').textContent=fmt(count);
    const data=visible.slice(page*size,(page+1)*size);
    $('ledger').innerHTML=data.map(r=>{
      const isRaid=r.kind==='raid';
      const label=r.opponent||r.name||(isRaid?'Raid target':'Debris field');
      const loc=[r.target,r.opponent?r.name:null].filter(Boolean).join(' · ');
      return '<tr><td>'+esc(timeFmt.format(r.at))+'<small>'+humanDay(r.day)+'</small></td>'+
        '<td><span class="h-'+r.kind+'">'+(isRaid?'Raid':'Harvest')+'</span><small>'+esc(r.outcome)+'</small></td>'+
        '<td>'+esc(label)+'<small>'+esc(loc)+'</small></td>'+
        keys.map(k=>'<td>'+fmt(r[k])+'</td>').join('')+'</tr>';
    }).join('');
    $('empty').hidden=!!count;
    $('empty').textContent=selected.length?'No reports match these filters.':complete?'No raids or harvests in this period.':'No matching reports imported yet.';
    $('pager').hidden=count<=size;
    $('prev').disabled=!page;
    $('next').disabled=(page+1)*size>=count;
    $('page').textContent=(page+1)+' / '+Math.ceil(count/size);
    document.querySelectorAll('#haul [data-sort]').forEach(b=>{
      b.parentElement.setAttribute('aria-sort',b.dataset.sort===sortKey?(direction===-1?'descending':'ascending'):'none');
    });
  }

  let first,last;
  function render(resetPage = true) {
    last=localParts(Date.now()).day;
    first=days===0?rows.reduce((a,b)=>Math.min(b.day,a),last):last-days+1;
    selected=rows.filter(r=>r.day>=first&&r.day<=last);
    $('date').textContent=(days===0?'Season to date':(first!==last?humanDay(first)+' – ':'')+humanDay(last,{month:'short',day:'numeric',year:'numeric'}))+' · Pacific time';
    if (resetPage) page=0;
    summary();
    chart(first,last);
    ledger();
  }

  $('period').onclick=e=>{
    if(!e.target.hasAttribute('data-days'))return;
    days=Number(e.target.dataset.days);
    for(const b of $('period').children)b.setAttribute('aria-pressed',String(b===e.target));
    render();
  };
  $('filter').onchange=$('search').oninput=()=>{page=0;ledger();};
  $('prev').onclick=()=>{page--;ledger();};
  $('next').onclick=()=>{page++;ledger();};
  document.querySelectorAll('#haul [data-sort]').forEach(b=>b.onclick=()=>{
    direction=sortKey===b.dataset.sort?-direction:-1;
    sortKey=b.dataset.sort;
    page=0;ledger();
  });
  let timer;
  window.addEventListener('resize',()=>{
    clearTimeout(timer);
    if(!$('report').hidden)timer=setTimeout(()=>chart(first,last),120);
  });

  let poll, request=0;
  async function load() {
    clearTimeout(poll);
    const id=++request;
    try {
      const response=await fetch('/api/haul',{cache:'no-store'});
      if(!response.ok) throw new Error(response.status);
      const data=await response.json();
      if(id!==request)return;
      rows=data.rows.map(r=>{
        const {metal,crystal,deuterium}=r;
        if(![metal,crystal,deuterium,r.at].every(Number.isFinite)||!['raid','harvest'].includes(r.kind)) throw new Error('invalid row');
        return {...r,...localParts(r.at),total:metal+crystal+deuterium,index:[r.target,r.name,r.opponent].join(' ').toLowerCase()};
      });
      complete=data.complete;
      $('sync-state').classList.toggle('partial',!complete);
      $('sync-state').textContent=[
        !complete?'Partial history · Totals reflect imported reports only.':'',
        data.syncing?'Syncing reports…':'',
        data.updatedAt?'Updated '+stampFmt.format(data.updatedAt)+' PT':''
      ].filter(Boolean).join(' ');
      $('report').hidden=false;
      render(false);
      poll=setTimeout(load, data.syncing ? 30000 : 300000);
    } catch (e) {
      $('sync-state').classList.add('partial');
      const locked=['401','403'].includes(e.message);
      if (locked) {
        rows=[];
        selected=[];
        $('report').hidden=true;
      }
      $('sync-state').textContent=locked?'Sign in to see your private haul.':'Could not refresh your haul. ';
      const retry=document.createElement('button');
      retry.textContent='Retry';
      retry.onclick=()=>{retry.disabled=true;load();};
      $('sync-state').append(retry);
    }
  }
  window.addEventListener('atlas-refresh',load);
  load();
})();
