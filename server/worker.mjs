// Runs any command-line agent as a background worker, for hosts without a subagent tool or for models the host cannot start.
// Used through local-board.mjs: `BOARD worker <command>`. Rules: "Workers through a command line" in references/other-agents.md.
//   agents                                             list the known CLIs, which are installed, and what each allows
//   start <project id> <job> <brief file> --agent <name> --cwd <folder> [--model <m>] [--effort <e>] [--full] [--timeout <minutes>]
//   send <project id> <job> <message file> [--model <m>] [--effort <e>] [--timeout <minutes>]   follow-up in the same session
//   status [project id]      result <project id> <job>      stop <project id> <job>
// When a turn ends (or `wait` finds that its process is gone), a request file is put in the project's inbox, so the one `BOARD wait` also reports workers.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, extname, isAbsolute, join, resolve } from 'node:path';
import { homedir } from 'node:os';

// Templates: {model} {effort} {session} {cwd} {promptFile} {prompt} are filled in. A nested array is left out when one of its values is empty.
// "{access}" is replaced by `edit` (the default: file edits, and a shell only where noted) or `full` (--full: no approvals, no sandbox).
// Without {prompt} or {promptFile} the prompt goes in through stdin, which has no length or quoting limits.
// env: variables set for the program unless the user already has them. efforts: the values it accepts, where it ignores others silently.
// session: 'preset' = we choose the id; a regular expression = read it from the output. Without `resume`, a follow-up replays the job so far.
// Flags checked in 2026-12 against the versions in references/other-agents.md. Users add or replace entries in <BOARD_HOME>/agents.json.
export const AGENTS = {
  claude: { run: ['claude', '-p', ['--model', '{model}'], ['--effort', '{effort}'], '{access}', '--session-id', '{session}'],
    resume: ['claude', '-p', ['--model', '{model}'], ['--effort', '{effort}'], '{access}', '--resume', '{session}'],
    session: 'preset', edit: ['--permission-mode', 'acceptEdits'], full: ['--dangerously-skip-permissions'], efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    note: 'Without --full it edits files in its folder but cannot run most shell commands. It refuses --full as root.' },
  codex: { run: ['codex', 'exec', '{access}', '--skip-git-repo-check', ['-m', '{model}'], ['--effort', '{effort}'], '-'],
    resume: ['codex', 'exec', '{access}', '--skip-git-repo-check', ['-m', '{model}'], ['--effort', '{effort}'], 'resume', '{session}', '-'],
    session: 'session id: ([0-9a-f-]{36})', edit: ['-s', 'workspace-write', '-c', 'approval_policy=never'], full: ['--dangerously-bypass-approvals-and-sandbox'],
    note: 'Without --full it edits files and runs a shell inside its sandbox: its folder and the temp folders, no network, no commits.' },
  gemini: { run: ['gemini', '--skip-trust', '{access}', ['-m', '{model}'], '--session-id', '{session}'],
    resume: ['gemini', '--skip-trust', '{access}', ['-m', '{model}'], '--resume', '{session}'],
    session: 'preset', edit: ['--approval-mode', 'auto_edit'], full: ['--approval-mode', 'yolo'], note: 'Without --full it edits files in its folder but has no shell. An @name in a brief that matches a file is replaced by that file.' },
  qwen: { run: ['qwen', '{access}', ['-m', '{model}'], '--session-id', '{session}'],
    resume: ['qwen', '{access}', ['-m', '{model}'], '--resume', '{session}'],
    session: 'preset', edit: ['--approval-mode', 'auto-edit'], full: ['--approval-mode', 'yolo'], note: 'Without --full it has no shell, but it can edit files outside its folder too.' },
  copilot: { run: ['copilot', '-s', '--no-ask-user', '{access}', ['--model', '{model}'], ['--reasoning-effort', '{effort}'], '--session-id={session}'],
    resume: ['copilot', '-s', '--no-ask-user', '{access}', ['--model', '{model}'], ['--reasoning-effort', '{effort}'], '--session-id={session}'],
    session: 'preset', edit: ['--allow-tool=write'], full: ['--allow-all'], note: 'Without --full it edits files in its folder and the temp folder; only read-only shell commands and writing output to files run.' },
  opencode: { run: ['opencode', 'run', '--format', 'json', '{access}', ['-m', '{model}'], ['--variant', '{effort}'], '--dir', '{cwd}'],
    resume: ['opencode', 'run', '--format', 'json', '{access}', ['-m', '{model}'], ['--variant', '{effort}'], '--dir', '{cwd}', '-s', '{session}'],
    session: '"sessionID":"(ses_[A-Za-z0-9]+)"', output: 'json-text', edit: [], full: ['--auto'],
    // Without this, one refused access outside the folder ends the whole run without an answer.
    env: { OPENCODE_CONFIG_CONTENT: '{"experimental":{"continue_loop_on_deny":true}}' },
    note: 'It runs shell commands without asking even without --full, and they can change files outside its folder, unless its own config forbids it. Model names are provider/model.' },
  crush: { run: ['crush', 'run', '-v', ['-m', '{model}'], ['--reasoning-effort', '{effort}'], '-c', '{cwd}'],
    resume: ['crush', 'run', '-v', ['-m', '{model}'], ['--reasoning-effort', '{effort}'], '-c', '{cwd}', '-s', '{session}'],
    session: 'non-interactive run session_id=([0-9a-f-]{36})', full: [], note: 'It approves everything by itself, so it only starts with --full.' },
  goose: { run: ['goose', 'run', '--quiet', ['--model', '{model}'], '--name', '{session}', '-i', '-'],
    resume: ['goose', 'run', '--quiet', ['--model', '{model}'], '--resume', '--name', '{session}', '-i', '-'],
    session: 'preset', full: [], env: { GOOSE_MODE: 'auto' }, note: 'It has no limited mode, so it only starts with --full.' },
  // The model is fixed when a session begins, so the follow-up has no model option.
  vibe: { run: ['vibe', '-p', '--trust', '{access}', ['--model', '{model}'], '--session-id', '{session}'],
    resume: ['vibe', '-p', '--trust', '{access}', '--resume', '{session}'],
    session: 'preset', edit: ['--approval-policy', 'accept-edits'], full: ['--auto-approve'], note: 'Without --full it edits files but cannot run most shell commands.' },
  aider: { run: ['aider', '--yes-always', '--no-check-update', '--no-analytics', '--no-show-model-warnings', '--no-pretty', '--no-stream', '--no-gitignore', '--no-auto-commits', '--no-dirty-commits', ['--model', '{model}'], '--message-file', '{promptFile}'],
    edit: [], note: 'It only edits files, runs no shell commands and does not search the project by itself: name every file in the brief.' }
};

