// Optional local mirror. The scheduled Worker is the sole collector.
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { save } from './archive-service-metrics.mjs';
import { ACCOUNT_ID, cloudflareApi, loadWranglerOAuth, refreshWranglerOAuth } from './lib/cloudflare-auth.mjs';

export async function mirror(dir, rows) {
  const report = { days: 0, pages: 0, security: 0, through: null, separateSamples: [] };
  for (const row of rows) {
    const { day, requests, errors, sampled_events: sampledEvents } = row;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(day).toISOString().slice(0,10) !== day ||
        (report.through && day <= report.through) || (requests === null) !== (errors === null) ||
        (requests === null && sampledEvents === null)) throw Error('Invalid archive row');
    if (requests !== null && await save(dir,'pages',{dayUTC:day,requests,errors})) report.pages++;
    if (sampledEvents !== null) {
      const sample = { dayUTC: day, sampledEvents };
      try {
        if (await save(dir, 'security', sample)) report.security++;
      } catch (error) {
        if (error.message !== 'Existing entry differs, refusing overwrite') throw error;
        // Historical samples can differ. Keep both; never combine or replace counts.
        const separate = resolve(dir, 'd1-samples');
        await mkdir(separate, { recursive: true });
        if (await save(separate, 'security', sample)) report.security++;
        report.separateSamples.push(day);
      }
    }
    report.days++;
    report.through = day;
  }
  return report;
}

async function pull() {
  const dir = resolve('output','service-history');
  await mkdir(dir,{recursive:true});
  const auth = await refreshWranglerOAuth(loadWranglerOAuth());
  if (!auth) throw Error('Missing authorization');
  const root = '/accounts/'+ACCOUNT_ID+'/d1/database';
  const options = {redirect:'error', signal:AbortSignal.timeout(60000)};
  const [db] = await cloudflareApi(auth,root+'?name=nika-service-metrics-v1',options);
  if (db?.name !== 'nika-service-metrics-v1') throw Error('Unexpected database');
  const rows = [];
  for (;;) {
    const [page] = await cloudflareApi(auth,root+'/'+db.uuid+'/query',{
      ...options,method:'POST',
      body:JSON.stringify({sql:'SELECT day,requests,errors,sampled_events FROM daily WHERE day > ? ORDER BY day LIMIT 500',params:[rows.at(-1)?.day??'']})
    });
    if (!page?.success || !Array.isArray(page.results)) throw Error('D1 response missing');
    rows.push(...page.results);
    if (page.results.length < 500) break;
  }
  const report=await mirror(dir, rows);
  const yesterday = new Date(Date.now()-86400000).toISOString().slice(0,10);
  const expected = rows.find(row=>row.day===yesterday);
  const complete = expected?.requests != null && expected?.errors != null && expected?.sampled_events != null;
  console.log(JSON.stringify({...report, expected:yesterday, complete}));
  if (!complete) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  pull().catch(error=>{
    const reason = /^(Unexpected database|D1 response missing|Invalid archive row|Missing authorization|Existing entry differs, refusing overwrite)$/.test(error.message)
      ? error.message : 'Check D1 access and archive consistency';
    console.error('Cannot verify cloud archive. ' + reason + '. Existing data kept.');
    process.exitCode=1;
  });
}
