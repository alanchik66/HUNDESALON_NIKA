import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { archiveServiceMetrics, countEvents, pageCounts, save } from './archive-service-metrics.mjs';

const dayMs = 86400000;
const today = Date.parse('2026-03-31T00:00:00Z');
const now = today + 13 * 3600000;
const stamp = offset => new Date(today - offset * dayMs).toISOString();
const date = offset => stamp(offset).slice(0, 10);
const row = (date, requests = 4) => ({ dimensions: { date }, sum: { requests, errors: 1 } });

async function temporaryArchive(t) {
  const dir = await mkdtemp(join(import.meta.dirname, '.service-metrics-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('archives only closed UTC days and retries only missing dates', async t => {
  const dir = await temporaryArchive(t);
  const pages = [];
  const security = [];
  let first = true;
  const graph = async (query, { start, end }) => {
    if (query.includes('pagesFunctionsInvocationsAdaptiveGroups')) {
      pages.push([start, end]);
      const rows = [];
      for (let time = Date.parse(start); time < Date.parse(end); time += dayMs) {
        const d = new Date(time).toISOString().slice(0, 10);
        if (first && d === date(3)) continue;
        rows.push(row(d));
        if (first && d === date(1)) rows.push(row(d));
      }
      return { accounts: [{ pagesFunctionsInvocationsAdaptiveGroups: rows }] };
    }
    assert.match(query, /firewallEventsAdaptive/);
    security.push([start, end]);
    return { zones: [{ firewallEventsAdaptive: [{ action: 'allow' }, { action: 'block' }] }] };
  };
  const connect = async () => ({ graph, zone: 'zone', script: 'script' });
  const run = () => archiveServiceMetrics({ dir, now, connect });
  assert.deepEqual(await run(), { newDays: { pages: 88, security: 30 }, through: date(1), missingPages: [date(3)] });
  assert.equal(pages.length, 13);
  assert.deepEqual(pages[0], [stamp(7), stamp(0)]);
  assert.deepEqual(pages.at(-1), [stamp(89), stamp(84)]);
  assert.equal(security.length, 30);
  assert.deepEqual(security[0], [stamp(1), stamp(0)]);
  assert.deepEqual(security.at(-1), [stamp(30), stamp(29)]);
  const entry = JSON.parse(await readFile(join(dir, 'security-' + date(1) + '.json'), 'utf8'));
  assert.deepEqual(entry, { dayUTC: date(1), sampledEvents: 2 });
  assert.equal((await readdir(dir)).length, 118);
  first = false;
  pages.length = security.length = 0;
  assert.deepEqual((await run()).newDays, { pages: 1, security: 0 });
  assert.deepEqual(pages, [[stamp(3), stamp(2)]]);
  assert.deepEqual(security, []);
  assert.equal((await readdir(dir)).length, 119);
  const complete = await archiveServiceMetrics({
    dir,
    now,
    connect: async () => assert.fail('Unnecessary connection'),
  });
  assert.deepEqual(complete.newDays, { pages: 0, security: 0 });
});

test('conflicting duplicate Pages rows invalidate the batch before publication', async t => {
  const dir = await temporaryArchive(t);
  const graph = async () => ({
    accounts: [{ pagesFunctionsInvocationsAdaptiveGroups: [row(date(2)), row(date(1)), row(date(1), 7)] }],
  });
  await assert.rejects(archiveServiceMetrics({ dir, now, connect: async () => ({ graph }) }), /Conflicting Pages/);
  assert.deepEqual(await readdir(dir), []);
});

test('existing entries must match the file date and contain daily counts only', async t => {
  const dir = await temporaryArchive(t);
  const file = join(dir, 'pages-' + date(1) + '.json');
  const connect = async () => assert.fail('Invalid archive should fail before connecting');
  for (const text of [
    '',
    JSON.stringify({ dayUTC: date(2), requests: 3, errors: 1 }),
    JSON.stringify({ dayUTC: date(1), requests: 1, errors: 2 }),
    JSON.stringify({ dayUTC: date(1), requests: 4, errors: 0, action: 'block' }),
  ]) {
    await writeFile(file, text);
    await assert.rejects(archiveServiceMetrics({ dir, now, connect }), /Invalid archive entry/);
    assert.equal(await readFile(file, 'utf8'), text);
  }
  await assert.rejects(save(dir, 'security', { dayUTC: date(1), sampledEvents: -1 }), /Invalid archive/);
  await assert.rejects(
    save(dir, 'security', { dayUTC: date(1), sampledEvents: 1, action: 'allow' }),
    /Invalid archive/
  );
  assert.throws(
    () => pageCounts(row('2026-02-29'), Date.parse('2026-02-26'), Date.parse('2026-03-04')),
    /Unusable Pages/
  );
});

test('concurrent collectors publish one complete entry and never overwrite it', async t => {
  const dir = await temporaryArchive(t);
  const record = { dayUTC: date(1), sampledEvents: 2 };
  const results = await Promise.all([save(dir, 'security', record), save(dir, 'security', record)]);
  assert.deepEqual(results.sort(), [false, true]);
  await assert.rejects(save(dir, 'security', { ...record, sampledEvents: 3 }), /Existing entry differs/);
  const name = 'security-' + date(1) + '.json';
  assert.deepEqual(await readdir(dir), [name]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, name), 'utf8')), record);
});

test('event splits have disjoint boundaries and discard saturated or partial results', async () => {
  const calls = [];
  const full = Array(10000).fill({ action: 'allow' });
  const query = async (start, end) => {
    calls.push([start, end]);
    return calls.length === 1 ? full : Array(calls.length).fill({ action: 'block' });
  };
  assert.equal(await countEvents(today - dayMs, today, query), 5);
  const noon = new Date(today - dayMs / 2).toISOString();
  assert.deepEqual(calls, [
    [stamp(1), stamp(0)],
    [stamp(1), noon],
    [noon, stamp(0)],
  ]);
  await assert.rejects(
    countEvents(today - 1000, today, async () => full),
    /One second saturated/
  );
  await assert.rejects(
    countEvents(today - dayMs, today, async () => full, { available: 1 }),
    /Too many pages/
  );
  await assert.rejects(
    countEvents(today - dayMs, today, async () => null),
    /Security Events unavailable/
  );
});
