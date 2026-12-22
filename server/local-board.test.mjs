// node server/local-board.test.mjs - runs the local board on a spare port with a temporary home folder.
import assert from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const S = fileURLToPath(new URL('./local-board.mjs', import.meta.url));
const T = mkdtempSync(join(tmpdir(), 'lboard-')), PORT = 18943, U = `http://127.0.0.1:${PORT}`;
const { CODEX_THREAD_ID, ...env } = { ...process.env, BOARD_HOME: join(T, 'home'), BOARD_PORT: String(PORT) };
const run = (...a) => { const r = spawnSync(process.execPath, [S, ...a], { env, encoding: 'utf8' }); return { ...r, text: r.stdout.trim() }; };
const file = (o) => { const f = join(T, 'd.json'); writeFileSync(f, JSON.stringify(o)); return f; };
const raw = (path, headers, body) => new Promise((ok) => { const q = request(U + path, { method: body ? 'POST' : 'GET', headers }, (r) => { r.resume(); ok(r.statusCode); }); q.end(body); });
try {
  assert.match(run('list', 'cards').stderr, /not running/);
  assert.equal(run('start').text, U);
  const p = JSON.parse(run('register', T, '--id', 'demo').text);
  assert.equal(p.id, 'demo');
  assert.equal(JSON.parse(run('get', 'projects/demo').text).boardUrl, U + '/');

  assert.equal(run('set', 'cards/a', file({ title: '한글 카드', lane: 'todo', project: 'demo' })).status, 0);
  run('update', 'cards/a', file({ lane: 'doing' }));
  assert.deepEqual(JSON.parse(run('get', 'cards/a').text), { title: '한글 카드', lane: 'doing', project: 'demo' });
  assert.equal(JSON.parse(run('list', 'cards', 'other').text).length, 0);
  run('update', 'cards/a', file({ decidedAt: 'x' }));
  run('update', 'cards/a', file({ decidedAt: { __delete__: true } }));
  assert.ok(!('decidedAt' in JSON.parse(run('get', 'cards/a').text)), '__delete__ removes the field');
  for (const bad of ['cards/none', 'cards/__proto__', 'x/a', 'cards/a/b']) assert.equal(run('update', bad, file({ x: 1 })).status, 1, bad);

  // Other sites must not write or read through the browser.
  const J = { 'content-type': 'application/json' }, del = JSON.stringify({ op: 'delete', path: 'cards/a' });
  assert.equal(await raw('/api/db', { ...J, origin: 'https://evil.example' }, del), 403);
  assert.equal(await raw('/api/db', { 'content-type': 'text/plain' }, del), 403);
  assert.equal(await raw('/api/db', { host: 'evil.example' }), 403);
  assert.equal(await raw('/lang/..%2f..%2fSKILL.md', {}), 404);

  // Board request -> wait ends -> ack.
  const w = spawn(process.execPath, [S, 'wait', 'demo'], { env }); let got = ''; w.stdout.on('data', (d) => { got += d; });
  const ended = new Promise((r) => w.on('exit', r));
  assert.equal(await raw('/api/inbox', { ...J, origin: U }, JSON.stringify({ project: 'demo', cardId: 'a', request: 'hi' })), 200);
  await ended;
  assert.ok(existsSync(got.trim()));
  assert.match(run('ack', 'demo', basename(got.trim())).text, /Moved/);
  assert.equal(run('ack', 'demo', '../new/x.md').status, 1);

  // Cards survive a restart.
  run('stop'); await new Promise((r) => setTimeout(r, 400)); run('start');
  assert.equal(JSON.parse(run('get', 'cards/a').text).lane, 'doing');
  // A file damaged while the server runs is named, so it is not taken for a mistake in the caller's own JSON.
  writeFileSync(join(T, 'home', 'db.json'), '{');
  assert.match(run('get', 'cards/a').stderr, /db\.json/);
  console.log('OK: local board');
} finally { run('stop'); await new Promise((r) => setTimeout(r, 400)); rmSync(T, { recursive: true, force: true }); }
