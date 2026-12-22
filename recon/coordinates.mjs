export function validSystem(galaxy,system){return galaxy===1&&Number.isSafeInteger(system)&&system>=1&&system<=100}
export function parseCoordinates(value){
 const text=String(value).trim();
 const m=/^(?:\[\s*(\d+)\s*:\s*(\d+)\s*:\s*(\d+)\s*\]|(\d+)\s*:\s*(\d+)\s*:\s*(\d+))$/.exec(text);
 if(!m)return null;
 const [galaxy,system,position]=(m[1]?[m[1],m[2],m[3]]:[m[4],m[5],m[6]]).map(Number);
 return validSystem(galaxy,system)&&Number.isSafeInteger(position)&&position>=1&&position<=15?{galaxy,system,position}:null;
}
