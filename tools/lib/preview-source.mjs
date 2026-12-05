import { execFile } from 'node:child_process';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const runGit = promisify(execFile);

export async function readPreviewConfig(root) {
  try {
    return JSON.parse(await readFile(path.join(root, 'output/local-preview/persistent-config.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

export async function resolvePreviewSource(root, selected = '.') {
  const project = await realpath(root);
  const source = await realpath(path.resolve(project, selected));
  const relative = path.relative(project, source);
  if (!relative) return project;
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Preview source must stay inside the project directory.');
  }
  const { stdout } = await runGit('git', ['worktree', 'list', '--porcelain', '-z'], { cwd: project, windowsHide: true });
  const worktrees = stdout.split('\0').filter(record => record.startsWith('worktree '));
  if (!worktrees.some(record => path.relative(source, record.slice('worktree '.length)) === '')) {
    throw new Error('Preview source must be a worktree of this repository.');
  }
  return source;
}
