import {parseCoordinates} from './coordinates.mjs';
export function lookupPlayers(value,current){
 const text=value.trim();if(!text)return {kind:'empty',players:[]};
 let coordinateText=text;
 if(/^https?:\/\//i.test(text)){
  let url;try{url=new URL(text)}catch{return {kind:'error',message:'Enter a valid Orbit location link.',players:[]}}
  const match=/^\/u\/([^/]+)\/location\/([^/]+)\/?$/.exec(url.pathname);
  if(url.protocol!=='https:'||url.hostname.toLowerCase()!=='orbitimperium.com'||!match)return {kind:'error',message:'Use an Orbit planet location link.',players:[]};
  if(match[1].toLowerCase()!=='andromeda')return {kind:'error',message:'This tracker covers the Andromeda universe.',players:[]};
  try{coordinateText=decodeURIComponent(match[2])}catch{return {kind:'error',message:'Invalid coordinates in that link.',players:[]}}
 }
 const coordinates=parseCoordinates(coordinateText);
 if(coordinates){const planet=current.planets.find(p=>['galaxy','system','position'].every(k=>p.coordinates[k]===coordinates[k]));const player=planet&&current.players.find(p=>p.player===planet.owner);return {kind:'location',coordinates,planet,players:player?[player]:[]};}
 if(coordinateText!==text||/^\[?\d+\s*:/.test(text))return {kind:'error',message:'Use coordinates like 1:1:7 or [1:1:7].',players:[]};
 const q=text.toLocaleLowerCase();return {kind:'name',players:current.players.filter(p=>p.username.toLocaleLowerCase().includes(q)).sort((a,b)=>{const priority=p=>p.username.toLocaleLowerCase()===q?0:p.username.toLocaleLowerCase().startsWith(q)?1:2;return priority(a)-priority(b)||a.rank-b.rank}).slice(0,8)};
}
