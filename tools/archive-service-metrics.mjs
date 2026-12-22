import { randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, readdir, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCOUNT_ID, DOMAIN, resolveZoneId, cloudflareApi, loadWranglerOAuth, refreshWranglerOAuth } from './lib/cloudflare-auth.mjs';

const dayMs = 86400000;
const day = t => new Date(t).toISOString().slice(0, 10);
const stamp = t => new Date(t).toISOString();
const pageSize = 10000;
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const fileName = (kind, date) => kind + '-' + date + '.json';
const pagesQuery = `query Functions($account: string!, $start: Time!, $end: Time!, $script:string!) {
  viewer {accounts(filter:{accountTag:$account}) {
    pagesFunctionsInvocationsAdaptiveGroups(limit:7,filter:{datetime_geq:$start, datetime_lt:$end, scriptName:$script}) {
      dimensions {date} sum {requests errors}
    }
  }}
}`;
// Count the returned rows. Discard actions immediately. No raw fields or URLs.
const eventsQuery = `query Events($zone:string!, $start:Time!, $end:Time!) {
  viewer {zones(filter:{zoneTag:$zone}){
    firewallEventsAdaptive(limit:10000,filter:{datetime_geq:$start,datetime_lt:$end}) {action}
  }}
}`;

export async function countEvents(start, end, query, budget = { available: 30 }) {
  if (--budget.available < 0) throw new Error('Too many pages, partial totals discarded');
  const rows = await query(stamp(start), stamp(end));
  if (!Array.isArray(rows)) throw new Error('Security Events unavailable');
  if (rows.length < pageSize) return rows.length;
  const middle = Math.floor((start + end) / 2000) * 1000;
  if (middle <= start || middle >= end) throw new Error('One second saturated, partial totals discarded');
  return (await countEvents(start, middle, query, budget)) + (await countEvents(middle, end, query, budget));
}

export function pageCounts(row, start, end) {
  const d = row?.dimensions?.date;
  const { requests, errors } = row?.sum || {};
  if (
    typeof d !== 'string' ||
    !Number.isFinite(Date.parse(d)) ||
    day(Date.parse(d)) !== d ||
    d < day(start) ||
    d >= day(end) ||
    !isCount(requests) ||
    !isCount(errors) ||
    errors > requests
  )
    throw new Error('Unusable Pages summary');
  return { dayUTC: d, requests, errors };
}

function dailyRecord(kind, date, data) {
  if (
    typeof date !== 'string' ||
    !Number.isFinite(Date.parse(date)) ||
    day(Date.parse(date)) !== date ||
    data?.dayUTC !== date
  )
    throw new Error('Invalid archive date');
  const { requests, errors, sampledEvents } = data;
  const fields = Object.keys(data).length;
  if (kind === 'pages' && fields === 3 && isCount(requests) && isCount(errors) && errors <= requests)
    return { dayUTC: date, requests, errors };
  if (kind === 'security' && fields === 2 && isCount(sampledEvents)) return { dayUTC: date, sampledEvents };
  throw new Error('Invalid archive record');
}

async function readRecord(dir, kind, date) {
  const name = fileName(kind, date);
  const text = await readFile(join(dir, name), 'utf8');
  try {
    return dailyRecord(kind, date, JSON.parse(text));
  } catch {
    throw new Error('Invalid archive entry: ' + name);
  }
}

export async function save(dir, name, record) {
  const date = record?.dayUTC;
  const content = JSON.stringify(dailyRecord(name, date, record));
  const file = join(dir, fileName(name, date));
  const temp = join(dir, '.' + randomUUID() + '.tmp');
  const handle = await open(temp, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(content + '\n');
      await handle.sync();
    } finally {
      await handle.close();
    }
    // Publish only a complete file. link() never replaces another collector's entry.
    try {
      await link(temp, file);
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (JSON.stringify(await readRecord(dir, name, date)) !== content)
        throw new Error('Existing entry differs, refusing overwrite');
      return false;
    }
  } finally {
    await unlink(temp);
  }
}

