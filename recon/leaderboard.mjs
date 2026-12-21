export function leaderboard(current,previous,query,sort,filters){
 const counts=new Map();for(const p of current.planets)counts.set(p.owner,(counts.get(p.owner)||0)+1);
 const old=new Map((previous?.players||[]).map(p=>[p.player,p]));
 const rows=current.players.filter(p=>p.username.toLowerCase().includes(query.toLowerCase())).map(p=>({...p,planets:counts.get(p.player)||0,change:old.has(p.player)?BigInt(p.points)-BigInt(old.get(p.player).points):null}));
 const value=(p,key)=>key==='player'?p.username:key==='points'?BigInt(p.points):p[key];
 return rows.filter(p=>Object.entries(filters).every(([key,f])=>{const v=value(p,key);return (f.min===''&&f.max==='')||(v!==null&&(f.min===''||BigInt(v)>=BigInt(f.min))&&(f.max===''||BigInt(v)<=BigInt(f.max)))}))
 .sort((a,b)=>{const av=value(a,sort.key),bv=value(b,sort.key);if(av===null||bv===null)return av===bv?a.rank-b.rank:av===null?1:-1;const n=sort.key==='player'?av.localeCompare(bv):av<bv?-1:av>bv?1:0;return n*(sort.direction==='asc'?1:-1)||a.rank-b.rank||a.player.localeCompare(b.player)});
}
