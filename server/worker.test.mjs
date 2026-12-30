// node server/worker.test.mjs - runs workers with a small stand-in program instead of a real agent CLI.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const S = fileURLToPath(new URL('./local-board.mjs', import.meta.url));
const T = mkdtempSync(join(tmpdir(), 'lworker-')), HOME = join(T, 'home'), W = join(T, 'work folder');
const { SET_ORCHESTRATION_WORKER, ...base } = process.env;
const env = { ...base, BOARD_HOME: HOME, BOARD_PORT: '18944', CODEX_THREAD_ID: 'x' };
const run = (a, e = env) => { const r = spawnSync(process.execPath, [S, ...a], { env: e, encoding: 'utf8' }); return { ...r, text: r.stdout.trim() }; };
const ok = (...a) => { const r = run(a); assert.equal(r.status, 0, a.join(' ') + ': ' + r.stderr); return JSON.parse(r.text); };
const bad = (re, ...a) => { const r = run(a); assert.equal(r.status, 1, a.join(' ')); assert.match(r.stderr, re); };
const file = (t) => { const f = join(T, 'brief.md'); writeFileSync(f, t); return f; };
// Waits as a host without wake-ups does, then acknowledges, so each turn leaves the inbox empty.
const turnEnd = () => {
  const f = run(['wait', 'demo', '--timeout', '30']).text; assert.match(f, /-worker\.md$/, f);
  const t = readFileSync(f, 'utf8'); assert.equal(run(['ack', 'demo', basename(f)]).status, 0); return t;
};
try {
  mkdirSync(W); mkdirSync(HOME);
  for (const d of ['new', 'done']) mkdirSync(join(HOME, 'inbox/demo', d), { recursive: true });
  const fake = join(T, 'fake.mjs');
  writeFileSync(fake, `import { readFileSync } from 'node:fs';
const args = process.argv.slice(2), i = args.includes('--file') ? readFileSync(args[args.indexOf('--file') + 1], 'utf8') : readFileSync(0, 'utf8');
const last = i.trim().split('\\n').pop();
if (last.includes('HANG')) setInterval(() => {}, 1000);
else if (last.includes('GONE') && args.includes('--resume')) process.exit(1);
else if (last.includes('EMPTY')) process.exit(0);
else if (last.includes('FAIL')) { console.error('quota reached'); process.exit(3); }
else { console.error('session id: s-42'); console.log(JSON.stringify({ args, cwd: process.cwd(), thread: process.env.CODEX_THREAD_ID, worker: process.env.SET_ORCHESTRATION_WORKER, i }) + '\\n--- Handoff ---\\nsecret detail'); }`);
  const cmd = [process.execPath, fake];
  writeFileSync(join(HOME, 'agents.json'), JSON.stringify({
    fake: { run: [...cmd, '{access}', ['-m', '{model}'], ['-e', '{effort}']], resume: [...cmd, '{access}', '--resume', '{session}'], session: 'session id: (\\S+)', edit: ['--edit'], full: ['--all'] },
    plain: { run: [...cmd, '--file', '{promptFile}'], full: [] }
  }));
  const start = (job, text, ...o) => ['worker', 'start', 'demo', job, file(text), '--agent', 'fake', '--cwd', W, ...o];
  const report = (job) => JSON.parse(ok('worker', 'result', 'demo', job).report);

  const names = ok('worker', 'agents').map((a) => a.name);
  for (const n of ['claude', 'codex', 'gemini', 'opencode', 'fake', 'plain']) assert.ok(names.includes(n), n);

  // A turn: flags, folder, prompt through stdin, clean environment, inbox message, short report.
  ok(...start('a', '한글 "지시"\n두 줄 $HOME', '--model', 'm 1'));
  assert.match(turnEnd(), /^Worker turn ended\.\n- Project: demo\n- Job: a\n- State: finished\n/);
  let r = report('a');
  assert.deepEqual(r.args, ['--edit', '-m', 'm 1'], 'an empty effort is left out');
  assert.equal(basename(r.cwd), 'work folder'); assert.equal(r.thread, undefined); assert.equal(r.worker, '1');
  assert.match(r.i, /Do not turn on set-orchestration[\s\S]*한글 "지시"\n두 줄 \$HOME$/);
  assert.ok(!ok('worker', 'result', 'demo', 'a').report.includes('secret detail'));

  // A follow-up continues the session the program reported.
  ok('worker', 'send', 'demo', 'a', file('next')); turnEnd(); r = report('a');
  assert.deepEqual(r.args, ['--edit', '--resume', 's-42']); assert.match(r.i, /session:\nnext$/);
  // When the program no longer has that session, the next follow-up starts over with what was said so far.
  ok('worker', 'send', 'demo', 'a', file('GONE')); assert.match(turnEnd(), /State: failed/);
  ok('worker', 'send', 'demo', 'a', file('and now')); turnEnd(); r = report('a');
  assert.ok(!r.args.includes('--resume')); assert.match(r.i, /Earlier instruction 1[\s\S]*두 줄[\s\S]*and now$/);
  bad(/keeps the program/, 'worker', 'send', 'demo', 'a', file('x'), '--full');

  // Without a session the follow-up carries the earlier instructions and reports, once each.
  bad(/no limited mode/, 'worker', 'start', 'demo', 'p', file('x'), '--agent', 'plain', '--cwd', W);
  bad(/no model option/, 'worker', 'start', 'demo', 'p', file('x'), '--agent', 'plain', '--cwd', W, '--full', '--model', 'm');
  ok('worker', 'start', 'demo', 'p', file('first job'), '--agent', 'plain', '--cwd', W, '--full'); turnEnd();
  ok('worker', 'send', 'demo', 'p', file('second job')); turnEnd();
  ok('worker', 'send', 'demo', 'p', file('third job')); turnEnd();
  const third = readFileSync(join(HOME, 'workers/demo/p/3-prompt.md'), 'utf8');
  assert.match(third, /=== Earlier instruction 1 ===\nfirst job\n[\s\S]*=== Earlier instruction 2 ===\nsecond job\n[\s\S]*=== New instruction ===\nthird job$/);

  // Failures are named, also when the program exits with 0 and says nothing.
  ok(...start('f', 'FAIL')); assert.match(turnEnd(), /State: failed \(exit code 3\)/);
  assert.match(ok('worker', 'result', 'demo', 'f').errors, /quota reached/);
  ok('worker', 'send', 'demo', 'f', file('again')); turnEnd();
  assert.ok(!report('f').args.includes('--resume'), 'a failed first turn is not resumed');
  ok(...start('e', 'EMPTY')); assert.match(turnEnd(), /State: failed \(no answer/);

  // Time limit and stop end the program; a stop by this session does not come back as a request.
  ok(...start('t', 'HANG', '--timeout', '0.01')); assert.match(turnEnd(), /timed out/);
  ok(...start('h', 'HANG'));
  bad(/still working/, 'worker', 'send', 'demo', 'h', file('x'));
  assert.equal(ok('worker', 'stop', 'demo', 'h').state, 'stopped');
  assert.equal(run(['wait', 'demo', '--timeout', '0']).text, 'No request yet.');
  assert.equal(readdirSync(join(HOME, 'inbox/demo/new')).length, 0);

  // When the watching process dies, `wait` says so once, and the program it left behind is found and ended before a new turn.
  ok(...start('l', 'HANG'));
  const jf = join(HOME, 'workers/demo/l/job.json'); let j;
  for (let i = 0; i < 50 && !(j = JSON.parse(readFileSync(jf, 'utf8'))).child; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  process.kill(j.pid, 'SIGKILL');
  assert.match(turnEnd(), /Job: l\n- State: lost/);
  assert.equal(run(['wait', 'demo', '--timeout', '0']).text, 'No request yet.');
  assert.equal(ok('worker', 'status', 'demo').find((x) => x.job === 'l').stillRunning, j.child);
  bad(/Run worker stop first/, 'worker', 'send', 'demo', 'l', file('x'));
  assert.equal(ok('worker', 'stop', 'demo', 'l').state, 'stopped');
  assert.throws(() => process.kill(j.child, 0));
  // A folder without a readable job does not hide the others.
  mkdirSync(join(HOME, 'workers/demo/broken')); writeFileSync(join(HOME, 'workers/demo/.DS_Store'), '');
  assert.equal(ok('worker', 'status', 'demo').find((x) => x.job === 'broken').state, 'unreadable');

  bad(/This job exists/, ...start('a', 'x'));
  bad(/one of: claude/, 'worker', 'start', 'demo', 'z', file('x'), '--agent', '__proto__', '--cwd', W);
  bad(/not registered/, 'worker', 'start', 'none', 'z', file('x'), '--agent', 'fake', '--cwd', W);
  bad(/Give the project id/, 'worker', 'result', 'demo', '../a');
  bad(/number of minutes/, ...start('z', 'x', '--timeout', 'Infinity'));
  writeFileSync(join(T, 'u16.md'), Buffer.from('\ufeffhi', 'utf16le'));
  bad(/not UTF-8/, 'worker', 'start', 'demo', 'z', join(T, 'u16.md'), '--agent', 'fake', '--cwd', W);
  assert.ok(!existsSync(join(HOME, 'workers/demo/z')));
  bad(/number of seconds/, 'wait', 'demo', '--timeout', 'x');
  const n = run(start('n', 'x'), { ...env, SET_ORCHESTRATION_WORKER: '1' });
  assert.equal(n.status, 1); assert.match(n.stderr, /Workers do not start workers/);
  writeFileSync(join(HOME, 'agents.json'), '{"x":{"run":"mycli"}}'); bad(/lists of strings/, 'worker', 'agents');
  writeFileSync(join(HOME, 'agents.json'), '{"x":{"run":["mycli"],"edit":["--safe"]}}'); bad(/needs "\{access\}"/, 'worker', 'agents');
  // npm installs these programs as batch files on Windows, which cannot take such characters.
  const { AGENTS } = await import('./worker.mjs');
  for (const [k, a] of Object.entries(AGENTS)) for (const x of [a.run, a.resume, a.edit, a.full].filter(Boolean).flat(2)) assert.ok(!/["%\r\n]/.test(x), k + ': ' + x);

  // Codex, Copilot and others cut or refuse a skill whose description is longer than 1024 characters.
  const skill = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8');
  assert.ok(/^description: (.*)$/m.exec(skill)[1].length <= 1024, 'SKILL.md description is too long');
  console.log('OK: workers');
} finally { rmSync(T, { recursive: true, force: true }); }
