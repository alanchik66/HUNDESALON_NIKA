import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { collect, eventsForDay, eligible } from './index.mjs';

const now = Date.parse('2026-12-20T09:15:00Z');
const last = '2026-12-19';
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
  const env = {
    ARCHIVE: { prepare: sql => ({ bind: (...args) => ({
      all: () => ({results: db.prepare(sql).all(...args)}), run: () => db.prepare(sql).run(...args)
    }) }) },
    SCRIPT_NAME: 'fixture', ZONE_TAG: 'zone', ACCOUNT_TAG: 'account', ANALYTICS_TOKEN: Symbol()
  };
  return { db, env };
}
const events = n => ({ zones: [{ firewallEventsAdaptive: Array(n) }] });
const pages = d => ({ accounts: [{ pagesFunctionsInvocationsAdaptiveGroups:
  [{ dimensions:{ date: d }, sum: { requests: 9, errors: 1 } }] }] });
const ok = async (_,q,v) => v.z ? events(3) : pages(v.from.slice(0,10));
test('No public HTTP handler, Berlin 10:15 on both sides of DST', () => {
  assert.equal(worker.fetch, undefined);
  for (const [d,h] of [['2026-03-28',9],['2026-03-29',8],['2026-10-24',8],['2026-10-25',9]]) {
    const time = Date.parse(d) + h*3600000 + 15*60000;
    assert.equal(eligible(time),true);
    assert.equal(eligible(time-3600000),false);
  }
});
test('Parallel invocations do not duplicate daily records', async t => {
  const {db,env}=fixture(t);
  await Promise.all([collect(env,now,ok),collect(env,now,ok)]);
  assert.deepEqual(db.prepare('SELECT * FROM daily').all().map(r=>({...r})),
    [{ day:last, requests:9, errors:1, sampled_events:3 }]);
});
test('Missing Pages data stay null, retry never overwrites a previous sample', async t => {
  const {db,env}=fixture(t);
  await assert.rejects(collect(env,now,async (_,q,v)=>v.z?events(0):pages('2026-12-18')), /Pages/);
  const rec=()=>db.prepare('SELECT * FROM daily WHERE day=?').get(last);
  assert.equal(rec().requests,null);
  assert.equal(rec().sampled_events,0);
  await collect(env,now,ok);
  assert.equal(rec().sampled_events,0);
  assert.equal(rec().requests,9);
});
test('A capped event query splits the interval and checks both halves', async () => {
  const calls=[];
  const ans=await eventsForDay({},Date.parse(last),async (_,q,v)=>{
    calls.push(v);
    return events(calls.length===1?10000:5100);
  });
  assert.equal(ans,10200);
  assert.equal(calls[1].to,calls[2].from);
  assert.equal(calls[0].to,calls[2].to);
});
test('Only closed UTC dates in the retention windows are considered', async t => {
  const {db,env}=fixture(t);
  for(let i=0;i<89;i++) await collect(env,now,ok);
  assert.equal(await collect(env,now,ok),null);
  const r=db.prepare('SELECT max(day) d,count(requests) p,count(sampled_events) s FROM daily').get();
  assert.deepEqual({...r},{d:last,p:89,s:30});
});
test('Missing token or both APIs down cannot create false zero rows', async t => {
  const {db,env}=fixture(t);
  await assert.rejects(collect({ARCHIVE:env.ARCHIVE},now,ok),/Missing metrics/);
  await assert.rejects(collect(env,now,async()=>{throw Error('down')}),/Pages-network-or-data Security-network-or-data/);
  assert.equal(db.prepare('SELECT count(*) n FROM daily').get().n,0);
});

test('Scheduled requests reject redirects without forwarding credentials', async t => {
  const { db, env } = fixture(t);
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: 302, headers: { Location: 'https://redirect.invalid/' }
  }));
  const placeholder = 'cfat_' + '0'.repeat(48);
  await assert.rejects(worker.scheduled({ scheduledTime: now }, { ...env, ANALYTICS_TOKEN: placeholder }),
    /Pages-HTTP-302 Security-HTTP-302/);
  assert.equal(mock.mock.callCount(), 2);
  for (const { arguments: [endpoint, init] } of mock.mock.calls) {
    assert.equal(endpoint, 'https://api.cloudflare.com/client/v4/graphql');
    assert.equal(init.redirect, 'manual');
  }
  assert.equal(db.prepare('SELECT count(*) n FROM daily').get().n, 0);
});
