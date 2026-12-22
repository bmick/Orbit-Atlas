export function refreshQueue(importReports){
  const running=new Map(),manual=new Map(),retry=new Map(),paused=new Set()
  async function start(login,latestOnly){
    if(paused.has(login))return {paused:true}
    if(retry.get(login)>Date.now())return {retry:retry.get(login)}
    try{
      return await importReports(login,latestOnly)??{}
    }catch(e){
      console.error('Private sync failed',e.status||e.name)
      if([401,403].includes(e.status)){
        paused.add(login)
        return {paused:true}
      }
      if(e.retry){
        retry.set(login,e.retry)
        return {retry:e.retry}
      }
      return {failed:true}
    }
  }
  function run(login,latestOnly=false){
    if(running.has(login))return running.get(login)
    const job=start(login,latestOnly).finally(()=>running.delete(login))
    running.set(login,job)
    return job
  }
  function pull(login){
    if(manual.has(login))return manual.get(login)
    // If a background import already read the head, check it again after it finishes.
    const job=(running.get(login)??Promise.resolve()).then(()=>run(login,true)).finally(()=>manual.delete(login))
    manual.set(login,job)
    return job
  }
  return {running,paused,run,pull}
}
