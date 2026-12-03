import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticTestServer } from './static-test-server.mjs';

export const browserTestWorkspace = fileURLToPath(new URL('../../', import.meta.url));

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

// Only the repository's dist can be selected as a release artifact. Explicit
// source fixtures may still select a confined workspace root for local diagnosis.
export async function resolveBrowserTestSite({ env = process.env, workspace = browserTestWorkspace, sourceRoot } = {}) {
  workspace = await realpath(workspace);
  const artifactRoot = path.join(workspace, 'dist');
  const override = env.BROWSER_TEST_ROOT;
  if (override !== undefined && (!override || path.resolve(workspace, override) !== artifactRoot)) {
    throw new Error('BROWSER_TEST_ROOT must name this workspace/dist production artifact.');
  }
  if (override !== undefined && sourceRoot !== undefined && path.resolve(workspace, sourceRoot) !== artifactRoot) {
    throw new Error('A source fixture root cannot override the selected production artifact.');
  }
  const requested = path.resolve(workspace, override ?? sourceRoot ?? '.');
  const root = await realpath(requested);
  if (!inside(workspace, root) || !(await stat(root)).isDirectory()) {
    throw new Error('The browser test root must resolve to a directory inside the workspace.');
  }
  const artifact = override !== undefined || requested === artifactRoot;
  if (artifact && root !== artifactRoot) throw new Error('The production artifact root must not be a symlink.');
  return { root, artifact, scope: artifact ? 'production-artifact' : 'source-fixture' };
}

export async function startBrowserTestServer({ sourceRoot, sourceWeatherModuleDirectory, ...options } = {}) {
  if ('weatherModuleDirectory' in options || 'preserveHtml' in options) {
    throw new Error('Browser tests cannot replace production modules or rewrite production HTML.');
  }
  const site = await resolveBrowserTestSite({ sourceRoot });
  const server = await startStaticTestServer(site.root, {
    ...options,
    preserveHtml: site.artifact,
    ...(!site.artifact && sourceWeatherModuleDirectory ? { weatherModuleDirectory: sourceWeatherModuleDirectory } : {}),
  });
  return { ...server, ...site };
}
