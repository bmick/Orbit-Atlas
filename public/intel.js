(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const root = $('#intel');
  const params = new URLSearchParams(location.search);
  const view = params.get('view')==='phalanx' ? 'phalanx' : 'prime';
  const requestedPlayer = params.get('player');
  const num = new Intl.NumberFormat('en-US');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => n == null ? '??' : num.format(n);
  const human = key => esc(key.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase()));
  const sum = data => data == null ? null : Object.values(data).reduce((s,v) => s + Number(v), 0);
  const date = t => new Date(t).toLocaleString(undefined, {month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
  const hour = 36e5;
  function since(t) {
    const mins = Math.max(0, Math.floor((Date.now()-t)/60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return mins+'m ago';
    if (mins < 1440) return Math.floor(mins/60)+'h ago';
    return Math.floor(mins/1440)+'d ago';
  }
  function age(t) {
    return t ? `<time class="ia-age ${Date.now()-t < hour ? 'ia-recent' : ''}" title="${esc(date(t))}" datetime="${new Date(t).toISOString()}">${since(t)}</time>` : '';
  }
  function source(s) {
    return s ? `<span class="ia-note">${esc(s.by || 'You')} · ${age(s.at)}</span>` : '<span class="ia-note">Unknown</span>';
  }
  const link = owner => owner ? `/recon/#player/${encodeURIComponent(owner)}` : "/recon/#players";
  const empty = (title, desc) => `<div class="ia-empty"><strong>${esc(title)}</strong><p>${esc(desc)}</p></div>`;
  const orb = t => `<i class="ia-orb ${t.kind==='moon' ? 'moon' : 'b'+ (+t.coords.split(':')[2]%5)}" aria-hidden="true"></i>`;
  const title = t => {
    const level=t.buildings?.data?.SensorPhalanx;
    return esc(t.name||t.kind)+(t.kind==='moon' && t.name!=='Moon'?' · Moon':'')+
      (t.own && Number.isInteger(level)?' · Phalanx L'+level:'');
  };
  const stat = (name,n) => `<div class="ia-stat"><small>${esc(name)}</small><b>${fmt(n)}</b></div>`;
  const fields = ['resources','fleet','defenses','buildings','research'];
  const targetTotals = (t,index) => {
    const stock = sum(t.resources?.data), debris = sum(t.debris);
    return {
      ...t,index,stock,
      metal:t.resources?.data?.metal, crystal:t.resources?.data?.crystal, deuterium:t.resources?.data?.deuterium,
      salvage:debris, ships:sum(t.fleet?.data), forts:sum(t.defenses?.data),
      score:stock!=null && debris!=null ? stock+debris : null
    };
  };
  let data = {targets:[], flights:[]};
  let order = view==='prime' ? 'score' : 'at', direction = -1;
  const byId = new Map();

  // Orbit's report-buildings and report-research order differs from the catalog.
  const lunar = ['LunarBase','SensorPhalanx','JumpGate'];
  const reportOrder = {
    buildings: [
      'MetalMine','CrystalMine','DeuteriumSynthesizer',
      'SolarPlant','FusionReactor',
      'MetalStorage','CrystalStorage','DeuteriumTank',
      'RoboticsFactory','NaniteFactory','Shipyard','ResearchLab',
      'Terraformer','MissileSilo','AllianceDepot',...lunar
    ],
    research: [
      'WeaponsTechnology','ShieldingTechnology','ArmourTechnology','EspionageTechnology',
      'CombustionDrive','ImpulseDrive','HyperspaceDrive',
      'EnergyTechnology','LaserTechnology','IonTechnology','HyperspaceTechnology','PlasmaTechnology',
      'ComputerTechnology','Astrophysics','IntergalacticResearchNetwork','GravitonTechnology'
    ]
  };
  function reportRows(kind,k,data) {
    const rows=Object.entries(data).filter(([,n])=>k==='resources'||n>0);
    const order=reportOrder[k];
    if(!order)return rows;
    const rank=id=>order.includes(id)?order.indexOf(id):order.length;
    return rows.filter(([id])=>kind!=='planet'||k!=='buildings'||!lunar.includes(id))
      .sort(([a],[b])=>rank(a)-rank(b)||(a<b?-1:a>b?1:0));
  }
  function hitStamp(t) {
    if(!t.hitAt)return '';
    const hint=esc('You attacked this world after the last scan · '+date(t.hitAt));
    return `<span class="ia-result ia-hit" title="${hint}" aria-label="${hint}">HIT</span>`;
  }
  function destruction(t){
    if(!t.destroyedAt || Date.now()>=t.destroyedAt+48*hour)return '';
    return `<span class="ia-destroyed" title="Fleet destroyed · ${esc(date(t.destroyedAt))}">Destroyed</span>`;
  }
  function fleetLead(t, galaxy=false) {
    const f=t.lastFleet;
    if(!f || f.at===t.fleet?.at) return '';
    const n=fmt(sum(f.data));
    const hint='Fleet last seen here: '+n+' ships · '+date(f.at);
    return `<small class="ia-lead" title="${esc(hint)}" aria-label="${esc(hint)}">${galaxy?'↶ '+compact.format(sum(f.data)):'Last here: '+n+' · '+since(f.at)}</small>`;
  }
  function section(t, k) {
    const observation = t[k];
    const killed=k==='fleet' && destruction(t);
    if(killed && !observation)return `<div class="ia-group"><div class="ia-headline"><strong>Fleet</strong>${killed}</div><div class="ia-note">Combat · ${age(t.destroyedAt)}</div></div>`;
    const rows = observation && reportRows(t.kind,k,observation.data);
    const content = !rows ? '' : rows.length
      ? rows.map(([name,n])=>`<div class="ia-line"><span>${human(name)}</span><b>${fmt(n)}</b></div>`).join('')
      : '<div class="ia-note">None observed</div>';
    const lead=k==='fleet' && fleetLead(t) ? section({kind:t.kind,lastKnownFleet:t.lastFleet},'lastKnownFleet') : '';
    return `<div class="ia-group"><div class="ia-headline"><strong>${observation?.adjusted ? "Resources after loot" : human(k)}</strong>${source(observation)}</div>${content}${lead}</div>`;
  }
  const scores = new Map();
  async function loadScores(){
    try {
      const response = await fetch('/recon/data');
      if(!response.ok) return;
      const {snapshots} = await response.json();
      snapshots.sort((a,b)=>a.sampled_at-b.sampled_at);
      const latest = snapshots.at(-1);
      for(const s of snapshots){
        if(s.universe!==latest.universe || s.epoch!==latest.epoch) continue;
        for(const p of s.players){
          if(p.points==null || !Number.isFinite(Number(p.points))) continue;
          if(!scores.has(p.player)) scores.set(p.player,[]);
          scores.get(p.player).push({time:Number(s.sampled_at),points:Number(p.points)});
        }
      }
      // The pointer may have crossed several rows while Recon was loading.
      const slot = drawer.querySelector('.ia-score');
      if(slot && selected) slot.innerHTML = scoreChart(selected.owner);
    } catch {
      // Keep espionage usable when the public archive is unavailable.
      scores.clear();
    }
  }
  function scoreChart(owner){
    const history = scores.get(owner);
    if(!history?.length) return '';
    const first = history[0], last = history.at(-1);
    const label = `<div>Score history <strong>${fmt(last.points)} pts</strong></div>`;
    if(history.length===1) return label;
    const values = history.map(p=>p.points);
    const low = Math.min(...values), high = Math.max(...values);
    const span = last.time-first.time || 1;
    const xy = history.map(p=>[
      3+354*(p.time-first.time)/span,
      high===low ? 30 : 56-52*(p.points-low)/(high-low)
    ].map(n=>n.toFixed(1)));
    const day = t=>new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric'});
    return label+`<svg viewBox="0 0 360 60" preserveAspectRatio="none" role="img" aria-label="Score history from ${fmt(first.points)} to ${fmt(last.points)} points">
      <path d="M3 4H357 M3 30H357 M3 56H357" stroke="var(--ia-line)"/>
      <polyline points="${xy.join(' ')}" fill="none" stroke="#66c8b1" stroke-width="2" vector-effect="non-scaling-stroke"/>
      ${xy.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="2.2" fill="#d9b878"><title>${esc(date(history[i].time))}: ${fmt(values[i])} pts</title></circle>`).join('')}
      </svg><div><span>${day(first.time)}</span><span>${day(last.time)}</span></div>`;
  }
  function detail(t, sidebar=false) {
    return `<div class="ia-headline">${sidebar ? '<button type="button" data-fold aria-label="Close intelligence">→</button>' : ''}<div class="ia-life">${orb(t)}<div><strong>${title(t)}</strong>${hitStamp(t)}<div class="ia-note">${esc(t.coords)} · <a href="${link(t.owner)}">${esc(t.player)}</a></div></div></div>
      ${sidebar ? '' : '<button aria-label="Close intelligence" type="button" data-ia-close>×</button>'}</div>
      ${sidebar && root ? `<div class="ia-score">${scoreChart(t.owner)}</div>` : ''}
      <div class="ia-details">${fields.map(k=>section(t,k)).join('')}</div>`;
  }

  const drawer = document.createElement('aside');
  drawer.className = 'ia-pop ia-drawer';
  drawer.setAttribute('aria-label','Planet intelligence');
  drawer.inert = true;
  const handle = document.createElement('button');
  handle.className = 'ia-handle';
  handle.hidden = true;
  handle.type = 'button';
  handle.textContent = '‹';
  document.body.append(drawer,handle);
  // Store the target, not its row: sorting and switching systems rebuild the DOM.
  let selected = null;
  let battleRow = null;
  function clearBattle(){
    battleRow?.classList.remove('ia-current');
    battleRow=null;
  }
  function fold(reset=false) {
    drawer.classList.remove('open','locked');
    drawer.inert = true;
    if(reset || battleRow){
      clearBattle();
      selected = null;
      drawer.replaceChildren();
    }
    handle.hidden = !selected;
  }
  function selectTarget(t) {
    if(t===selected)return;
    clearBattle();
    drawer.setAttribute('aria-label','Planet intelligence');
    selected = t;
    drawer.innerHTML = detail(t,true);
    drawer.scrollTop = 0;
    handle.title = 'Show intelligence for '+(t.name || t.coords);
    handle.setAttribute('aria-label',handle.title);
  }
  function refreshSelection(){
    if(!selected)return;
    const t=byId.get(selected.id);
    if(!t || t.owner!==selected.owner || t.kind!==selected.kind || t.coords!==selected.coords) {
      fold(true);
      return;
    }
    const scroll=drawer.scrollTop;
    selectTarget(t);
    drawer.scrollTop=scroll;
  }
  function openDrawer(lock){
    handle.hidden = true;
    drawer.inert = false;
    drawer.classList.toggle('locked',lock);
    drawer.classList.add('open');
  }
  function inspect(row, lock=false) {
    if(!lock && drawer.classList.contains('locked'))return;
    const t=data.targets[row.dataset.iaIndex];
    if(!t)return;
    selectTarget(t);
    openDrawer(lock);
  }
  handle.onclick = ()=>openDrawer(false);
  const drawerRow = '.location-row[data-ia-index]';
  function previewRow(e){
    if(e.pointerType!=='mouse' || drawer.classList.contains('locked'))return;
    const battle=e.target.closest('[data-battle]');
    if(battle)return inspectBattle(battle);
    // Respect a folded planet drawer while browsing worlds.
    if(!handle.hidden)return;
    const row=e.target.closest(drawerRow);
    if(!row || e.target.closest('.location-owner,a,.ia-attack'))return;
    if(data.targets[row.dataset.iaIndex]!==selected)inspect(row);
  }
  document.addEventListener('pointermove',previewRow);
  // Scrolling can put another world under a stationary pointer.
  document.addEventListener('pointerover',previewRow);
  // The original position button redraws the system, detaching the selected row.
  document.addEventListener('click',e=>{
    const battle=e.target.closest('[data-battle]');
    if(battle && !e.target.closest('a'))return inspectBattle(battle,true);
    const row = e.target.closest(drawerRow);
    if(!row || e.target.closest('.location-owner,a,.ia-attack')) return;
    e.stopPropagation();
    inspect(row,true);
  },true);
  document.addEventListener('focusin',e=>{
    const row=e.target.closest('[data-battle]');
    if(row && e.target.matches(':focus-visible') && !drawer.classList.contains('locked'))inspectBattle(row);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && battleRow)fold(true);
  });
  drawer.addEventListener('click',e=>{if(e.target.closest('[data-fold]')) fold()});


  // Hover for a quick read; tap/click pins the card so long sections can scroll.
  const pop = document.createElement('aside');
  pop.className = 'ia-pop';
  pop.hidden = true;
  pop.setAttribute('aria-label','Observed intelligence');
  document.body.append(pop);
  let anchor, pinned = false, hideTimer;
  function hide() {
    clearTimeout(hideTimer);
    pinned = false;
    anchor = null;
    pop.hidden = true;
    pop.replaceChildren();
  }
  function show(node, pin=false) {
    if (!node || node.closest(drawerRow) || (!pin && pinned)) return;
    const t = data.targets[Number(node.dataset.iaIndex)];
    const group = node.dataset.iaPlayer ? byOwner.get(node.dataset.iaPlayer) : null;
    if (!t && !group) return;
    clearTimeout(hideTimer);
    if (pin && pinned && anchor === node) return hide();
    pinned = pin;
    if (anchor === node) return;
    anchor = node;
    const field = node.dataset.breakdown;
    pop.classList.toggle('ia-count-tip',!!field);
    pop.innerHTML = field ? section(t,field) : group ? `<div class="ia-headline"><strong>${esc(group[0].player)}</strong><button type="button" aria-label="Close intelligence" data-ia-close>×</button></div>${profile(group[0].player,group,true)}` : detail(t);
    pop.hidden = false;
    pop.scrollTop = 0;
    const r = (node.querySelector(".location-details .location-top, .ia-jump") || node).getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = r.right+12+w <= innerWidth-12 ? r.right+12 : r.left-w-12;
    pop.style.left = Math.max(12,left)+'px';
    pop.style.top = Math.max(12,Math.min(innerHeight-h-12, r.top + (left<12 ? r.height+8 : 0)))+'px';
  }
  function maybeHide() {
    if (!pinned) hideTimer = setTimeout(hide, 170);
  }
  const trigger = '[data-ia-index],[data-ia-player]';
  document.addEventListener('pointerover', e=>{
    if (e.pointerType==='mouse' && e.target.closest(trigger)) show(e.target.closest(trigger));
  });
  document.addEventListener('pointerout', e=>{
    const target = e.target.closest(trigger);
    if (target && !target.contains(e.relatedTarget)) maybeHide();
  });
  document.addEventListener('focusin',e=>{
    if (e.target.matches(':focus-visible')) show(e.target.closest(trigger));
    if (!e.target.closest(trigger) && !pop.contains(e.target)) hide();
  });
  document.addEventListener('click',e=>{
    const target = e.target.closest(trigger);
    if (target && !e.target.closest('a')) show(target,true);
    else if (e.target.closest('[data-ia-close]') || !pop.contains(e.target)) hide();
  });
  pop.addEventListener('pointerenter',()=>clearTimeout(hideTimer));
  pop.addEventListener('pointerleave',maybeHide);
  document.addEventListener('keydown',e=>{if (e.key==='Escape') hide()});
  document.addEventListener('scroll',e=>{if (!pop.contains(e.target) && !pinned && !anchor?.matches(":hover")) hide()},true);
  window.addEventListener('resize',hide);
  window.addEventListener('hashchange',hide);

  function profile(name, list,compact=false) {
    const latest = key => list.filter(t=>t[key]).sort((a,b)=>b[key].at-a[key].at)[0];
    const lead=latest('lastFleet');
    const lost=list.find(t=>destruction(t));
    const fleet = lead || latest('fleet'), stock = latest('resources'), tech = latest('research');
    const timeline = (t,key,n,label) => `<div>${stat(label,n)}<div class="ia-note">${t ? esc(t.coords)+' · '+age(t[key].at) : 'Unknown'}</div></div>`;
    return `<section class="ia-profile">${compact?'':`<div class="ia-ident"><small>Last seen</small><h2><a href="${link(list[0].owner)}">${esc(name)}</a></h2></div>`}
      ${lead ? timeline(lead,'lastFleet',sum(lead.lastFleet.data),'Last known fleet') : lost ? `<div class="ia-stat"><small>Last known fleet</small><b>${destruction(lost)}</b><div class="ia-note">Combat · ${age(lost.destroyedAt)}</div></div>` : timeline(fleet,'fleet',fleet?.ships,'Ships observed')}${timeline(stock,'resources',stock?.stock,'Resources')}
      ${tech ? `<div class="ia-stat"><small>Weapons / Shield / Armour</small><b>${['weapon','shield','armo'].map(prefix=>fmt(Object.entries(tech.research.data).find(([k])=>k.toLowerCase().startsWith(prefix))?.[1])).join(' / ')}</b>${source(tech.research)}</div>` : ''}</section>
      ${tech?`<details class="ia-card"><summary>Research · ${age(tech.research.at)}</summary>${section(tech,'research')}</details>`:''}`;
  }
  function primeRows(list, sort={order,direction}) {
    const {order:column,direction:dir}=sort;
    const sorts = {coords:'Coords',name:'World',at:'Last seen',player:'Player',...numericColumns};
    const controls = Object.entries(sorts).map(([key,label])=>{
      const active=key===column;
      const short=({deuterium:'Deut',stock:'Total',salvage:'Debris',score:'Value',forts:'Defs',at:'Seen'})[key] || label;
      return `<button type="button" data-ia-sort="${key}" aria-pressed="${active}" title="${label}" aria-label="${label}${active?(dir>0?', ascending':', descending'):''}"><span>${label}</span><span>${short}</span>${active?(dir>0?' ↑':' ↓'):''}</button>`;
    }).join('');
    const sorted = list.slice().sort((a,b)=>{
      const x = a[column], y = b[column];
      if (x==null || y==null) return Number(x==null)-Number(y==null);
      return dir*(typeof x==='string' ? x.localeCompare(y,undefined,{numeric:true}) : x-y);
    });
    const amount = (key,t) => {
      const hint=numericColumns[key]+': '+fmt(t[key]);
      return `<span class="ia-number ia-amount-${key}" title="${hint}" aria-label="${hint}">${quantity(t[key])}</span>`;
    };
    const rows = sorted.map(t=>`<article class="location-row" ${t.index==null?'':`data-ia-index="${t.index}"`}>
      <a class="location-coordinate" href="https://orbitimperium.com/u/andromeda/location/${esc(t.coords)}" target="_blank" rel="noopener noreferrer">${esc(t.coords)}</a>
      <span class="location-name">${orb(t)}<span class="ia-body-name" title="${title(t)}">${title(t)}</span></span>
      ${t.at ? intelButton(t) : '<span class="muted" aria-label="Unknown">—</span>'}
      <div class="location-owner"><a href="${link(t.owner)}" title="${esc(t.player)}">${esc(t.player)}</a></div>
      ${amount('stock',t)}
      ${galaxyStats(t)}
      ${amount('salvage',t)}
      ${amount('score',t)}
      ${t.id && !t.own ? attackBox(t.id,t.coords+' '+t.kind) : ''}
    </article>`).join('');
    return `<div class="system-list ia-targets"><div class="ia-sort" role="group" aria-label="Sort targets">${controls}</div>${rows}</div>`;
  }
  // Keep the same left-to-right order at both ends of every segment.
  // Reserve a narrow passage through each row for every stem continuing above it.
  function placePlanets(markers,width){
    const compact=width<360, gap=compact?70:86;
    const available=width+(compact?24:32);
    let pending=markers.map(marker=>{
      const label=marker.querySelector('.pt-name').offsetWidth;
      const globe=marker.querySelector('.pt-orbit') ? (compact?59:80) : (compact?42:54);
      return {marker,anchor:width*Number(marker.dataset.point)/100,path:'M0 0',
        phalanx:!!marker.querySelector('.pt-range'),size:Math.max(globe,label+6)};
    });
    let lift=compact?57:72;
    while(pending.length){
      const passage=Math.min(8,Math.max(0,available-gap)/pending.length);

      // A phalanx fixes its group's position. Only conflicting phalanxes share
      // the displacement, and other planets can move up to the next row.
      function pack(here){
        const groups=[], offsets=[];
        let used=0;
        pending.forEach((point,i)=>{
          const size=here.has(i)?point.size:passage;
          offsets.push(used+size/2);
          used+=size;
          let group={first:i,last:i,mean:point.anchor-offsets[i],pins:Number(point.phalanx)};
          while(groups.length && groups.at(-1).mean>group.mean){
            const prev=groups.pop();
            const pins=prev.pins+group.pins;
            const a=pins?prev.pins:prev.last-prev.first+1;
            const b=pins?group.pins:group.last-group.first+1;
            group={first:prev.first,last:group.last,pins,mean:(prev.mean*a+group.mean*b)/(a+b)};
          }
          groups.push(group);
        });
        const margin=(width-available)/2;
        const positions=[];
        let cost=0;
        for(const {first,last,mean} of groups){
          const left=Math.max(margin,Math.min(mean,width-margin-used));
          for(let i=first;i<=last;i++){
            const point=pending[i];
            const x=left+offsets[i];
            positions.push(x);
            const shift=Math.abs(x-point.anchor);
            // Edge systems must move inward enough to keep the artwork on screen.
            const inset=margin+point.size/2;
            const unavoidable=here.has(i)?Math.max(0,inset-point.anchor,point.anchor+inset-width):0;
            cost+=(point.phalanx?100:1)*Math.max(0,shift-unavoidable)**2;
          }
        }
        return {positions,cost,used};
      }
      // Admit the least disruptive planet first. A new tier is preferable to
      // pulling a moon away from its system or forcing a long diagonal.
      const here=new Set();
      let layout=pack(here);
      while(here.size<pending.length){
        let best;
        for(let i=0;i<pending.length;i++){
          if(here.has(i))continue;
          const next=pack(new Set([...here,i]));
          if(next.used>available && here.size)continue;
          // Prefer an upper tier for a transmitter so its beam clears other labels.
          const score=next.cost+(pending[i].phalanx ? gap**2 : 0);
          if(!best || score<best.score)best={...next,i,score};
        }
        if(!best || (here.size && best.cost-layout.cost>(gap*(width<460?1.1:.72))**2))break;
        here.add(best.i);
        layout=best;
      }
      pending=pending.filter((point,i)=>{
        const {marker,anchor}=point;
        const x=layout.positions[i];
        const shift=x-anchor;
        point.path+=` L${shift} ${-lift+(compact?21:28)}`;
        if(!here.has(i)){
          point.path+=` V${-lift-(compact?58:69)}`;
          return true;
        }
        marker.style.setProperty('--lift',lift+'px');
        marker.style.setProperty('--shift',shift+'px');
        marker.querySelector('.pt-stem path').setAttribute('d',point.path+' V'+(-lift+(compact?12:16)));
        return false;
      });
      if(pending.length)lift+=compact?108:130;
    }
    return lift+(compact?64:76);
  }
  const timelineSize=new ResizeObserver(entries=>{
    for(const {target,contentRect:{width}} of entries){
      if(!width || !target.isConnected)continue;
      const markers=[...target.querySelectorAll('.pt-planet')];
      const lanes=[];
      for(const marker of markers){
        const label=marker.querySelector('.pt-coord');
        const half=label.offsetWidth/2;
        const anchor=width*Number(marker.dataset.point)/100;
        const center=Math.max(half-14,Math.min(width+14-half,anchor));
        let lane=lanes.findIndex(right=>right+8<=center-half);
        if(lane<0)lane=lanes.length;
        lanes[lane]=center+half;
        label.style.left=(center-anchor)+'px';
        label.style.top=(39+lane*16)+'px';
      }
      target.style.marginBottom=lanes.length*16+'px';
      const top=placePlanets(markers,width);
      const extra=layoutPhalanxes(target,markers,width,top);
      target.style.marginTop=(top+extra)+'px';
    }
  });
  function layoutPhalanxes(target,markers,width,top){
    const bounds=target.getBoundingClientRect();
    const lanes=[];
    for(const marker of markers){
      const svg=marker.querySelector('.pt-range');
      if(!svg)continue;
      const moon=marker.querySelector('.pt-orbit img').getBoundingClientRect();
      const mx=moon.left+moon.width/2-bounds.left;
      const my=moon.top+moon.height/2-bounds.top-8;
      const start=width*(Number(svg.dataset.start)-1)/100;
      const end=width*Number(svg.dataset.end)/100;
      // Keep the level on the roomier side of the signal. For small ranges,
      // move both outside the bracket so the two endpoints remain visible.
      const level=svg.querySelector('.pt-level');
      const labelSpace=level.getComputedTextLength()+6;
      const wide=end-start>=42+labelSpace;
      const onRight=wide ? mx<=(start+end)/2 : width-end>=start;
      const before=15+(onRight?0:labelSpace),after=15+(onRight?labelSpace:0);
      const signal=wide ? Math.max(start+before+5,Math.min(end-after-5,mx))
        : onRight ? end+20 : start-20;
      const left=Math.min(start-13,signal-before),right=Math.max(end+13,signal+after);
      let lane=lanes.findIndex(last=>last+10<left);
      if(lane<0)lane=lanes.length;
      lanes[lane]=right;
      const y=-top-34*lane;
      level.setAttribute('x',signal+(onRight?16:-16));
      level.setAttribute('y',y+4);
      level.setAttribute('text-anchor',onRight?'start':'end');
      const first=svg.querySelector('.pt-first'),last=svg.querySelector('.pt-last');
      // Separate labels for very short brackets. A level-one scan covers one system.
      const spread=last?Math.max(0,(26-(end-start))/2):0;
      first.setAttribute('x',last?start-spread:(start+end)/2);
      first.setAttribute('y',y-10);
      if(last){
        last.setAttribute('x',end+spread);
        last.setAttribute('y',y-10);
      }
      const cap=Math.min(2,(end-start)/4);
      const line=wide ? `M${start} ${y} H${signal-before} M${signal+after} ${y} H${end}`
        : `M${start} ${y} H${end}`;
      svg.querySelector('.pt-span').setAttribute('d',line+
        ` M${start+cap} ${y-5} q${-2*cap} 5 0 10 M${end-cap} ${y-5} q${2*cap} 5 0 10`);
      svg.querySelector('.pt-signal').setAttribute('transform',`translate(${signal} ${y})`);
      svg.querySelector('.pt-leader').setAttribute('d',`M${signal} ${y+4} L${mx} ${y+17} V${my}`);
      svg.style.left=-width*Number(marker.dataset.point)/100+'px';
    }
    return lanes.length*34;
  }
  function moonArt(id){
    let hash=2166136261;
    for(const c of String(id).toLowerCase())hash=Math.imul(hash^c.charCodeAt(0),16777619);
    return '/worlds/moon-0'+(1+(hash>>>0)%3)+'-96.webp';
  }
  function planetTimeline(worlds,list,username){
    const moons=new Map(list.filter(t=>t.kind==='moon').map(t=>[t.coords,t]));
    const planets=worlds.map(p=>({...p,system:Number(p.coords.split(':')[1])})).sort((a,b)=>a.system-b.system);
    const markers=planets.map(p=>{
      const moon=moons.get(p.coords);
      const level=Number(moon?.buildings?.data?.SensorPhalanx);
      const slot=p.coords.split(':')[2].padStart(2,'0');
      let range='';
      let label=p.name+' · '+p.coords;
      if(Number.isInteger(level)&&level>0){
        // Sensor Phalanx v1 uses linear, inclusive system distance.
        const radius=level**2-1;
        const start=Math.max(1,p.system-radius), end=Math.min(100,p.system+radius);
        label+=' · Phalanx L'+level+' · '+start+'–'+end;
        range=`<svg aria-hidden="true" class="pt-range" data-start="${start}" data-end="${end}" width="1" height="1">
          <path class="pt-leader"/><path class="pt-span"/>
          <text class="pt-level">L${level}</text>
          <text class="pt-first" text-anchor="middle">${start}</text>
          ${start===end?'':`<text class="pt-last" text-anchor="middle">${end}</text>`}
          <g class="pt-signal"><circle r="2"/><path d="M-5 -4 Q-8 0 -5 4 M5 -4 Q8 0 5 4 M-9 -7 Q-14 0 -9 7 M9 -7 Q14 0 9 7"/></g>
        </svg>`;
      }
      if(moon)label+=' · '+(moon.name||'Moon');
      return `<a class="pt-planet" data-point="${p.system-.5}" style="left:${p.system-.5}%"
        href="https://orbitimperium.com/u/andromeda/location/${esc(p.coords)}" target="_blank" rel="noopener noreferrer"
        aria-label="${esc(label)}" title="${esc(label)}">
        <span class="pt-coord">${esc(p.coords)}</span>${range}<svg class="pt-stem" aria-hidden="true" width="1" height="1"><path/></svg><span class="pt-world"><span class="pt-name">${esc(p.name)}</span>
        <img class="pt-art" alt="" src="/worlds/planet-${esc(slot)}-96.webp">
        ${moon?`<span class="pt-orbit"><img alt="" src="${moonArt(moon.id)}"></span>`:''}</span></a>`;
    }).join('');
    const ticks=[1,10,20,30,40,50,60,70,80,90,100].map(n=>`<span style="left:${n-.5}%">${n}</span>`).join('');
    const section=document.createElement('section');
    section.className='panel planet-timeline';
    section.innerHTML=`<div class="panelhead"><h3>${esc(username || 'Player')}’s Empire</h3></div>
      <div class="pt-body"><div class="pt-scale">
        <div class="pt-track"></div><div class="pt-ticks">${ticks}</div>${markers}
      </div></div>`;
    timelineSize.disconnect();
    timelineSize.observe(section.querySelector('.pt-scale'));
    return section;
  }

  function playerWorlds(panel){
    const worlds = JSON.parse(panel.dataset.playerWorlds);
    if(!data.attacks){
      panel.onclick=null;
      const rows=worlds.map(p=>`<tr><td>${esc(p.name)}</td>
        <td><a href="https://orbitimperium.com/u/andromeda/location/${esc(p.coords)}" target="_blank" rel="noopener noreferrer">${esc(p.coords)}</a></td></tr>`).join('');
      panel.innerHTML=rows ? `<table class="public-planets"><thead><tr><th scope="col">Planet</th><th scope="col">Coordinates</th></tr></thead><tbody>${rows}</tbody></table>`
        : '<p class="muted">No observed planets here.</p>';
      return;
    }
    const list = [];
    for(const {moon,...planet} of worlds){
      const intel = byId.get(planet.id);
      list.push(intel && intel.owner===planet.owner ? {...intel,...planet} : planet);
      const scan = byOwner.get(planet.owner)?.find(t=>t.kind==='moon' && t.coords===planet.coords && (t.own ? t.parent===planet.id : !moon?.id || moon.id===t.id));
      if(scan) list.push({...scan,player:planet.player});
      else if(moon) list.push({...planet,id:moon.id,name:moon.name||'Moon',kind:'moon'});
    }
    const layout=panel.closest('.profile-grid,.quick-preview');
    if(layout && !layout.querySelector('.planet-timeline')){
      const graph=layout.children[layout.matches('.quick-preview')?1:0];
      graph.after(planetTimeline(worlds,list,panel.dataset.playerName || worlds[0]?.player));
    }
    const sort={order:panel.dataset.sort||'coords',direction:Number(panel.dataset.dir)||1};
    panel.innerHTML=list.length ? primeRows(list,sort) : '<p class="muted">No observed planets here.</p>';
    panel.onclick=e=>{
      const key=e.target.closest('[data-ia-sort]')?.dataset.iaSort;
      if(!key)return;
      panel.dataset.sort=key;
      panel.dataset.dir=key===sort.order ? -sort.direction : ['coords','name','player'].includes(key)?1:-1;
      playerWorlds(panel);
      syncAttacks();
      panel.querySelector('[data-ia-sort="'+key+'"]').focus({preventScroll:true});
    };
  }

  const outcomes={AttackerVictory:'Attacker won',DefenderVictory:'Defender won',Draw:'Draw',MutualDestruction:'Mutual destruction'};
  function inspectBattle(row,lock=false){
    if(row!==battleRow){
      clearBattle();
      selected=null;
      battleRow=row;
      row.classList.add('ia-current');
      drawer.setAttribute('aria-label','Combat report');
      drawer.innerHTML=combatDetail(data.attacks[row.dataset.battle]);
      drawer.scrollTop=0;
    }
    openDrawer(lock);
  }
  function combatDetail(a){
    const side=(role,players)=>players.map(p=>`<section class="ia-group">
      <div class="ia-line"><span>${role}</span><a href="${link(p.id)}">${esc(p.name)}</a></div>
      ${p.units?.length?`<table class="ia-units"><thead><tr><th>Unit</th><th>Start</th><th>Lost</th><th>Left</th></tr></thead>
      <tbody>${p.units.map(u=>`<tr><td>${human(u.id)}</td><td>${fmt(u.start)}</td><td class="${u.lost?'ia-loss':''}">${fmt(u.lost)}</td><td>${fmt(u.remaining)}</td></tr>`).join('')}</tbody></table>` : ''}
    </section>`).join('');
    const resources=(title,values)=>values?`<section class="ia-group"><div class="ia-label">${title}</div>
      ${['metal','crystal','deuterium'].map(k=>`<div class="ia-line"><span>${human(k)}</span><b>${fmt(values[k])}</b></div>`).join('')}</section>`:'';
    return `<div class="ia-headline"><button type="button" data-fold aria-label="Close combat report">&rarr;</button>
      <div><strong>Combat report</strong><div class="ia-note">${esc(date(a.at))}</div></div></div>
      <strong>${esc(outcomes[a.outcome]||a.outcome||'Unknown')}</strong>
      <div class="ia-line"><span>${esc([a.name,a.kind,a.coords].filter(Boolean).join(' / '))}</span></div>
      ${a.rounds==null?'':`<div class="ia-note">Rounds &middot; ${fmt(a.rounds)}</div>`}
      ${side('Attacker',a.attackers)}${side('Defender',a.defenders)}
      ${resources('Loot',a.loot)}${resources('Debris',a.debris)}`;
  }
  function latestAttacks(panel){
    const owner=panel.dataset.attacks;
    const cutoff=Date.now()-168*hour;
    const battles=data.attacks.map((a,index)=>({a,index})).filter(({a})=>a.at>=cutoff && (!owner ||
      a.attackers.some(p=>p.id===owner) || a.defenders.some(p=>p.id===owner)));
    const side=players=>players.map(p=>`<a href="${link(p.id)}">${esc(p.name)}</a>`).join(', ') || 'Unknown';
    const rows=battles.map(({a,index})=>{
      const location=a.coords ? `<a href="https://orbitimperium.com/u/andromeda/location/${esc(a.coords)}" target="_blank" rel="noopener noreferrer">${esc(a.coords)}</a>` : '—';
      return `<tr data-battle="${index}"><td class="ia-left"><button type="button" aria-label="Show combat report ${esc(date(a.at))}">${esc(date(a.at))}</button></td><td class="ia-left">${side(a.attackers)}</td>
        <td class="ia-left">${side(a.defenders)}</td><td class="ia-left">${location}<small>${esc([a.name,a.kind].filter(Boolean).join(' · '))}</small></td>
        <td>${esc(outcomes[a.outcome]||a.outcome||'Unknown')}</td>
        ${['metal','crystal','deuterium'].map(k=>`<td>${a.loot?fmt(a.loot[k]):'—'}</td>`).join('')}</tr>`;
    }).join('');
    const heading=`<div class="panelhead"><h3>Latest attacks</h3><span>Past 7 days · ${fmt(battles.length)}</span></div>`;
    const message='No attacks in your reports for this period.';
    panel.innerHTML=heading+(rows ? `<div class="ia-board"><table class="ia-grid" aria-label="Latest attacks">
      <thead><tr><th class="ia-left">Local time</th><th class="ia-left">Attacker</th><th class="ia-left">Defender</th><th class="ia-left">World</th>
      <th>Outcome</th><th>Metal</th><th>Crystal</th><th>Deuterium</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="muted">${message}</p>`);
  }

  function coord(point) {
    const c = point?.coordinates;
    return c ? `${esc(c.galaxy)}:${esc(c.system)}:${esc(c.position)}${point.kind==='Moon'?' ☾':''}` : '??';
  }
  function hasFleetActivity(scan) {
    // A hidden manifest may contain a fleet. Only suppress confirmed quiet scans.
    return scan.rows.some(row=>!Array.isArray(row.ships) || !row.ships.length ||
      row.ships.some(ship=>ship.ship_type!=='EspionageProbe' && Number(ship.count)!==0));
  }
  const recentFlightWindow = 24 * hour;
  function playerFlights(owner) {
    const cutoff = Date.now() - recentFlightWindow;
    const matches = [];
    for (const scan of data.flights) {
      const rows = scan.rows.filter(row => row.owner?.id === owner &&
        Number(row.deadline?.at) > cutoff && hasFleetActivity({rows:[row]}));
      if (rows.length) matches.push({...scan,rows});
    }
    return matches.length
      ? `<div data-player-flights><div class="ia-label">Phalanx</div>${scans(matches)}</div>`
      : '';
  }
  let landingTimer;
  function updateLandings() {
    clearTimeout(landingTimer);
    const now = Date.now();
    let next = Infinity;
    for (const row of document.querySelectorAll('#ia-content [data-landing], [data-player-flights] [data-landing]')) {
      const at = Number(row.dataset.landing);
      row.classList.toggle('ia-landed', at <= now);
      if (at > now) next = Math.min(next, at);
      else if (!root) {
        const expires = at + recentFlightWindow;
        if (expires > now) next = Math.min(next, expires);
        else {
          const group = row.closest('[data-player-flights]');
          row.remove();
          if (group && !group.querySelector('[data-landing]')) group.remove();
        }
      }
    }
    if (next < Infinity) landingTimer = setTimeout(updateLandings, Math.min(next-now, 2147483647));
  }

  const debrisFmt = new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2});
  function salvage(row) {
    if(!row.ships && row.kind!=='Fleet')return '';
    const e=row.estimate;
    if(!e)return '<div class="ia-salvage">Est. debris ?? · Recyclers ??</div>';
    const hint = `${fmt(e.total)} total · ${fmt(e.metal)} metal · ${fmt(e.crystal)} crystal · ${fmt(e.deuterium)} deuterium`;
    return `<div class="ia-salvage" title="${esc(hint)}">
      <span>Est. debris <strong>${debrisFmt.format(e.total)}</strong></span>
      <span>Recyclers <strong>${fmt(e.recyclers)}</strong></span></div>`;
  }
  function scans(list, term='') {
    // Split multi-flight scans before sorting so other arrivals can fall between them.
    const events = list.flatMap(scan => {
      const rows = scan.rows.length ? scan.rows : [null];
      return rows.filter(row => !term || scan.coords.includes(term) ||
        row?.owner?.name?.toLowerCase().includes(term)).map(row => {
        const at = Number(row?.deadline?.at);
        return {scan,row,at:Number.isFinite(at) && at>0 ? at : 0};
      });
    });
    return events.sort((a,b)=>b.at-a.at || b.scan.at-a.scan.at).map(({scan,row,at})=>{
      const observed = `<span class="ia-note">Scan ${esc(scan.coords)}${scan.by==='Alliance'?' · Alliance':''} · ${esc(date(scan.at))} · ${age(scan.at)}</span>`;
      if(!row) return `<section class="ia-card"><div class="ia-headline"><strong>No movements observed</strong>${observed}</div></section>`;
      const from = coord(row.endpoints?.effective_origin), to = coord(row.endpoints?.effective_destination);
      const manifest = Array.isArray(row.ships) ? row.ships.map(s=>
        `<span><strong>${fmt(s.count)}</strong> ${human(s.ship_type)}</span>`).join('') : '';
      return `<section class="ia-card ia-flight"${at ? ` data-landing="${at}"` : ''}>
        <div class="ia-headline"><span class="ia-route">${esc(row.owner?.name || '??')} · ${esc(row.mission || row.kind)} · ${esc(row.phase)} · ${from} → ${to}</span>${observed}</div>
        <div class="ia-event">
          <div class="ia-arrival"><span>${esc(row.deadline?.kind || 'Arrival')}</span>
            <strong class="ia-destination">${to}</strong><strong>${at ? esc(date(at)) : '??'}</strong></div>
          <div class="ia-manifest">${manifest || '??'}</div>
          ${salvage(row)}
          ${['crashed','missed'].includes(row.intercept)?`<strong class="ia-result ${row.intercept}">${row.intercept}</strong>`:''}
        </div>
      </section>`;
    }).join('');
  }

  const numericColumns = {stock:'Total res',metal:'Metal',crystal:'Crystal',deuterium:'Deuterium',ships:'Ships',forts:'Defenses',salvage:'Fleet debris',score:'Target value'};
  const comparisons = {
    '<':(a,b)=>a<b, '≤':(a,b)=>a<=b, '=':(a,b)=>a===b, '≥':(a,b)=>a>=b, '>':(a,b)=>a>b
  };
  function expandFilters(open) {
    $('#ia-limits').hidden=!open;
    $('#ia-filter-toggle').setAttribute('aria-expanded',String(open));
  }
  function setupLimits() {
    $('#ia-prime-actions').hidden=false;
    $('#ia-limits').innerHTML=Object.entries(numericColumns).map(([key,label])=>{
      const initial=key==='ships'||key==='forts' ? '<' : '≥';
      const options=Object.keys(comparisons).map(op=>
        `<option${op===initial?' selected':''}>${esc(op)}</option>`).join('');
      return `<div class="ia-limit" data-key="${key}">
        <label for="limit-${key}">${label}</label>
        <select aria-label="${label} comparison">${options}</select>
        <input id="limit-${key}" type="number" inputmode="numeric" min="0" step="1" placeholder="Any" autocomplete="off">
      </div>`;
    }).join('');
    $('#ia-filter-toggle').onclick=()=>expandFilters($('#ia-limits').hidden);
    $('#ia-easy').onclick=()=>{
      for(const key of ['ships','forts']){
        const input=$('#limit-'+key);
        input.previousElementSibling.value='<';
        input.value=key==='ships'?'100':'500';
      }
      order='stock';
      direction=-1;
      expandFilters(true);
      draw();
    };
  }
  function columnFilters() {
    const filters=[];
    for(const field of document.querySelectorAll('#ia-limits .ia-limit')){
      const input=field.querySelector('input');
      if(input.value==='' && !input.validity.badInput)continue;
      const key=field.dataset.key, limit=input.valueAsNumber;
      const compare=comparisons[field.querySelector('select').value];
      filters.push(t=>Number.isFinite(t[key]) && compare(t[key],limit));
    }
    $('#ia-filter-toggle').textContent=filters.length ? `Filters (${filters.length})` : 'Filters';
    return filters;
  }
  function draw() {
    hide();
    const term = $('#ia-query').value.trim().toLowerCase().replace(/[[\]]/g,'');
    const origin = $('#ia-origin').value.trim().replace(/[[\]]/g,'');
    const [g,s] = origin.split(':').map(Number);
    const radius = $('#ia-radius').value;
    const hours = +$('#ia-age').value;
    const flightView = view==='phalanx';
    const limits=flightView ? [] : columnFilters();
    const hideQuiet = flightView && !$('#ia-show-all-scans').checked;
    const cutoff = Date.now() - (hours || (flightView ? 7 : 28)*24)*hour;
    const targets = (flightView ? data.flights : data.targets).filter(t=>{
      if ((t.at < cutoff && !(t.memoryOnly && !hours)) || (hideQuiet && !hasFleetActivity(t))) return false;
      if (!limits.every(matches=>matches(t))) return false;
      if (requestedPlayer && term===requestedPlayer.toLowerCase() && view==='player' && requestedPlayer!==t.player) return false;
      const [tg,ts] = t.coords.split(':').map(Number);
      if (origin && (tg!==g || (s && radius && Math.abs(s-ts)>Number(radius)))) return false;
      const search = [t.coords,t.player,t.name,...(t.rows || []).map(row=>row.owner?.name)].join(' ').toLowerCase();
      return search.includes(term);
    });
    const count = targets.length;
    const state = data.syncing ? 'Importing · results so far' : !data.complete ? 'Partial archive' : data.updatedAt ? 'Synced '+since(data.updatedAt) : '';
    const invalid = origin && !/^\d+:\d+(:\d+)?$/.test(origin);
    const statText = invalid ? 'Use galaxy:system, e.g. 1:53.' : radius && !origin ? 'Enter an origin to limit distance.' : '';
    $('#ia-state').textContent = [
      `${fmt(count)} ${flightView?'scan':'world'}${count===1?'':'s'}`,

      state,statText
    ].filter(Boolean).join(' · ');
    let html;
    if (!count) {
      const filtered = (flightView ? data.flights : data.targets).length>0;
      html = filtered ? empty('No matches','Change your search or reset the filters.') :
        empty(flightView?'No recent scans':'No recent espionage',data.syncing?'Reports are still importing.':'');
    } else if (flightView) {
      html = scans(targets,term);
    } else {
      html = primeRows(targets);
    }
    $('#ia-content').innerHTML = html;
    syncAttacks();
    if (flightView) updateLandings();
  }

  // Recon is public. Hydrate separate, private hints only after an authenticated
  // same-origin request. Never join using coordinates alone: colonies can change.
  const byOwner=new Map();
  const compact = new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
  const icons = {
    Metal:'M2 17 6 7 15 4 22 16 14 20Z M2 17 11 13 6 7 M15 4 11 13 14 20 M11 13 22 16',
    Crystal:'M12 2 7 9 9 19 12 22 16 18 17 8Z M12 2 12 22 M7 9 12 12 17 8 M7 9 3 6 4 16 9 19 M17 8 21 6 20 15 16 18',
    Deuterium:'M14 6 19 16 M10 6 5 16 M7 18H17 M9.5 4.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0 -5 0 M2 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0 -5 0 M17 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0 -5 0',
    Ships:'M12 2 22 21 12 16 2 21Z M12 2V16',
    Defenses:'M12 2 21 5V11C21 16 17 20 12 22C7 20 3 16 3 11V5Z M12 2V22'
  };
  function quantity(n) {
    const short = n>=1e6 ? fmt(Math.round(n/1000))+' k' : fmt(n);
    return `<span class="ia-exact">${fmt(n)}</span><span class="ia-short">${short}</span><span class="ia-tiny">${n==null?'??':compact.format(n)}</span>`;
  }
  function galaxyStats(t){
    const values=Object.entries(icons).map(([label,path])=>{
      const [count,section]=label==='Ships' ? [t.ships,t.fleet]
        : label==='Defenses' ? [t.forts,t.defenses]
        : [t.resources?.data?.[label.toLowerCase()],t.resources];
      const stamp=section?.at;
      const killed=label==='Ships' && destruction(t);
      const hint=killed ? 'Fleet destroyed · '+date(t.destroyedAt) : label+': '+(count==null?'Unknown':fmt(count)+' · '+since(stamp))+(label==='Ships' && fleetLead(t,true)?' · Fleet last seen here: '+fmt(sum(t.lastFleet.data))+' · '+since(t.lastFleet.at):'');
      return `<span title="${esc(hint)}" aria-label="${esc(hint)}">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>
        <span>${killed || quantity(count)}${label==='Ships'?fleetLead(t,true):''}</span>
      </span>`;
    });
    return '<div class="ia-galaxy-stats">'+values.join('')+'</div>';
  }
  let attackUser;
  const marks = new Set();
  const attackKey = id => 'atlas:attack:'+attackUser+':'+id;
  function attackBox(id,world){
    return `<label class="ia-attack"><input type="checkbox" data-attack="${esc(id)}" data-world="${esc(world)}" disabled>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 21 21 12 16 3 21Z"/><path d="M12 8v8"/></svg></label>`;
  }
  function updateAttack(box, checked){
    const label=checked?'Attacking':"I'm attacking";
    box.checked=checked;
    box.disabled=false;
    box.parentElement.title=label;
    box.setAttribute('aria-label',label+' · '+box.dataset.world);
  }
  function syncAttacks(){
    if(!attackUser)return;
    for(const box of document.querySelectorAll('.ia-attack input')){
      const key=attackKey(box.dataset.attack);
      let checked=marks.has(key);
      try { checked=localStorage.getItem(key)==='1'; } catch {}
      updateAttack(box,checked);
    }
  }
  window.addEventListener('atlas-login',e=>{attackUser=e.detail;syncAttacks()});
  window.addEventListener('storage',e=>{if(!e.key || e.key.startsWith('atlas:attack:'))syncAttacks()});
  document.addEventListener('change',e=>{
    const box=e.target;
    if(!box.matches('.ia-attack input'))return;
    const key=attackKey(box.dataset.attack);
    if(box.checked)marks.add(key); else marks.delete(key);
    try {
      if(box.checked)localStorage.setItem(key,'1'); else localStorage.removeItem(key);
    } catch {}
    updateAttack(box,box.checked);
  });
  function intelButton(t){
    return `<button class="ia-jump" type="button" aria-label="Inspect ${title(t)}" title="${esc(date(t.at))}"><time datetime="${new Date(t.at).toISOString()}">${since(t.at)}</time>${hitStamp(t)}</button>`;
  }
  function addMoon(row){
    const coords=row.querySelector('.location-coordinate').textContent;
    const moon=byOwner.get(row.dataset.iaPlanetOwner)?.find(t=>t.kind==='moon' && t.coords===coords && (!t.own || t.parent===row.dataset.iaBody));
    if(!moon || row.nextElementSibling?.classList.contains('ia-moon-row'))return;
    row.insertAdjacentHTML('afterend',`<article class="location-row ia-moon-row" data-ia-index="${moon.index}" aria-label="Moon at ${esc(coords)}">
      ${moon.own?'':attackBox(moon.id,coords+' moon')}
      <div class="location-details">
        <span class="location-name"><span class="moon-orb"></span><span class="ia-body-name">${moon.own?title(moon):esc(moon.name||'Moon')}</span>${intelButton(moon)}</span>
        ${galaxyStats(moon)}
      </div></article>`);
  }
  const observer=new MutationObserver(decorateRecon);
  function decorateRecon(){
    const container=$('#view');
    for(const panel of container.querySelectorAll('[data-player-worlds]:empty'))playerWorlds(panel);
    if(!data.attacks)return;
    for(const panel of container.querySelectorAll('[data-attacks]:empty'))latestAttacks(panel);
    if(battleRow && !battleRow.isConnected)fold(true);
    if(selected && !container.querySelector('.system-list'))fold(true);
    for(const row of container.querySelectorAll('.location-row.occupied')){
      addMoon(row);
      if(!row.querySelector('.ia-attack'))row.insertAdjacentHTML('afterbegin',attackBox(row.dataset.iaBody,row.querySelector('.location-coordinate').textContent+' planet'));
    }
    syncAttacks();
    for(const el of container.querySelectorAll('[data-ia-body]:not([data-ia-index])')){
      const t=byId.get(el.dataset.iaBody);
      if(!t || t.owner!==el.dataset.iaPlanetOwner)continue;
      const cell=el.querySelector('.location-name,td:last-child');
      if(!cell)continue;
      el.dataset.iaIndex=t.index;
      if(el.classList.contains('location-row')){
        cell.insertAdjacentHTML('afterend',galaxyStats(t));
        if(!cell.querySelector('.ia-body-name')){
          const name=document.createElement('span');
          name.className='ia-body-name';
          name.title=t.name || t.coords;
          name.append(...cell.childNodes);
          cell.append(name);
        }
      }
      cell.insertAdjacentHTML('beforeend',intelButton(t));
    }
    for(const el of container.querySelectorAll('a[href^="#player/"],[data-player-match]')){
      if(el.closest('.location-row'))continue;
      const id=el.dataset.iaOwner || decodeURIComponent(el.hash.slice(8));
      if(byOwner.has(id))el.dataset.iaPlayer=id;
    }
    for(const panel of container.querySelectorAll('[data-ia-profile]:empty')){
      const list=(byOwner.get(panel.dataset.iaOwner)||[]).filter(t=>t.kind==='moon'||panel.dataset.iaWorlds.split(',').includes(t.id));
      const flights=playerFlights(panel.dataset.iaOwner);
      if(!list.length && !flights)continue;
      panel.className='ia-inline';
      const intel=list.length ? '<div class="ia-label">Latest intelligence</div>'+profile(panel.dataset.iaProfile,list) : '';
      panel.innerHTML=flights+intel;
      if(flights)updateLandings();
    }
  }
  if(root){
    if(view==='prime'){
      setupLimits();
      loadScores();
      root.classList.add('ia-prime');
    }
    document.title=(view==='phalanx'?'Phalanx':'Prime Targets')+' · Orbit Archives';
    document.querySelector('.ia-switch a[href$="'+view+'"]').setAttribute('aria-current','page');
    $('#ia-query').value = requestedPlayer || '';
    $('#ia-scan-options').hidden = view!=='phalanx';
    $('#ia-tools').addEventListener('input',draw);
    $('#ia-reset').onclick = ()=>{
      for (const input of document.querySelectorAll('#ia-tools input:not([type=checkbox])')) input.value = '';
      $('#ia-show-all-scans').checked = false;
      $('#ia-age').value='0';
      if(view==='prime'){
        for(const select of document.querySelectorAll('#ia-limits select')){
          select.value=select.querySelector('[selected]').value;
        }
        order='score';
        direction=-1;
      }
      if (params.has('player')) history.replaceState(null,'','/intel?view='+view);
      draw();
    };
    $('#ia-content').onclick = e=>{
      const key = e.target.closest('button[data-ia-sort]')?.dataset.iaSort;
      if (!key) return;
      direction = key===order ? -direction : ['coords','name','player'].includes(key)?1:-1;
      order = key;
      draw();
    };
  }
  function clearRecon(){
    clearTimeout(landingTimer);
    observer.disconnect();
    timelineSize.disconnect();
    for(const el of document.querySelectorAll('#view [data-ia-profile],#view [data-player-worlds],#view [data-attacks]'))el.replaceChildren();
    for(const el of document.querySelectorAll('#view .planet-timeline,#view .ia-attack,#view .ia-moon-row,#view .ia-galaxy-stats,#view .ia-jump'))el.remove();
    for(const el of document.querySelectorAll('#view [data-ia-index],#view [data-ia-player]')){
      delete el.dataset.iaIndex;
      delete el.dataset.iaPlayer;
    }
  }
  let timer, expiryTimer, request=0;
  async function load() {
    clearTimeout(timer);
    const id=++request;
    try {
      const response = await fetch('/api/intel',{cache:'no-store',credentials:'same-origin',headers:root ? {} : {'x-atlas-overlay':'1'}});
      if(id!==request)return;
      if (response.status===401 || response.status===403) {
        hide();
        fold(true);
        if(!root){
          data={targets:[],flights:[]};
          byId.clear();
          byOwner.clear();
          refreshRecon();
        }
        if (root) {
          $('#ia-state').textContent='Private intelligence';
          $('#ia-content').innerHTML = empty('Sign in to view intelligence','Connect your Orbit account to see your own observations.');
        }
        return;
      }
      if (!response.ok) throw new Error('Import unavailable');
      const rows = await response.json();
      if(id!==request)return;
      hide();
      const moons=root ? [] : rows.moons||[];
      const targets=rows.targets.filter(t=>!moons.some(m=>m.id===t.id ||
        (t.kind==='moon' && t.owner===m.owner && t.coords===m.coords)));
      data = {...rows, targets:targets.concat(moons).map(targetTotals)};
      byId.clear();
      byOwner.clear();
      for(const target of data.targets){
        byId.set(target.id,target);
        if(!byOwner.has(target.owner))byOwner.set(target.owner,[]);
        byOwner.get(target.owner).push(target);
      }
      clearTimeout(expiryTimer);
      const expiry=data.targets.reduce((next,t)=>t.destroyedAt?Math.min(next,t.destroyedAt+48*hour):next,Infinity);
      if(Number.isFinite(expiry))expiryTimer=setTimeout(load,Math.max(5000,expiry-Date.now()+1000));
      refreshSelection();
      if (root) {
        $('#ia-tools').hidden=false;
        draw();
        if (data.syncing) timer=setTimeout(load,30000);
      } else {
        refreshRecon();
      }
    } catch {
      if (root) $('#ia-state').textContent='Could not load observations. Reload to try again.';
    }
  }
  window.addEventListener('atlas-refresh',load);
  if(root)load();
  else {
    refreshRecon();
    window.addEventListener('atlas-login',load,{once:true});
  }
  function refreshRecon(){
    clearRecon();
    document.body.classList.toggle('recon-intel',!!data.attacks);
    decorateRecon();
    observer.observe($('#view'),{childList:true,subtree:true});
  }
  setInterval(()=>{
      for(const time of document.querySelectorAll('.system-list .ia-jump time')){
        const label=since(Date.parse(time.dateTime));
        if(time.textContent!==label)time.textContent=label;
      }
    },60000);
})();
