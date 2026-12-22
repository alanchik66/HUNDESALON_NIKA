import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mirror } from './pull-service-metrics.mjs';

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'nika-metrics-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

const row = { day: '2026-12-19', requests: 128, errors: 0, sampled_events: 8 };
test('Cloud mirror preserves older entries and never duplicates files', async t => {
  const dir = await tempDir(t);
  const a = await mirror(dir, [{...row, sampled_events: null}]);
  assert.equal(a.security, 0);
  assert.equal(a.pages, 1);
  const b = await mirror(dir, [row]);
  assert.equal(b.pages, 0);
  assert.equal(b.security, 1);
  assert.equal((await mirror(dir, [row])).security, 0);
  assert.equal((await readdir(dir)).length, 2);
  await assert.rejects(mirror(dir, [{...row, requests: 129}]), /differs/);
  const pages = JSON.parse(await readFile(join(dir,'pages-2026-12-19.json'),'utf8'));
  assert.deepEqual(pages, {dayUTC:row.day, requests:128, errors:0});
});
test('Different security samples are preserved separately and imports are idempotent', async t => {
  const dir = await tempDir(t);
  await mirror(dir, [row]);
  const incoming = {...row, sampled_events: 7};
  const report = await mirror(dir, [incoming]);
  assert.deepEqual(report.separateSamples, [row.day]);
  const name = 'security-2026-12-19.json';
  assert.equal(JSON.parse(await readFile(join(dir,name),'utf8')).sampledEvents,8);
  assert.equal(JSON.parse(await readFile(join(dir,'d1-samples',name),'utf8')).sampledEvents,7);
  assert.equal((await mirror(dir, [incoming])).security,0);
  await assert.rejects(mirror(dir, [{...row,sampled_events:6}]), /differs/);
});
test('Reject empty, malformed and impossible source entries', async t => {
  const dir = await tempDir(t);
  for (const bad of [{day:'../file'},{day:'2026-02-31'},{requests:null},{errors:129},
    {requests:null, errors:null, sampled_events:null}]) await assert.rejects(mirror(dir,[{...row,...bad}]));
  assert.deepEqual(await readdir(dir), []);
});
