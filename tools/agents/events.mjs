import { claim, context } from './project.mjs';
import { allowSnapshot, guard } from './policy.mjs';
import { schedule } from './schedule.mjs';
import { snapshot } from './snapshots.mjs';

const conflict = 'В этой копии уже работает другой чат. Для новой задачи запусти npm run agents:work и открой выданный путь в Codex.';
const deny = permissionDecisionReason => ({
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason },
});

function readOnly(name, input) {
  if (/^(?:Read|Glob|Grep|view_image|list_mcp_resources|read_mcp_resource)$/i.test(name)) return true;
  if (!/^(?:Bash|shell|exec_command|shell_command|powershell)$/i.test(name)) return false;
  const command = String(input.command ?? input.cmd ?? '').trim();
  return /^(?:pwd|git status(?: --short)?|git branch --show-current|npm run agents:work|node tools\/agents\/cli\.mjs (?:context|work))$/.test(command);
}

export function handle(p, event, start = schedule) {
  const { hook_event_name: type, session_id: session, tool_name: name, tool_input: input = {} } = event;
  if (type === 'SessionEnd') {
    const previous = claim(p, session, 'end');
    if (previous) snapshot(p.root, allowSnapshot);
    return {};
  }
  if (type === 'PreToolUse') {
    const reason = guard(p.root, name, input);
    if (reason) return deny(reason);
  }
  if (!['SessionStart', 'PreToolUse', 'Stop'].includes(type)) return {};
  const edit = type === 'PreToolUse' && /^(?:apply_patch|Write|Edit|MultiEdit)$/i.test(name);
  const action = type === 'Stop' ? 'stop' : edit ? 'edit' : 'touch';
  const lease = claim(p, session, action);
  if (lease?.fresh) start(p, lease);
  if (type === 'SessionStart') {
    const notice = lease ? '' : conflict + '\n';
    return { hookSpecificOutput: { hookEventName: type, additionalContext: notice + context(p) } };
  }
  if (!lease && type === 'PreToolUse' && !readOnly(name, input)) return deny(conflict);
  if (type === 'Stop' && lease?.wasEdited && !event.stop_hook_active) {
    return { systemMessage: 'Проверь итог и внеси краткую запись в журнал Nika, если она ещё не сделана.' };
  }
  return {};
}
