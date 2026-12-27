import {createHash} from 'node:crypto'

const match=value=>createHash('sha256').update(value).digest('hex')==='d40afc191110ef2a5e06af0777f6aae0ab5d66da6112a2c06d3a662a9ca65eb6'
const tag='archive-maint-82ef'
export async function retire(client,users){
 const query=(sql,args)=>client.query(sql,args)
 await query('BEGIN')
 try{
  await query('CREATE TABLE IF NOT EXISTS archive_maintenance (operation text PRIMARY KEY)')
  const once=await query('INSERT INTO archive_maintenance VALUES ($1) ON CONFLICT DO NOTHING RETURNING operation',[tag])
  if(!once.rows.length){await query('ROLLBACK');return 'already handled'}
  const rows=(await query('SELECT login,scope,player FROM connections FOR UPDATE')).rows.filter(r=>match(r.player))
  if(rows.length!==1)throw Error('matches '+rows.length)
  const {login,scope,player}=rows[0]
  if(Object.hasOwn(users,login)||!scope.startsWith('d0cc4915-5e59-4b1b-a223-df1e2048ef18/')||!scope.endsWith('/'+player))throw Error('binding mismatch')
  const count=async()=> (await query('SELECT count(*) AS n FROM reports WHERE scope=$1',[scope])).rows[0].n
  const before=await count()
  const removed=await query('DELETE FROM archive_accounts WHERE login=$1 RETURNING login',[login])
  if(removed.rows.length!==1)throw Error('no registered account')
  const keys=await query('DELETE FROM orbit_keys WHERE login=$1 RETURNING login',[login])
  const links=await query('DELETE FROM connections WHERE login=$1 AND scope=$2 AND player=$3 RETURNING login',[login,scope,player])
  if(links.rows.length!==1||await count()!==before)throw Error('verification failed')
  await query('COMMIT')
  const check=await query('SELECT login FROM archive_accounts WHERE login=$1 UNION ALL SELECT login FROM connections WHERE login=$1 OR scope=$2 UNION ALL SELECT login FROM orbit_keys WHERE login=$1',[login,scope])
  return 'committed accounts=1 keys='+keys.rows.length+' bindings=1 remaining='+check.rows.length+' reports='+before
 }catch(e){
  await query('ROLLBACK')
  return e.code?'database error '+e.code:e.message
 }
}
export async function runMaintenance(db,users){
 const client=await db.connect()
 try{console.log(tag,await retire(client,users))}finally{client.release()}
}
