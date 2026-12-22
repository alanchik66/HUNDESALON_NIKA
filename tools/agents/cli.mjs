import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { project, context, log, workspace, owner, heartbeatLimit } from './project.mjs';
import { allowSnapshot } from './policy.mjs';
import { restore, snapshot } from './snapshots.mjs';
import { setup } from './setup.mjs';

const [command, ...args] = process.argv.slice(2);
const p = project();
const print = data => console.log(JSON.stringify(data, null, 2));
switch (command) {
  case 'context':
    console.log(context(p));
    if (owner(p)) console.log('В этой рабочей копии есть активный сеанс.');
    break;
  case 'record':
  case 'log':
    log(p, args.join(' '), 'codex', command === 'record', process.env.CODEX_THREAD_ID);
    break;
  case 'codex':
  case 'work': {
    const copy = workspace(p);
    print(copy);
    setup(copy.root);
    if (command === 'codex') {
      const session = spawnSync('codex', [], {
        cwd: copy.root, stdio: 'inherit', shell: process.platform === 'win32',
      });
      if (session.error) throw session.error;
      process.exitCode = session.status ?? 1;
    }
    break;
  }
  case 'snapshot':
    print(snapshot(p.root, allowSnapshot));
    break;
  case 'status': {
    const file = p.lease + '.status';
    const end = p.lease + '.end';
    const lease = owner(p);
    print({
      active: !!lease,
      journalPending: !!lease?.edited || existsSync(p.lease + '.pending'),
      timerAlive: !!lease?.beat && Date.now() - lease.beat <= heartbeatLimit,
      lastHeartbeat: lease?.beat ? new Date(lease.beat) : null,
      lastTimerCheck: existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null,
      watchingCodex: !!lease?.host,
      lastSessionEnd: existsSync(end) ? JSON.parse(readFileSync(end, 'utf8')) : null,
    });
    break;
  }
  case 'restore':
    if (args.length !== 3) throw Error('Укажите ссылку, путь в снимке и имя нового файла.');
    print(restore(p.root, ...args));
    break;
  default:
    throw Error('Доступные команды — context, log, record, work, codex, snapshot, status, restore.');
}
