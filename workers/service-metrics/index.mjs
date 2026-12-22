// Scheduled-only Worker. No fetch handler, public route or dependency on a desktop session.
const DAY = 86400000;
const date = ms => new Date(ms).toISOString().slice(0, 10);
const stamp = ms => new Date(ms).toISOString();
const count = n => Number.isSafeInteger(n) && n >= 0;
const pages = `query Pages($a:string!, $s:string!, $from:Time!, $to:Time!) {
  viewer {accounts(filter:{accountTag:$a}) {
    pagesFunctionsInvocationsAdaptiveGroups(limit:2, filter:{scriptName:$s, datetime_geq:$from, datetime_lt:$to}) {
      dimensions { date } sum { requests errors }
    }
  }}
}`;
const security = `query Events($z:string!, $from:Time!, $to:Time!) {
  viewer {zones(filter:{zoneTag:$z}) {
    firewallEventsAdaptive(limit:10000, filter:{datetime_geq:$from,datetime_lt:$to}) { action }
  }}
}`;

class MetricsError extends Error {}

function failure(result) {
  if (result.status !== 'rejected') return 'ok';
  if (result.reason instanceof MetricsError) return result.reason.message;
  if (result.reason instanceof SyntaxError) return 'parse';
  if (result.reason instanceof TypeError) return 'type';
  if (result.reason?.name === 'TimeoutError') return 'timeout';
  return 'network-or-data';
}

async function graph(env, query, variables) {
  if (!/^cfat_[A-Za-z0-9_-]{30,}$/.test(env.ANALYTICS_TOKEN))
    throw new MetricsError('invalid-key-format');
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'NikaServiceMetrics/1.0', Authorization: 'Bearer ' + env.ANALYTICS_TOKEN },
    body: JSON.stringify({ query, variables })
  });
  if (!response.ok) throw new MetricsError('HTTP-' + response.status);
  const data = await response.json();
  if (data.errors?.length || !data.data?.viewer) {
    const message = String(data.errors?.[0]?.message ?? '');
    const category = /token|authentication|credentials/i.test(message) ? 'credentials'
      : /access|permission|forbidden|authorized/i.test(message) ? 'permission'
      : /limit|cost|too many/i.test(message) ? 'limit'
      : /parse|field|argument|variable|type/i.test(message) ? 'query' : 'response';
    throw new MetricsError(category);
  }
  return data.data.viewer;
}

async function pagesForDay(env, start, query) {
  const data = await query(env, pages, {
    a: env.ACCOUNT_TAG, s: env.SCRIPT_NAME, from: stamp(start), to: stamp(start + DAY)
  });
  const rows = data.accounts?.[0]?.pagesFunctionsInvocationsAdaptiveGroups;
  const { requests, errors } = rows?.[0]?.sum ?? {};
  if (rows?.length !== 1 || rows[0].dimensions?.date !== date(start) ||
      !count(requests) || !count(errors) || errors > requests) throw new MetricsError('no-summary');
  return [requests, errors];
}

// Preserve the desktop archive's sampled row count. Never store event fields.
export async function eventsForDay(env, start, query) {
  let remaining = 30;
  async function part(from, to) {
    if (--remaining < 0) throw Error('Event sample too large');
    const data = await query(env, security, { z: env.ZONE_TAG, from: stamp(from), to: stamp(to) });
    const rows = data.zones?.[0]?.firewallEventsAdaptive;
    if (!Array.isArray(rows)) throw new MetricsError('no-sample');
    if (rows.length < 10000) return rows.length;
    const middle = Math.floor((from + to) / 2000) * 1000;
    if (middle <= from || middle >= to) throw Error('Event sample truncated');
    return await part(from, middle) + await part(middle, to);
  }
  return part(start, start + DAY);
}

export function eligible(time) {
  const hour = new Date(time).getUTCHours();
  if (hour !== 8) return hour >= 9;
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit' }).format(time) === '10';
}

export async function collect(env, time, query = graph) {
  const today = Date.parse(date(time));
  const rows = await env.ARCHIVE.prepare(
    'SELECT day,requests,sampled_events FROM daily WHERE day >= ? AND day < ?'
  ).bind(date(today - 89 * DAY), date(today)).all();
  const byDay = new Map(rows.results.map(r => [r.day, r]));
  // First collect yesterday at 10:15 local time, then repair older gaps. One day per invocation.
  const due = eligible(time) ? [1] : [];
  for (let i = 30; i >= 2; i--) due.push(i);
  for (let i = 89; i > 30; i--) due.push(i);
  for (const age of due) {
    const start = today - age * DAY;
    const key = date(start);
    const row = byDay.get(key);
    const needPages = row?.requests == null;
    const needEvents = age <= 30 && row?.sampled_events == null;
    if (!needPages && !needEvents) continue;
    if (!env.ANALYTICS_TOKEN || !env.ACCOUNT_TAG || !env.ZONE_TAG || !env.SCRIPT_NAME)
      throw Error('Missing metrics binding');
    const [p, e] = await Promise.allSettled([
      needPages ? pagesForDay(env, start, query) : null,
      needEvents ? eventsForDay(env, start, query) : null
    ]);
    const [requests, errors] = p.value ?? [null, null];
    const sample = e.value ?? null;
    if (requests !== null || sample !== null) {
      await env.ARCHIVE.prepare(`INSERT INTO daily(day,requests,errors,sampled_events)
        VALUES(?,?,?,?) ON CONFLICT(day) DO UPDATE SET
          requests=coalesce(daily.requests,excluded.requests),
          errors=coalesce(daily.errors,excluded.errors),
          sampled_events=coalesce(daily.sampled_events,excluded.sampled_events)
        WHERE (daily.requests IS NULL AND excluded.requests IS NOT NULL)
           OR (daily.sampled_events IS NULL AND excluded.sampled_events IS NOT NULL)`)
        .bind(key, requests, errors, sample).run();
    }
    if (p.status === 'rejected' || e.status === 'rejected')
      throw Error('Incomplete metrics for ' + key + ' Pages-' + failure(p) + ' Security-' + failure(e));
    return key;
  }
  return null;
}

export default {
  async scheduled(controller, env) {
    await collect(env, controller.scheduledTime);
  }
};
