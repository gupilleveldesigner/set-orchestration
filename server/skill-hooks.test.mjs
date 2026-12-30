// node server/skill-hooks.test.mjs - runs the hook commands in SKILL.md with a temporary home folder. Needs bash.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const md = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8');
const [model, work, decide, stop] = [...md.matchAll(/^\s+(node -e ".*")\r?$/gm)].map((m) => m[1]);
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
  const rf = (x) => ({ ...x, prompt: 'Read first: none\n' + (x?.prompt || 'p') }), start = (x, o) => call('mcp__ccd_session__start_session', rf(x), o), agent = (x, o) => call('Agent', rf(x), o);
  for (const prompt of ['p', 'Read first:', 'Read first:\nFix the bug', 'Read first: <path>']) assert.deepEqual([call('mcp__ccd_session__start_session', { prompt }), call('Agent', { prompt }), call('Workflow', { script: prompt })], [2, 2, 2], 'names what to read first: ' + prompt);
  assert.deepEqual([call('Workflow', { script: 'Read first: docs/wiki (audited)' }), call('Workflow', { scriptPath: 'a.js' }), call('Agent', { subagent_type: 'web-fetch' }), call('Agent', { prompt: 'p' }, { agent_id: 'sub' }), call('Agent', { prompt: '**Read first**: docs/wiki' }), call('Agent', { prompt: 'Read first:\n- docs/wiki' })], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual([call('Agent', { subagent_type: 'Explore', prompt: 'Read all the code' }), call('mcp__ccd_session__start_session', { prompt: 'Read first:', background: 'b' })], [2, 2]);
  assert.deepEqual([start(), agent()], [0, 0], 'no git: sharing the folder is the only way');
  mkdirSync(join(P, '.git'));
  for (const x of [{}, { use_worktree: false }, { use_worktree: true }, { prompt: 'Shared folder: files split' }]) assert.equal(start(x), 2, 'shared checkout: ' + JSON.stringify(x));
  for (const x of [{ use_worktree: true, source_branch: 'main' }, { prompt: 'Shared folder: main session. Go' }, { cwd: H }, { cwd: '~' }, { proposal_id: 'a' }]) assert.equal(start(x), 0, 'own branch or a reason: ' + JSON.stringify(x));
  assert.deepEqual([agent(), agent({ prompt: 'Shared folder: no edits' }), agent({ isolation: 'worktree' }), agent({ subagent_type: 'Explore' })], [2, 0, 0, 0]);
  assert.deepEqual([agent({}, { agent_id: 'sub' }), agent({}, { session_id: 'other' })], [0, 0]);
  assert.ok(hook(work, { tool_name: 'Agent', tool_input: { prompt: 'p' }, cwd: join(P, 'sub') }).stderr.includes(P), 'a subfolder project is told where .git is');
  writeFileSync(join(H, 't.jsonl'), JSON.stringify({ type: 'assistant', effort: 'high', message: { model: 'claude-sonnet-5' } }));
  const ask = (x) => hook(model, { transcript_path: join(H, 't.jsonl'), tool_input: x }).status, pick = (m) => ask({ model: m });
  assert.deepEqual([pick('haiku'), pick('sonnet'), pick('opus')], [0, 0, 2], 'no model above this session');
  assert.deepEqual([ask({ session_id: 'a', effort: 'xhigh' }), ask({ model: 'sonnet', effort: 'max' }), ask({ session_id: 'a', effort: 'high' }), ask({ session_id: 'self', effort: 'max' })], [2, 2, 0, 0], 'no effort above this session');
  assert.deepEqual([{}, { context: 'fork' }, { proposal_id: 'a' }, { preset: 'a' }, { target: 'cloud', model: 'opus', effort: 'max' }].map((x) => ask({ initiation: 'user_asked', ...x })), [2, 0, 0, 0, 0], 'below top, a start names its model');
  const why = (x) => hook(model, { transcript_path: join(H, 't.jsonl'), tool_input: x }).stderr;
  assert.match(why({ model: 'haiku', effort: 'max' }), /model haiku, effort max/, 'names the model that was asked for');
  assert.match(why({ session_id: 'a', effort: 'max' }), /references.routing\.md\), effort max/, 'another session: the model of the tier, not this one');
  assert.deepEqual([why({ model: 'fable' }), why({ model: 'opus' })].map((t) => t.includes('Fable')), [true, false], 'only Fable needs permission');
  assert.notEqual(why({ model: 'opus', initiation: 'own_initiative' }), why({ model: 'opus', initiation: 'user_asked' }), 'a proposal stays a proposal');
  assert.deepEqual([{ host: 'h' }, {}].map((x) => why({ model: 'opus', ...x }).includes('SSH')), [true, false], 'an SSH host has no Agent');
  writeFileSync(join(H, 't.jsonl'), JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5' } }));
  assert.deepEqual([ask({ initiation: 'user_asked' }), ask({ model: 'opus', effort: 'max' }), pick('fable')], [0, 0, 2], 'at top the model may be left out');
  // An Agent may take over a sub-session's work only after the app refused start_session on this turn.
  const me = { type: 'assistant', effort: 'high', message: { model: 'claude-opus-5', content: [] } }, typed = { type: 'user', message: { content: 'go' } };
  const tried = (text, is_error = true, name = 'mcp__ccd_session__start_session') => [{ type: 'assistant', message: { model: 'claude-opus-5', content: [{ type: 'tool_use', id: 's1', name }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 's1', is_error, content: [{ type: 'text', text }] }] } }];
  const sub = (log, x, o) => { writeFileSync(join(H, 't.jsonl'), log.map((j) => JSON.stringify(j)).join('\n') + '\n'); return agent({ isolation: 'worktree', ...x }, { transcript_path: join(H, 't.jsonl'), ...o }); };
  const no = { prompt: 'No session: none is open' }, refused = tried('Start sessions only on the user\'s own words to you here');
  assert.deepEqual([sub([typed, me]), sub([typed, me], no), sub([typed, ...refused, me]), sub([typed, ...refused, me], { prompt: 'No session:\nx' }), sub([typed, ...refused, me], no)], [2, 2, 2, 2, 0], 'the refusal and the reason, both');
  assert.deepEqual([sub([typed, ...refused, typed, me], no), sub([typed, ...tried('Started session "a"', false), me], no), sub([typed, ...tried('nope', true, 'Bash'), me], no), sub([typed, ...refused, { ...typed, isSidechain: true }, me], no)], [2, 2, 2, 0], 'only a refused start on this turn');
  for (const t of ['PreToolUse hook error: x', 'the user needs to trust the repository', 'Permission for this action was denied', 'needs a background of at least 80 characters', 'A proposal card cannot carry a host', 'InputValidationError', 'The user doesn\'t want to proceed', 'No local branch mian in x', 'The brief plus background is too long', 'cwd must be an absolute path', 'use_worktree: false isn\'t available', 'Not started: that place is this session\'s own project', 'try again in a moment']) assert.equal(sub([typed, ...tried(t), me], no), 2, 'not a refusal by the app: ' + t);
  assert.deepEqual([{ model: 'fable' }, { effort: 'max' }, { model: 'opus', effort: 'high' }, { model: 'haiku' }].map((x) => sub([typed, me], x)), [0, 0, 2, 2], 'above this session a session cannot do it');
  assert.deepEqual([{ prompt: 'Shared folder: no edits' }, { prompt: 'No session: user asked' }, { subagent_type: 'Explore' }, { subagent_type: 'web-fetch' }, { prompt: 'Shared folder: merge' }].map((x) => sub([typed, me], x)), [0, 0, 0, 0, 2]);
  assert.deepEqual([sub([typed, me], {}, { agent_id: 'sub' }), sub([typed, me], {}, { session_id: 'other' }), sub([typed, me], {}, { transcript_path: join(H, 'none') })], [0, 0, 0], 'an unreadable log blocks nothing');
  assert.deepEqual([{ isCompactSummary: true }, { isMeta: true, turnCompanion: true }, { isMeta: true }].map((x) => sub([typed, ...refused, { ...typed, ...x }, me], no)), [0, 0, 2], 'a compaction or a skill load does not start a turn, a scheduled prompt does');
  assert.deepEqual(['**Shared folder:** no edits', '**Shared folder**: no edits', '**No session:** user asked', '**Shared folder:** merge'].map((prompt) => sub([typed, me], { prompt })), [0, 0, 0, 2], 'bold lines');
  assert.deepEqual(['**No session**: none open', '**No session:** '].map((prompt) => sub([typed, ...refused, me], { prompt })), [0, 2], 'a bold label alone is no reason');
  rmSync(join(P, '.git'), { recursive: true });
  assert.equal(sub([typed, me]), 2, 'also without git');
  // A decide card carries its material; links and paths do not count.
  const long = 'The draft now opens with the refund rule: customers get their money back within 14 days, and shipping is not refunded. Pass sends this text as is.';
  const ko = '첫 문단은 환불 기간을 14일로 바꿨고 배송비는 환불하지 않는다고 적었습니다. 통과를 고르면 이 문구가 그대로 발송됩니다.';
  const good = [{ review: long }, { detail: ko }, { review: '返金期限を14日に変更し、送料は返金しないと明記しました。config.jsonの既定値も変更済みです。承認するとこの文面がそのまま顧客に送信され、却下すると現在の30日のままになります。' }, { reviewImages: [{ asset: 'a'.repeat(32) }] }, { route: { wait: true } }];
  const poor = [{}, { note: long }, { review: 'https://example.com/' + 'a'.repeat(200) }, { review: '[' + long + '](https://example.com)' }, { detail: '자세한 내용은 docs/보고서/final-report.md를 열어 확인해 주세요.' },
    { review: 'See C:\\work\\report.docx', detail: long }, { detail: long, decidedAt: '2026-01-01' }, { reviewImages: [{ src: 'https://example.com/a.png' }] }, { sources: ['docs/a.md'] },
    { review: '검토할 문서: 산출물/마케팅/상반기캠페인성과분석최종보고서.pdf 파일을 열어 확인한 뒤 통과 여부를 정해 주세요.' }, { review: 'docs/reports/quarterly-review/final-draft outputs/design/homepage-redesign/version-three docs/analysis/comparison' },
    { review: `[${long}][1]\n\n[1]: https://example.com` }, { review: `<a href="https://e.com/x">${long}</a>` }, { review: `"C:\\Users\\me\\${long}.docx"` },
    { route: { wait: { __delete__: true } } }, { reviewImages: [{ src: 'data:image/avif;base64,AAAA' }] }];
  const put = (data, tool_name = 'mcp__claude-artifacts__db_write') => hook(decide, { tool_name, agent_id: 'sub', tool_input: { ops: [{ op: 'update', path: 'cards/a', data }] } });
  for (const c of good) assert.equal(put({ lane: 'decide', ...c }).status, 0, 'has material: ' + JSON.stringify(c));
  for (const c of poor) { const r = put({ lane: 'decide', ...c }); assert.equal(r.status, 2, 'no material: ' + JSON.stringify(c)); assert.match(r.stderr, /card alone/); }
  assert.equal(put({ lane: 'done', note: 'docs/a.md' }).status, 0, 'only the decide lane');
  const old = (tool_input) => hook(decide, { tool_name: 'ArtifactData', tool_input }).status;
  assert.deepEqual([old({ data: { lane: 'decide' } }), old({ data: '{"lane":"decide"}' }), old({ action: 'get', path: 'cards/a' }), old({ action: 'query', collection: 'cards', lane: 'decide' }), old({ collection: 'cards', where: { lane: 'decide' } })], [2, 2, 0, 0, 0], 'reading is free');
  writeFileSync(join(H, 'c.txt'), JSON.stringify({ lane: 'decide', note: 'q' }));
  assert.equal(hook(decide, { tool_input: { files: [{ op: 'set', path: 'cards/a', file_path: join(H, 'c.txt') }] } }).status, 2, 'written from a file');
  assert.equal(hook(decide, { tool_input: { path: 'cards/a', field: 'lane', old_str: 'doing', new_str: 'decide' } }).status, 2);
  // The board page holds the same rule.
  const page = readFileSync(new URL('../assets/board.html', import.meta.url), 'utf8'), has = new Function(/function hasMaterial[\s\S]*?\n}\n/.exec(page)[0] + 'return hasMaterial')();
  assert.deepEqual([good.every(has), poor.some(has)], [true, false]);
  writeFileSync(join(I, '.waiting'), '123');
  assert.equal(hook(stop, {}).stdout, '', 'the wait is alive');
  writeFileSync(join(I, '.waiting'), 'stopped');
  assert.match(JSON.parse(hook(stop, {}).stdout).reason, /wait-inbox\.sh" ".*board-inbox\/demo"/);
  assert.equal(hook(stop, { stop_hook_active: true }).stdout, '');
  console.log('OK: skill hooks');
} finally { rmSync(H, { recursive: true, force: true }); }