const NAME_RE = /^(?!__)[A-Za-z0-9_-]{1,64}$/;
const PREFACE = `You are a worker started by an orchestration session. Do not turn on set-orchestration or start other agent programs.
Nobody can answer questions during this run. If you are blocked or need a decision, stop and write what you need.
Do not leave commands running in the background: they are cut off when you finish.
Do not merge, push, publish or send anything. If you cannot commit, leave the changes uncommitted and say so.
End with a report of at most 5 lines: result, files changed, anything not done or blocked (with the exact error), what to check.
Then write a line with only "--- Handoff ---" and below it the details the next worker needs.

`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Windows refuses to read or replace a file while another process has it open for a moment.
const retry = (fn) => { for (let i = 0; ; i++) try { return fn(); } catch (e) { if (i > 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } };
const readJson = (f) => JSON.parse(retry(() => readFileSync(f, 'utf8')).replace(/^\uFEFF/, ''));
// The start (where a session id is printed) and the end of an output file, so that a flood of output cannot fill the memory.
const readEnds = (f, head = 65536, tail = 8e6) => {
  if (!existsSync(f)) return '';
  const size = statSync(f).size;
  if (size <= head + tail) return readFileSync(f, 'utf8');
  const fd = openSync(f, 'r'), a = Buffer.alloc(head), b = Buffer.alloc(tail);
  readSync(fd, a, 0, head, 0); readSync(fd, b, 0, tail, size - tail); closeSync(fd);
  return a.toString('utf8') + '\n…\n' + b.toString('utf8');
};

const agents = (home) => {
  const f = join(home, 'agents.json');
  let own = {};
  if (existsSync(f)) try { own = readJson(f); } catch (e) { throw new Error(`Could not read ${f} (${e.message}). Fix it and try again.`); }
  const all = { ...AGENTS };
  for (const [k, v] of Object.entries(own)) {
    const strs = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string' || (Array.isArray(x) && x.every((y) => typeof y === 'string')));
    if (!NAME_RE.test(k) || !v || !strs(v.run) || typeof v.run[0] !== 'string' || ['resume', 'edit', 'full'].some((p) => v[p] !== undefined && !strs(v[p]))) throw new Error(`${f}: "${k}" needs "run", and "run", "resume", "edit" and "full" must be lists of strings (or of lists of strings).`);
    if (!v.edit && !v.full) throw new Error(`${f}: "${k}" needs "edit" (flags for limited access), "full" (flags for no approvals), or both. Use [] for no flags.`);
    if (((v.edit || []).length || (v.full || []).length) && [v.run, v.resume].some((t) => t && !t.includes('{access}'))) throw new Error(`${f}: "${k}" needs "{access}" in "run" and "resume", or its "edit" and "full" flags would be dropped.`);
    if (v.env && !Object.values(v.env).every((x) => typeof x === 'string')) throw new Error(`${f}: the values in "env" of "${k}" must be strings.`);
    if (v.session && v.session !== 'preset') new RegExp(v.session);
    all[k] = v;
  }
  return all;
};

// Windows finds npm-installed commands only as .cmd files, so look the program up the way its shell would.
const which = (bin) => {
  const exts = process.platform === 'win32' ? (extname(bin) ? [''] : (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';')) : [''];
  for (const d of isAbsolute(bin) ? [''] : (process.env.PATH || '').split(delimiter).filter(Boolean))
    for (const e of exts) { const f = d ? join(d, bin + e) : bin + e; try { if (statSync(f).isFile()) return f; } catch { /* not here */ } }
  return null;
};

const fill = (tpl, access, vars) => {
  const one = (s) => s.replace(/\{(model|effort|session|cwd|promptFile|prompt)\}/g, (_, k) => vars[k] || '');
  return tpl.flatMap((x) => {
    if (x === '{access}') return fill(access, [], vars);
    if (!Array.isArray(x)) return [one(x)];
    return x.some((s) => [...s.matchAll(/\{(\w+)\}/g)].some(([, k]) => !vars[k])) ? [] : x.map(one);
  });
};

const textOf = (a, out) => {
  if (a?.output !== 'json-text') return out.trim();
  // Every step prints its own text. The report is the text of the last message.
  const ev = jsonLines(out).filter((j) => j.type === 'text'), id = ev.at(-1)?.part?.messageID;
  return ev.filter((j) => j.part?.messageID === id).map((j) => j.part?.text || '').join('\n').trim();
};
const jsonLines = (out) => out.split('\n').flatMap((l) => { try { const j = JSON.parse(l); return j && typeof j === 'object' ? [j] : []; } catch { return []; } });
const errorsOf = (a, out) => (a?.output === 'json-text' ? jsonLines(out).filter((j) => j.type === 'error').map((j) => j.error?.data?.message || j.error?.name || '').join('\n') : out.slice(-1500));

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// When a process started, in ms; 0 if unknown. Tells a worker's program from another one that later got the same process id.
const born = (pid) => {
  const r = process.platform === 'win32'
    ? spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${Number(pid)}).StartTime.ToUniversalTime().ToString('o')`], { encoding: 'utf8', windowsHide: true })
    : spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });
  const t = (r.stdout || '').trim();
  return (t && Date.parse(process.platform === 'win32' ? t : t + ' UTC')) || 0;
};
// The agent program can outlive the process that watches it. 'ours', 'unknown' (alive, but not certain that it is ours) or ''.
const orphan = (j) => {
  if (j.state !== 'lost' || !j.child || !alive(j.child)) return '';
  const b = born(j.child);
  return !b || !j.childBorn ? 'unknown' : Math.abs(b - j.childBorn) < 5000 ? 'ours' : '';
};
const killTree = (pid, sig) => { try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else process.kill(-pid, sig); return true; } catch { return false; } };
const paths = (home, project, job) => {
  if (!NAME_RE.test(project || '') || !NAME_RE.test(job || '')) throw new Error('Give the project id and the job name (letters, digits, - and _).');
  const dir = join(home, 'workers', project, job);
  return { dir, file: join(dir, 'job.json'), stop: join(dir, 'stop'), beat: join(dir, 'beat'), at: (n, k) => join(dir, `${n}-${k}`) };
};
const save = (p, j) => { const t = `${p.file}.${process.pid}.tmp`; writeFileSync(t, JSON.stringify(j, null, 1), 'utf8'); retry(() => renameSync(t, p.file)); };
const load = (p) => {
  if (!existsSync(p.file)) throw new Error('No such worker job: ' + p.dir);
  const j = readJson(p.file);
  if (j.state !== 'running') return j;
  // The computer restarted, or something ended the watching process. The id alone proves little: another program may have it now.
  const age = Date.now() - (existsSync(p.beat) ? statSync(p.beat).mtimeMs : Date.parse(j.started));
  if (j.pid ? !alive(j.pid) || age > 60000 : Date.now() - Date.parse(j.started) > 15000) { j.state = 'lost'; j.why = 'the process that watched it is gone'; }
  return j;
};
const notify = (project, job, j) => {
  const dir = join(process.env.BOARD_INBOX, project, 'new'), name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${job}-worker.md`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '.' + name + '.part'), `Worker turn ended.\n- Project: ${project}\n- Job: ${job}\n- State: ${j.state}${j.why ? ' (' + j.why.split('\n')[0] + ')' : ''}\nRead it with: worker result ${project} ${job}\n`, 'utf8');
  renameSync(join(dir, '.' + name + '.part'), join(dir, name));
};
const list = (d) => (existsSync(d) ? readdirSync(d).filter((n) => NAME_RE.test(n) && statSync(join(d, n)).isDirectory()) : []);
// Called by `wait`: a lost worker cannot report itself, and the wait would never end.
export function reportLost(home, project) {
  for (const job of list(join(home, 'workers', project))) try {
    const p = paths(home, project, job), j = load(p);
    if (j.state !== 'lost' || readJson(p.file).state === 'lost') continue;
    try { writeFileSync(p.at(j.turn, 'lost'), '', { flag: 'wx' }); } catch { continue; }
    save(p, j); notify(project, job, j);
  } catch { /* `status` shows a job that cannot be read */ }
}

