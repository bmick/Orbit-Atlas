import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {gunzipSync,gzipSync} from 'node:zlib';

const universe='d0cc4915-5e59-4b1b-a223-df1e2048ef18';
const feedBase='https://orbitimperium.com/v1/public/universes/'+universe+'/';
const assets=['app.mjs','comparison.mjs','coordinates.mjs','player-search.mjs','leaderboard.mjs','rank-history.mjs','style.css','favicon.svg'];
const schedules={players:'00:15, 06:15, 12:15, 18:15 UTC',planets:'00:15 UTC daily'};
const sixHours=6*3600_000;
const offset=15*60_000;
export function slotFor(now) {
  return Math.floor((now-offset)/sixHours)*sixHours+offset;
}

export function normalize(feed,d) {
  if (d.universe!==universe || !d.epoch || d.schema_version!==1 ||
      !Number.isSafeInteger(d.sampled_at) || !Number.isSafeInteger(d.next_refresh_at) ||
      !Array.isArray(d[feed]) || !d[feed].length) throw new Error('Invalid public snapshot');
  const observation={universe,epoch:d.epoch,schema_version:d.schema_version,sampled_at:d.sampled_at,
    next_refresh_at:d.next_refresh_at,collected_at:d.collected_at??Date.now()};
  if(feed==='players') {
    observation.players=d.players.map(p=>{
      if(!p.player_id || !p.username || !Number.isInteger(p.rank) || !/^\d+$/.test(p.points)) throw new Error('Invalid player');
      return {...p,player:p.player_id};
    });
  } else {
    observation.planets=d.planets.map(p=>{
      const {galaxy,system,position}=p.coordinates??{};
      if(!(p.planet_id || p.id) || !(p.owner_player_id || p.owner) || ![galaxy,system,position].every(Number.isInteger))
        throw new Error('Invalid planet');
      return {id:p.planet_id??p.id,owner:p.owner_player_id??p.owner,name:p.name,coordinates:{galaxy,system,position}};
    });
  }
  return observation;
}

async function save(pool,feed,editions){
  await pool.query(`INSERT INTO atlas_public_editions (feed, epoch, sampled_at, payload)
    SELECT $1, item->>'epoch', (item->>'sampled_at')::bigint, item FROM jsonb_array_elements($2::jsonb) item
    ON CONFLICT DO NOTHING`,[feed,JSON.stringify(editions)]);
}

export async function initialize(pool){
  await pool.query(`CREATE TABLE IF NOT EXISTS atlas_public_editions (
    feed text NOT NULL, epoch text NOT NULL, sampled_at bigint NOT NULL, payload jsonb NOT NULL,
    PRIMARY KEY(feed,epoch,sampled_at))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS atlas_public_runs (
    feed text NOT NULL, slot bigint NOT NULL, started_at timestamptz DEFAULT now(), status text NOT NULL,
    retry_after bigint, sampled_at bigint, PRIMARY KEY(feed,slot))`);
  // The legacy tracker attached one latest planet map to all 58 standings.
  // Keep just that one dated map; do not manufacture historical planet records.
  const previous=JSON.parse(gunzipSync(await readFile(new URL('./andromeda.json.gz',import.meta.url))));
  const last=previous.snapshots.at(-1);
  const existing=await pool.query('SELECT feed,sampled_at FROM atlas_public_editions WHERE epoch=$1',[last.epoch]);
  const seen=new Set(existing.rows.map(r=>r.feed+':'+r.sampled_at));
  const absent=previous.snapshots.filter(p=>!seen.has('players:'+p.sampled_at));
  if(absent.length) await save(pool,'players',absent.map(p=>normalize('players',p)));
  if(!seen.has('planets:'+last.planet_sampled_at)) {
    await save(pool,'planets',[normalize('planets',{...last,...previous.feeds.planets})]);
  }
}

function retryTime(raw,now){
  if(!raw)return null;
  if(/^\d+$/.test(raw))return now+Number(raw)*1000;
  return Date.parse(raw)||null;
}

