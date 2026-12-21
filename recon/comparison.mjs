export const compareLimit=5;
export const compareColors=['#70d6bc','#efc077','#a7b6ff','#f69bb4','#92cef6'];
export function compareRoute(ids){
 return '#players?'+new URLSearchParams(ids.slice(0,compareLimit).map(id=>['compare',id]));
}
export function compareIds(route){
 const [page,params]=route.split('?');
 if(page!=='players'||!params)return [];
 return [...new Set(new URLSearchParams(params).getAll('compare').filter(Boolean))].slice(0,compareLimit);
}
export function comparisonSeries(ids,snapshots){
 return ids.flatMap((id,i)=>{
  let player,segment=[];
  const segments=[];
  for(const s of snapshots){
   const p=s.players.find(p=>p.player===id);
   if(!p){segment=[];continue}
   player=p;
   if(!segment.length)segments.push(segment);
   segment.push({time:s.sampled_at,points:Number(p.points)});
  }
  return player?[{player,segments,color:compareColors[i]}]:[];
 });
}