/* ---------- one turn, in its own background process ---------- */
async function runTurn(home, project, job) {
  const p = paths(home, project, job), j = { ...readJson(p.file), pid: process.pid }, n = j.turn;
  const promptFile = p.at(n, 'prompt.md'), outFile = p.at(n, 'out.txt'), errFile = p.at(n, 'err.txt');
  writeFileSync(p.beat, ''); save(p, j);
  let a = null, code = null, why = '', text = '';
  try {
    a = agents(home)[j.agent];
    const tpl = j.resuming ? a.resume : a.run, viaStdin = !/\{prompt(File)?\}/.test(JSON.stringify(tpl));
    const args = fill(tpl, j.full ? a.full : a.edit, { ...j, promptFile, prompt: readFileSync(promptFile, 'utf8') });
    const bin = which(args[0]);
    if (!bin) throw new Error('Program not found: ' + args[0]);
    let file = bin, argv = args.slice(1);
    const opt = { cwd: j.cwd, windowsHide: true, detached: process.platform !== 'win32' };
    if (/\.(cmd|bat)$/i.test(bin)) {
      const bad = argv.find((x) => /["%\r\n]/.test(x));
      if (bad !== undefined) throw new Error('This program is a batch file, and Windows cannot pass it an argument with quotes, percent signs or line breaks: ' + bad.slice(0, 80));
      file = process.env.ComSpec || 'cmd.exe'; argv = ['/d', '/s', '/c', '"' + [bin, ...argv].map((x) => `"${x}"`).join(' ') + '"']; opt.windowsVerbatimArguments = true;
    }
    // The worker must not take itself for the session that started it, or for part of the board.
    const env = { ...a.env, ...process.env, SET_ORCHESTRATION_WORKER: '1' };
    for (const k of ['CODEX_THREAD_ID', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'ANTIGRAVITY_CONVERSATION_ID', 'BOARD_LIB', 'BOARD_INBOX', 'BOARD_REGISTRY', 'BOARD_OUT_DIR']) delete env[k];
    const fds = [viaStdin ? openSync(promptFile, 'r') : 'ignore', openSync(outFile, 'w'), openSync(errFile, 'w')];
    const c = spawn(file, argv, { ...opt, env, stdio: fds });
    fds.forEach((f) => typeof f === 'number' && closeSync(f));
    let over = null;
    c.on('error', (e) => { over = -1; why = e.message; });
    c.on('exit', (x, sig) => { over = x ?? -1; if (sig && !why) why = 'ended by ' + sig; });
    if (c.pid) { j.child = c.pid; j.childBorn = born(c.pid); save(p, j); }
    const end = Date.now() + j.timeout * 60000;
    for (let killed = 0, beat = 0; over === null;) {
      await sleep(300);
      if (Date.now() - beat > 3000) { beat = Date.now(); writeFileSync(p.beat, ''); }
      if (killed) { if (Date.now() - killed > 5000) killTree(c.pid, 'SIGKILL'); continue; }
      if (existsSync(p.stop)) why = 'stopped';
      else if (Date.now() > end) why = `timed out after ${j.timeout} minutes`;
      else continue;
      killed = Date.now(); killTree(c.pid, 'SIGTERM');
    }
    code = over;
    // Commands it left behind would go on changing the folder. (Windows cannot find them once their parent is gone.)
    if (process.platform !== 'win32' && c.pid && killTree(c.pid, 'SIGTERM')) { await sleep(1500); killTree(c.pid, 'SIGKILL'); }
    const out = readEnds(outFile);
    text = textOf(a, out);
    if (a.session && a.session !== 'preset' && !j.resuming) j.session = new RegExp(a.session).exec(readEnds(errFile) + '\n' + out)?.[1] || '';
    writeFileSync(p.at(n, 'result.md'), text, 'utf8');
  } catch (e) { why = e.message; }
  // Many of these programs exit with 0 after a refused tool call or an empty answer, so no text counts as a failure.
  j.state = why === 'stopped' ? 'stopped' : code === 0 && text && !why ? 'finished' : 'failed';
  j.code = code; j.why = why || (code !== 0 ? 'exit code ' + code : text ? '' : 'no answer in the output');
  j.ended = new Date().toISOString();
  try { save(p, j); } finally { if (j.state !== 'stopped') notify(project, job, j); }
}

/* ---------- commands ---------- */
export async function worker(self, home, [cmd, project, job, ...rest]) {
  const p = ['start', 'send', 'result', 'stop', 'run-turn'].includes(cmd) ? paths(home, project, job) : null;
  const opts = {}, pos = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--full') opts.full = true;
    else if (/^--(agent|cwd|model|effort|timeout)$/.test(rest[i])) { opts[rest[i].slice(2)] = rest[++i]; if (rest[i] === undefined || rest[i].startsWith('--')) throw new Error('Give a value for ' + rest[i - (rest[i] === undefined ? 0 : 1)] + '.'); }
    else if (rest[i].startsWith('--')) throw new Error('Unknown option: ' + rest[i]);
    else pos.push(rest[i]);
  }
  const launch = (a, j, text, prompt) => {
    if (JSON.stringify(j.resuming ? a.resume : a.run).includes('{prompt}') && Buffer.byteLength(prompt) > (process.platform === 'win32' ? 30000 : 120000)) throw new Error('The text is too long for a command line. Use standard input or {promptFile} for ' + j.agent + ' in agents.json.');
    // Creating this file claims the turn, so that two calls at once cannot start two programs.
    try { writeFileSync(p.at(j.turn, 'prompt.md'), prompt, { encoding: 'utf8', flag: 'wx' }); } catch (e) { throw e.code === 'EEXIST' ? new Error('This turn was already started.') : e; }
    writeFileSync(p.at(j.turn, 'instruction.md'), text, 'utf8');
    if (existsSync(p.beat)) renameSync(p.beat, p.beat + '.old');
    if (existsSync(p.stop)) renameSync(p.stop, p.stop + '.old');
    // Saved before the process starts, because that process reads this file and then adds its own id.
    save(p, { ...j, state: 'running', pid: 0, child: 0, childBorn: 0, started: new Date().toISOString(), ended: '', why: '', code: null });
    const c = spawn(process.execPath, [self, 'worker', 'run-turn', project, job], { cwd: homedir(), detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
    c.unref();
    return { project, job, agent: j.agent, turn: j.turn, state: 'running', session: j.session, log: p.dir };
  };
  const noNesting = () => { if (process.env.SET_ORCHESTRATION_WORKER) throw new Error('This session is a worker itself. Workers do not start workers.'); };
  const brief = (f) => {
    if (!f || !existsSync(f)) throw new Error('Give a UTF-8 text file with the instructions. Missing: ' + (f || '(none)'));
    let t = '';
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(f)).trim(); } catch { /* refused below */ }
    if (!t || t.includes('\0')) throw new Error('Empty, or not UTF-8 text: ' + f);
    return t;
  };
  // A model or effort that would be dropped without a word must not look as if it was used.
  const minutes = (v) => { const t = v === undefined ? 120 : Number(v); if (!(t > 0 && Number.isFinite(t))) throw new Error('--timeout is a number of minutes.'); return t; };
  const checkModel = (a, name, tpl) => {
    for (const k of ['model', 'effort']) if (opts[k] && !JSON.stringify(tpl).includes(`{${k}}`)) throw new Error(`${name} has no ${k} option here. Leave --${k} out.`);
    if (opts.effort && a.efforts && !a.efforts.includes(opts.effort)) throw new Error(`${name} knows only these efforts: ${a.efforts.join(', ')}.`);
  };

  if (cmd === 'agents') return Object.entries(agents(home)).map(([name, a]) => ({ name, program: which(a.run[0]) || 'not installed', withoutFull: !!a.edit, keepsSession: !!a.resume, note: a.note || '' }));
  if (cmd === 'run-turn') { await runTurn(home, project, job); return null; }
  if (cmd === 'start') {
    noNesting();
    if (!existsSync(join(process.env.BOARD_INBOX, project, 'new'))) throw new Error('Project is not registered: ' + project);
    if (existsSync(p.file)) throw new Error('This job exists. Use `worker send` to continue it, or another job name (for example ' + job + '-2).');
    const all = agents(home), a = Object.hasOwn(all, opts.agent || '') ? all[opts.agent] : null;
    if (!a) throw new Error('Give --agent with one of: ' + Object.keys(all).join(', ') + '. Add other programs in ' + join(home, 'agents.json') + '.');
    if (!which(a.run[0])) throw new Error('Program not found: ' + a.run[0]);
    if (!opts.cwd || !existsSync(opts.cwd) || !statSync(opts.cwd).isDirectory()) throw new Error('Give --cwd with an existing folder.');
    if (opts.full ? !a.full : !a.edit) throw new Error(opts.full ? `${opts.agent} has no "full" flags.` : `${opts.agent} has no limited mode. It needs --full, which the user must allow first.`);
    checkModel(a, opts.agent, a.run);
    const timeout = minutes(opts.timeout);
    const text = brief(pos[0]);
    mkdirSync(p.dir, { recursive: true });
    return launch(a, { agent: opts.agent, model: opts.model || '', effort: opts.effort || '', cwd: resolve(opts.cwd), full: !!opts.full, timeout, turn: 1, resuming: false, session: a.session === 'preset' ? randomUUID() : '' }, text, PREFACE + text);
  }
  if (cmd === 'send') {
    noNesting();
    if (opts.full || opts.agent || opts.cwd) throw new Error('A follow-up keeps the program, folder and access of its job. Start a new job to change them.');
    const j = load(p), a = agents(home)[j.agent];
    if (j.state === 'running') throw new Error('It is still working. Wait for it, or stop it first.');
    if (orphan(j)) throw new Error(`Its program (process ${j.child}) may still be changing files. Run worker stop first.`);
    if (!a) throw new Error('Unknown agent: ' + j.agent);
    checkModel(a, j.agent, a.resume || a.run);
    const text = brief(pos[0]), n = j.turn + 1, last = existsSync(p.at(j.turn, 'result.md')) ? readFileSync(p.at(j.turn, 'result.md'), 'utf8').trim() : '';
    // A failed first turn may have left no session. A follow-up that failed without a word may mean that the session is gone.
    // In both cases begin a new session with everything said so far.
    const gone = j.state === 'failed' && !last && !j.why.startsWith('timed out');
    const resuming = !!(a.resume && j.session && (j.resuming ? !gone : j.state === 'finished'));
    const past = () => Array.from({ length: j.turn }, (_, i) => i + 1).map((i) => {
      const get = (k) => (existsSync(p.at(i, k)) ? readFileSync(p.at(i, k), 'utf8').trim() : '');
      return `=== Earlier instruction ${i} ===\n${get('instruction.md')}\n=== Your earlier report ${i} ===\n${get('result.md') || '(none: that run ended early)'}`;
    }).join('\n\n');
    // The fixed first line keeps a text that begins with "/" from being taken for a command of the program.
    return launch(a, { ...j, model: opts.model || j.model, effort: opts.effort || j.effort, timeout: opts.timeout === undefined ? j.timeout : minutes(opts.timeout), turn: n, resuming, session: resuming ? j.session : a.session === 'preset' ? randomUUID() : '' }, text,
      resuming ? 'Next instruction from the orchestration session:\n' + text : `${PREFACE}You worked on this before in this folder. The files hold the state you left.\n\n${past()}\n\n=== New instruction ===\n${text}`);
  }
  if (cmd === 'status') {
    const root = join(home, 'workers');
    return (project ? [project] : list(root)).flatMap((pr) => list(join(root, pr)).map((jb) => {
      try {
        const j = load(paths(home, pr, jb)), { agent, model, state, why, turn, started, ended, cwd } = j;
        return { project: pr, job: jb, agent, model, state, why, turn, started, ended, cwd, ...(orphan(j) ? { stillRunning: j.child } : {}) };
      } catch (e) { return { project: pr, job: jb, state: 'unreadable', why: e.message }; }
    }));
  }
  if (cmd === 'result') {
    const j = load(p), f = p.at(j.turn, 'result.md'), text = j.state !== 'running' && existsSync(f) ? readFileSync(f, 'utf8') : '';
    const [report] = text.split(/^-{3} Handoff -{3}\s*$/m), tail = (k) => readEnds(p.at(j.turn, k), 0, 1e6).trim();
    let a; try { a = agents(home)[j.agent]; } catch { /* the result is readable without it */ }
    return { state: j.state, why: j.why, turn: j.turn, report: report.trim().slice(-4000), full: f, cwd: j.cwd,
      ...(['failed', 'lost'].includes(j.state) ? { errors: [tail('err.txt').slice(-1500), text ? '' : errorsOf(a, tail('out.txt'))].filter(Boolean).join('\n') } : {}) };
  }
  if (cmd === 'stop') {
    const j = load(p), o = orphan(j);
    if (o === 'unknown') throw new Error(`Process ${j.child} is alive, but it is not certain that it is this worker. Check it, and end it by hand if it is.`);
    if (o) {
      killTree(j.child, 'SIGTERM');
      for (let i = 0; i < 20 && alive(j.child); i++) await sleep(300);
      killTree(j.child, 'SIGKILL'); await sleep(200);
      if (alive(j.child)) throw new Error('Could not end process ' + j.child + '.');
      save(p, { ...j, state: 'stopped' }); return { state: 'stopped' };
    }
    if (j.state !== 'running') throw new Error('It is not running.');
    writeFileSync(p.stop, '');
    for (let i = 0; i < 50 && load(p).state === 'running'; i++) await sleep(300);
    return { state: load(p).state };
  }
  throw new Error('Worker commands: agents, start, send, status, result, stop. See the top of ' + import.meta.url);
}