async function collect(pool,feed,slot,now,request) {
  // Claim the scheduled slot durably *before* network I/O. A crash or network
  // failure never causes a second API attempt during the same slot.
  const claimed=await pool.query(`INSERT INTO atlas_public_runs(feed,slot,status)
    VALUES ($1,$2,'started') ON CONFLICT DO NOTHING RETURNING slot`,[feed,slot]);
  if(!claimed.rows.length)return;
  let status='unavailable',retry=null,sampled=null;
  const backoff=await pool.query('SELECT MAX(retry_after) AS until_ms FROM atlas_public_runs');
  if(Number(backoff.rows[0].until_ms)>now)status='deferred';
  else {
    try {
      const response=await request(feedBase+feed,{redirect:'error',signal:AbortSignal.timeout(25000)});
      if(response.ok) {
        const body=normalize(feed,await response.json());
        await save(pool,feed,[body]);
        const stored=await pool.query('SELECT sampled_at FROM atlas_public_editions WHERE feed=$1 AND epoch=$2 AND sampled_at=$3',[feed,body.epoch,body.sampled_at]);
        sampled=Number(stored.rows[0].sampled_at);
        status='stored';
      }else{
        status='http-'+response.status;
        retry=retryTime(response.headers.get('retry-after'),now);
        if(![404,429,503].includes(response.status))console.error('Recon:',feed,status);
      }
    }catch(err){
      if(!['TimeoutError','AbortError','TypeError'].includes(err.name))console.error('Recon: failed to validate or persist',feed);
    }
  }
  await pool.query('UPDATE atlas_public_runs SET status=$3,retry_after=$4,sampled_at=$5 WHERE feed=$1 AND slot=$2',[feed,slot,status,retry,sampled]);
}
export async function runDue(pool,now=Date.now(),request=fetch) {
  const current=slotFor(now);
  // A catch-up after a restart can read only the latest upstream edition.
  // A delayed midnight slot may still be due, even if a later slot is current.
  const previous=await pool.query('SELECT MAX(slot) AS slot FROM atlas_public_runs');
  const last=Number(previous.rows[0].slot);
  const midnight=current-current%86400000+offset;
  if(last && last<=midnight && midnight<current) {
    await collect(pool,'players',midnight,now,request);
    await collect(pool,'planets',midnight,now,request);
  }
  await collect(pool,'players',current,now,request);
  if(current===midnight)await collect(pool,'planets',current,now,request);
}

export async function archive(pool,latestOnly=false) {
  const {rows}=await pool.query(`SELECT payload FROM atlas_public_editions
    WHERE feed='players' ORDER BY sampled_at DESC`+(latestOnly?' LIMIT 1':''));
  const last=rows[0]?.payload;
  const map=last && (await pool.query("SELECT payload FROM atlas_public_editions WHERE feed='planets' AND epoch=$1 ORDER BY sampled_at DESC LIMIT 1",[last.epoch])).rows[0]?.payload;
  const stamp=p=>p?{sampled_at:p.sampled_at,next_refresh_at:p.next_refresh_at}:null;
  const snapshots=rows.reverse().map(r=>({...r.payload,planets:[],planet_sampled_at:null}));
  // The client needs only today's map, never a separate repeated map per rank sample.
  if(map)Object.assign(snapshots.at(-1),{planets:map.planets,planet_sampled_at:map.sampled_at});
  return {configured:true,status:'ready',schedules,feeds:{players:stamp(last),planets:stamp(map)},snapshots};
}

export async function mount(app,pool) {
  await initialize(pool);
  app.get('/recon',(_req,res)=>res.sendFile(fileURLToPath(new URL('./index.html',import.meta.url))));
  for(const name of assets)app.get('/recon/'+name,(_req,res)=>res.sendFile(fileURLToPath(new URL('./'+name,import.meta.url))));
  app.get('/recon/latest',async (_req,res)=>res.json((await archive(pool,true)).snapshots[0]));
  app.get('/recon/data',async (req,res)=>{
    const payload=await archive(pool);
    res.type('application/json').vary('Accept-Encoding').set('Cache-Control','no-cache');
    if(req.acceptsEncodings('gzip'))return res.set('Content-Encoding','gzip').send(gzipSync(JSON.stringify(payload),{level:2}));
    res.json(payload);
  });
  if(process.env.RECON_SYNC!=='off'){
    let busy=false,processed;
    const tick=async()=>{
      const now=Date.now(),slot=slotFor(now);
      if(busy || slot===processed)return;
      busy=true;
      try{await runDue(pool,now);processed=slot}
      catch{console.error('Recon: check database availability')}
      finally{busy=false}
    };
    void tick();
    setInterval(tick,30000).unref();
  }
}
