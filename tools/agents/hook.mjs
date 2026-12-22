import { readFileSync } from 'node:fs';
import { handle } from './events.mjs';
import { project } from './project.mjs';

let event;
try {
  event = JSON.parse(readFileSync(0, 'utf8'));
  const host = process.platform === 'win32' && /^[1-9]\d{0,9}:\d{17,19}$/.test(process.argv[2])
    ? process.argv[2] : undefined;
  const result = handle(project(process.cwd()), event, { host });
  console.log(JSON.stringify(result));
} catch {
  // Hook input, exceptions and paths may contain private data.
  const reason = 'Проверка Nika не завершена. Проверьте проект командой npm run test:agents.';
  if (event?.hook_event_name === 'PreToolUse') {
    console.log(JSON.stringify({ hookSpecificOutput: {
      hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason,
    } }));
  } else {
    console.log(JSON.stringify({ systemMessage: reason }));
  }
}
