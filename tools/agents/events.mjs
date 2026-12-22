import { claim, context } from './project.mjs';
import { guard } from './policy.mjs';
import { schedule, finishSession } from './schedule.mjs';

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

// Only fixed labels reach the journal. Never persist tool arguments or chat text.
function activity(name, input) {
  const command = String(input.command ?? input.cmd ?? (typeof input === 'string' ? input : ''));
  if (/^(?:apply_patch|Write|Edit|MultiEdit)$/i.test(name)) {
    const files = /^apply_patch$/i.test(name)
      ? Array.from(command.matchAll(/^\*\*\* (?:Add File|Delete File|Update File|Move to): (.+)$/gm), m => m[1])
      : [String(input.file_path ?? input.path ?? input.filename ?? '')];
    return ['edit', files.map(file => {
      const path = file.replaceAll('\\', '/').toLowerCase();
      if (/(?:^|\/)tools\/agents\//.test(path)) return 'nika';
      if (/(?:^|\/)(?:docs|memory-bank|knowledge)\//.test(path)) return 'docs';
      if (/weather|погод/.test(path)) return 'weather';
      if (/bookings?|pricing/.test(path)) return 'booking';
      if (/(?:^|\/)(?:workers|functions)\//.test(path)) return 'backend';
      if (/\.(?:css|html)$|(?:^|\/)assets\//.test(path)) return 'site';
      if (/(?:^|\/)tools\//.test(path)) return 'tools';
      return 'project';
    })];
  }
  if (/^(?:bash|powershell|shell|exec_command|shell_command)$/i.test(name)) {
    const checks = [];
    if (/\b(?:node\s+--test|npm\s+(?:run\s+)?test)\b/i.test(command)) checks.push('test');
    if (/\b(?:eslint|npm\s+run\s+(?:lint|validate|qa|check)|git\s+diff\s+--check)\b/i.test(command)) checks.push('check');
    if (/\bnpm\s+run\s+build\b/i.test(command)) checks.push('build');
    if (checks.length) return ['check', checks];
  }
  return ['touch'];
}

export function handle(p, event, { start = schedule, finish = finishSession, host } = {}) {
  const { hook_event_name: type, session_id: session, tool_name: name, tool_input: input = {} } = event;
  if (type === 'SessionEnd') {
    const previous = claim(p, session, 'end', Date.now(), host);
    if (previous) finish(p);
    return {};
  }
  if (type === 'PreToolUse') {
    const reason = guard(p.root, name, input);
    if (reason) return deny(reason);
  }
  if (!['SessionStart', 'PreToolUse', 'Stop'].includes(type)) return {};
  const [action, areas] = type === 'PreToolUse' ? activity(name, input) : [type === 'Stop' ? 'stop' : 'start'];
  const lease = claim(p, session, action, Date.now(), host, areas);
  if (lease?.fresh) start(p, lease);
  if (type === 'SessionStart') {
    const notice = lease ? '' : conflict + '\n';
    return { hookSpecificOutput: { hookEventName: type, additionalContext: notice + context(p) } };
  }
  if (!lease && type === 'PreToolUse' && !readOnly(name, input)) return deny(conflict);
  return {};
}
