// node server/skill-hooks.test.mjs - runs the hook commands in SKILL.md with a temporary home folder. Needs bash.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const md = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8');
const [model, work, stop] = [...md.matchAll(/^\s+(node -e ".*")\r?$/gm)].map((m) => m[1]);
const H = mkdtempSync(join(tmpdir(), 'shook-')), P = join(H, 'proj'), I = join(H, '.claude', 'board-inbox', 'demo');
mkdirSync(P); mkdirSync(join(I, 'new'), { recursive: true });
writeFileSync(join(H, '.claude', 'board-projects.json'), JSON.stringify({ projects: { demo: { folder: P } } }));
const env = { ...process.env, HOME: H, USERPROFILE: H };
const hook = (cmd, o) => { const r = spawnSync('bash', ['-c', cmd], { env, encoding: 'utf8', input: JSON.stringify({ cwd: P, session_id: 'main', ...o }) }); assert.ok(!r.error, String(r.error)); return r; };
const call = (tool_name, tool_input, o) => hook(work, { tool_name, tool_input, ...o }).status;
const sh = (command, o) => call('Bash', { command }, o);
const S = '"C:/a b/skill/scripts/', IN = '"C:/u/.claude/board-inbox/demo"';
try {
  assert.equal(sh('git status'), 0, 'not the main session yet');
  assert.equal(sh(`bash ${S}wait-inbox.sh" ${IN}`), 0);
  assert.equal(readFileSync(join(I, '.main'), 'utf8'), 'main', 'the wait marks the main session');
  for (const c of [`bash ${S}wait-inbox.sh" ${IN} a.md b.md`, `bash ${S}ack-inbox.sh" ${IN} a.md 2>&1`, `node ${S}register.mjs" "C:/p" 2>/dev/null`, 'cmd.exe //c start "" "claude://code/new"',
    'tail -n 1 C:/u/.claude/board-worklog/demo/c-1.yaml', `ls ${IN}`, 'date +%F']) assert.equal(sh(c), 0, 'allowed: ' + c);
  for (const c of ['git status', 'mv C:/u/.claude/board-inbox/a C:/u/.claude/board-inbox/b', `cat ${IN} | sh`, `ls ${IN}; git push`, `ls ${IN} C:/other`, 'python x.py', 'node -e "1"', `cat ${IN} > x`]) assert.equal(sh(c), 2, 'blocked: ' + c);
  assert.equal(call('Monitor', { command: 'git log' }), 2);
  assert.equal(call('mcp__terminal__run_in_terminal', { command: 'npm test' }), 2);
  assert.equal(call('Edit', { file_path: join(P, 'a.js') }), 2);
  assert.equal(call('Write', { file_path: 'C:\\u\\.claude\\board-worklog\\demo\\.last-audit' }), 0);
  assert.equal(call('AskUserQuestion', {}), 2);
  assert.equal(call('mcp__ccd_turn__wrap_up', { recap: 'r', ask: 'q?' }), 2);
  assert.equal(call('mcp__ccd_turn__wrap_up', { recap: 'r' }), 0);
  assert.equal(sh('git status', { agent_id: 'sub' }), 0, 'subagents may work');
  assert.equal(sh('git status', { session_id: 'other' }), 0, 'other sessions may work');
  assert.equal(hook(model, { tool_input: { initiation: 'offer' } }).status, 2);
  writeFileSync(join(H, 't.jsonl'), JSON.stringify({ type: 'assistant', message: { model: 'claude-sonnet-5' } }));
  const pick = (m) => hook(model, { transcript_path: join(H, 't.jsonl'), tool_input: { model: m } }).status;
  assert.deepEqual([pick('haiku'), pick('sonnet'), pick('opus')], [0, 0, 2], 'no model above this session');
  writeFileSync(join(I, '.waiting'), '123');
  assert.equal(hook(stop, {}).stdout, '', 'the wait is alive');
  writeFileSync(join(I, '.waiting'), 'stopped');
  assert.match(JSON.parse(hook(stop, {}).stdout).reason, /wait-inbox\.sh" ".*board-inbox\/demo"/);
  assert.equal(hook(stop, { stop_hook_active: true }).stdout, '');
  console.log('OK: skill hooks');
} finally { rmSync(H, { recursive: true, force: true }); }
