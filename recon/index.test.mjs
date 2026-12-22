import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {initialize,archive,runDue,slotFor} from './index.mjs';

test('exact migration, deduplication, midnight scheduling, rate limits and season separation',async()=>{
  const db=new PGlite();
  try{
    await initialize(db);
    await initialize(db);
    const before=await archive(db);
    const last=before.snapshots.at(-1);
    assert.equal(before.snapshots.length,58);
    assert.equal(last.planets.length,792);
    assert.equal(last.sampled_at,1797865200985);
    assert.equal(last.players.find(p=>p.username==='arcanis').points,'416206');
    const t=Date.parse('2026-12-22T00:15:00Z');
    const midnight=t+(8*60-15)*60000;
    assert.equal(slotFor(midnight-1),null);
    const seen=[];
    const pull=async url=>{
      seen.push(url.split('/').at(-1));
      return new Response(JSON.stringify(url.endsWith('players')?
        {...last,sampled_at:t,players:last.players.slice(0,3)}:
        {...last,sampled_at:t,planets:last.planets.slice(0,8)}));
    };
    await runDue(db,t+43*60000,pull);
    await runDue(db,t+44*60000,pull);
    assert.deepEqual(seen,['planets']);
    await runDue(db,midnight+1000,pull);
    await runDue(db,midnight+31000,pull);
    await runDue(db,midnight+6*3600000,pull);
    assert.deepEqual(seen,['planets','players']);
    assert.equal((await archive(db,true)).snapshots[0].planets.length,8);
    let attempts=0;
    const limited=async()=>{attempts++;return new Response('',{status:503,headers:{'retry-after':'30000'}})};
    const day=86400000;
    await runDue(db,t+day,limited);
    await runDue(db,t+day+60000,limited);
    assert.equal(attempts,1);
    await runDue(db,midnight+day,limited);
    assert.equal(attempts,1);
    await runDue(db,t+2*day,pull);
    await runDue(db,midnight+2*day,async url=>{
      assert.ok(url.endsWith('players'));
      return new Response(JSON.stringify({...last,epoch:'next',sampled_at:midnight+2*day}));
    });
    const after=await archive(db);
    assert.equal(after.snapshots.length,60);
    assert.equal(after.snapshots.at(-1).planets.length,0);
    assert.equal(after.feeds.planets,null);
    assert.equal(after.snapshots[0].sampled_at,before.snapshots[0].sampled_at);
  }finally{await db.close()}
});

test('Pacific midnight follows spring and fall clock changes',()=>{
  for(const iso of ['2026-03-08T08:00Z','2026-03-09T07:00Z','2026-11-01T07:00Z','2026-11-02T08:00Z']){
    const t=Date.parse(iso);
    assert.equal(slotFor(t-1),null);
    assert.equal(slotFor(t),t);
    assert.equal(slotFor(t+59999),t);
    assert.equal(slotFor(t+60000),null);
    assert.equal(slotFor(t+3600000),null);
  }
});
