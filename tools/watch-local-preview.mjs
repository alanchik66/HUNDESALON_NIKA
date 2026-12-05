import { existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createPreviewBuildSync } from './lib/preview-build-sync.mjs';
import { startStaticTestServer } from './lib/static-test-server.mjs';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'output/local-preview');
if (existsSync(path.join(output, 'persistent-config.json'))) {
  throw new Error('Use a separate worktree from the installed Windows preview supervisor.');
}

const journal = event => console.log(JSON.stringify(event));
const sync = await createPreviewBuildSync({ root, output, journal, localOnly: true });
let server;
let servedVersion;
let stopped = false;
const stop = () => { stopped = true; sync.stop(); };
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
try {
  while (!stopped) {
    await sync.check();
    const { phase, builtVersion } = sync.state();
    if (!stopped && phase === 'local-ready' && builtVersion !== servedVersion) {
      server ??= await startStaticTestServer(path.join(output, 'site'), { port: 8797, preserveHtml: true });
      const response = await fetch(server.baseUrl + '/config/deploy-asset-version.txt', {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (!response.ok || (await response.text()).trim() !== builtVersion) {
        throw new Error('The loopback server did not serve the activated preview version.');
      }
      servedVersion = builtVersion;
      console.log(`Local preview: ${server.baseUrl}/ru/ (${servedVersion})`);
    }
    if (!stopped) await delay(1000);
  }
} finally {
  await server?.close();
}
