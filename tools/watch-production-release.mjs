/** Complete the release only after canonical-domain verification of the exact CI artifact. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchProductionRelease } from './lib/production-release-watch.mjs';
import { postReleaseChecks } from './release-reference-methods.mjs';
import { createConnectorGithubTransport, createJsonlGithubRequest } from './lib/production-release-connector.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [commit, ...extra] = process.argv.slice(2);
const connector = extra.length === 1 && extra[0] === '--github-connector';
if (extra.length && !connector) throw new Error('Pass the full reviewed commit SHA and optional --github-connector; canonical verification has no host override.');
const request = connector ? createJsonlGithubRequest() : null;
try {
  const result = await watchProductionRelease({ commit, root,
    ...(connector ? { github: createConnectorGithubTransport({ request }), log: value => console.error(value) } : {}) });
  const readiness = await postReleaseChecks(commit);
  console.log(JSON.stringify(connector ? { type: 'release_verification', ...result, readiness } : { ...result, readiness }));
} finally {
  request?.close();
}