async function connectCloudflare() {
  // Use the site's existing Pages session. The security audit has its own narrower credentials.
  const token = await refreshWranglerOAuth(loadWranglerOAuth());
  if (!token) throw new Error('Pages session unavailable');
  const headers = { Authorization: 'Bearer ' + token };
  const zone = await resolveZoneId(headers);
  const project = await cloudflareApi(headers, '/accounts/' + ACCOUNT_ID + '/pages/projects/hundesalon-nika', {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!project?.domains?.includes(DOMAIN)) throw new Error('Unexpected project');
  const script = project.production_script_name;
  if (!/^pages-worker--\d+-production$/.test(script)) throw new Error('No matching production script');
  const graph = async (query, variables) => {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const body = await response.json();
    if (!response.ok || body.errors?.length || !body.data?.viewer)
      throw new Error('No analytics access or server reported an error');
    return body.data.viewer;
  };
  return { graph, zone, script };
}

export async function archiveServiceMetrics({ dir, now = Date.now(), connect = connectCloudflare }) {
  const today = Date.parse(day(now));
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const files = new Set(await readdir(dir));
  async function missingDays(kind, limit) {
    const pending = [];
    for (let i = 1; i <= limit; i++) {
      const t = today - i * dayMs;
      const date = day(t);
      if (files.has(fileName(kind, date))) await readRecord(dir, kind, date);
      else pending.push(t);
    }
    return pending;
  }
  // Only fully closed UTC days inside the 90-day and 31-day retention windows.
  const [pages, security] = await Promise.all([missingDays('pages', 89), missingDays('security', 30)]);
  const report = { newDays: { pages: 0, security: 0 }, through: day(today - dayMs), missingPages: [] };
  if (!pages.length && !security.length) return report;
  const { graph, zone, script } = await connect();
  // Group only consecutive missing dates, newest first. Never infer zero from an absent row.
  while (pages.length) {
    const dates = [pages.shift()];
    while (dates.length < 7 && pages[0] === dates.at(-1) - dayMs) dates.push(pages.shift());
    const start = dates.at(-1);
    const end = dates[0] + dayMs;
    const result = await graph(pagesQuery, { account: ACCOUNT_ID, start: stamp(start), end: stamp(end), script });
    const rows = result.accounts?.[0]?.pagesFunctionsInvocationsAdaptiveGroups;
    if (!Array.isArray(rows)) throw new Error('Missing Pages response');
    const records = new Map();
    for (const row of rows) {
      const record = pageCounts(row, start, end);
      const previous = records.get(record.dayUTC);
      if (previous && (previous.requests !== record.requests || previous.errors !== record.errors))
        throw new Error('Conflicting Pages summaries for ' + record.dayUTC);
      records.set(record.dayUTC, record);
    }
    for (const t of dates) {
      const record = records.get(day(t));
      if (!record) report.missingPages.push(day(t));
      else if (await save(dir, 'pages', record)) report.newDays.pages++;
    }
  }
  for (const t of security) {
    const sampledEvents = await countEvents(t, t + dayMs, async (start, end) => {
      const result = await graph(eventsQuery, { zone, start, end });
      return result.zones?.[0]?.firewallEventsAdaptive;
    });
    if (await save(dir, 'security', { dayUTC: day(t), sampledEvents })) report.newDays.security++;
  }
  return report;
}

export async function verifyAnalyticsAccess(connect = connectCloudflare) {
  const { graph, zone, script } = await connect();
  const end = Date.parse(day(Date.now()));
  const start = end - dayMs;
  const window = { start: stamp(start), end: stamp(end) };
  const [pages, security] = await Promise.all([
    graph(pagesQuery, { ...window, account: ACCOUNT_ID, script }),
    graph(eventsQuery, { ...window, zone }),
  ]);
  const rows = pages.accounts?.[0]?.pagesFunctionsInvocationsAdaptiveGroups;
  if (!Array.isArray(rows) || !Array.isArray(security.zones?.[0]?.firewallEventsAdaptive)) {
    throw new Error('No analytics access');
  }
  for (const row of rows) pageCounts(row, start, end);
  return { dayUTC: day(start), pages: true, security: true };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const task = process.argv.includes('--verify-access') ? verifyAnalyticsAccess() :
    archiveServiceMetrics({ dir: resolve('output', 'service-history') });
  task
    .then(report => console.log(JSON.stringify(report)))
    .catch(err => {
      const safe =
        /^(No matching production script|Unusable Pages summary|Unexpected project|No analytics access|Missing Pages|Security Events unavailable|Too many pages|One second saturated|Existing entry differs|Invalid archive|Conflicting Pages)/;
      console.error(
        safe.test(err.message) ? err.message : 'Could not archive metrics. Check project access and retry.'
      );
      process.exitCode = 1;
    });
}
