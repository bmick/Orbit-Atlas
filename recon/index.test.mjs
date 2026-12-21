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
    assert.equal(slotFor(t-1),t-6*3600000);
    const seen=[];
    const pull=async url=>{
      seen.push(url.split('/').at(-1));
      return new Response(JSON.stringify(url.endsWith('players')?
        {...last,sampled_at:t,players:last.players.slice(0,3)}:
        {...last,sampled_at:t,planets:last.planets.slice(0,8)}));
    };
    await runDue(db,t+43*60000,pull);
    await runDue(db,t+44*60000,pull);
    assert.deepEqual(seen,['players','planets']);
    assert.equal((await archive(db,true)).snapshots[0].planets.length,8);
    let attempts=0;
    const limited=async()=>{attempts++;return new Response('',{status:503,headers:{'retry-after':'24000'}})};
    await runDue(db,t+6*3600000,limited);
    await runDue(db,t+7*3600000,limited);
    await runDue(db,t+12*3600000,limited);
    assert.equal(attempts,1);
    await runDue(db,t+18*3600000,async url=>{
      assert.ok(url.endsWith('players'));
      return new Response(JSON.stringify({...last,epoch:'next',sampled_at:t+18*3600000}));
    });
    const after=await archive(db);
    assert.equal(after.snapshots.length,60);
    assert.equal(after.snapshots.at(-1).planets.length,0);
    assert.equal(after.feeds.planets,null);
    assert.equal(after.snapshots[0].sampled_at,before.snapshots[0].sampled_at);
  }finally{await db.close()}
});
