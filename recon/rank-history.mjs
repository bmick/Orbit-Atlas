// Match the six-hour observation nearest to 24 hours ago. A missing interval
// must not turn a 30-hour (or older) comparison into a claimed 24-hour change.
export function baseline24h(snapshots,current){
 if(!current)return null;
 const target=current.sampled_at-86400000;
 return snapshots.filter(s=>s!==current&&s.universe===current.universe&&s.epoch===current.epoch&&Math.abs(s.sampled_at-target)<=3*3600000)
  .sort((a,b)=>Math.abs(a.sampled_at-target)-Math.abs(b.sampled_at-target)||a.sampled_at-b.sampled_at)[0]??null;
}
export function rankChange(player,baseline){
 const previous=baseline?.players.find(p=>p.player===player.player);
 return previous?previous.rank-player.rank:null;
}
