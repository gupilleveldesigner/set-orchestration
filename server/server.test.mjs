// Self-check: node server.test.mjs
// Without opening real links (DRYRUN), checks legacy and project calls with a temp registry and temp inbox.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const tmp = mkdtempSync(join(tmpdir(), 'board-launcher-'));
const registry = join(tmp, 'board-projects.json');
const inbox = join(tmp, 'inbox');
const VAULT = join(tmp, '기본 폴더'); // value passed as BOARD_DEFAULT_FOLDER
const FOLDER = 'E:\\Some Project\\한글 폴더';

function call(calls, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'server.mjs')], {
      env: { ...process.env, LAUNCHER_NAME: '', NEO_LAUNCHER_DRYRUN: '', BOARD_LAUNCHER_DRYRUN: '1', BOARD_DEFAULT_FOLDER: VAULT, BOARD_REGISTRY: registry, BOARD_INBOX: inbox, USERPROFILE: tmp, HOME: tmp, ...extraEnv }
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', reject);
    child.on('exit', () => resolve(out.trim().split('\n').map((l) => JSON.parse(l).result)));
    calls.forEach(([name, args], i) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params: { name, arguments: args } }) + '\n'));
    child.stdin.end();
  });
}

// 1) Valid registry
writeFileSync(registry, '\uFEFF' + JSON.stringify({ schema: 1, projects: { demo: { name: 'Demo', folder: FOLDER } } }), 'utf8');
let r = await call([
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi' }],
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi', project: 'demo' }],
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi', project: 'nope' }],
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi', project: '../x' }],
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi', project: 'new' }],
  ['post_to_inbox', { cardId: 'c-1', request: 'legacy' }],
  ['post_to_inbox', { cardId: 'c-1', request: 'proj', project: 'demo' }],
  ['post_to_inbox', { cardId: 'c-1', request: 'proj', project: 'nope' }]
]);
assert.ok(r[0].structuredContent.url.endsWith('&folder=' + encodeURIComponent(VAULT)), 'legacy call uses the default folder');
assert.ok(r[1].structuredContent.url.endsWith('&folder=' + encodeURIComponent(FOLDER)), 'project call uses the registered folder');
assert.equal(r[2].isError, true, 'unregistered project rejected');
assert.equal(r[3].isError, true, 'id with path characters rejected');
assert.equal(r[4].isError, true, 'reserved id (new) rejected');
assert.equal(readdirSync(join(inbox, 'new')).length, 1, '1 file in the legacy inbox');
assert.equal(readdirSync(join(inbox, 'demo', 'new')).length, 1, '1 file in the project inbox');
assert.equal(r[7].isError, true, 'inbox post for unregistered project rejected');
assert.ok(!existsSync(join(inbox, 'nope')), 'a rejected project creates no folder');

// 1-2) Server without a default folder (fresh install): calls without project are rejected
r = await call([
  ['post_to_inbox', { cardId: 'c-9', request: 'no project' }],
  ['open_in_claude_app', { cardId: 'c-9', prompt: 'hi' }],
  ['post_to_inbox', { cardId: 'c-9', request: 'pasted\u2028text', project: 'demo' }]
], { BOARD_DEFAULT_FOLDER: '' });
assert.equal(r[0].isError, true, 'generic: inbox post without project rejected');
assert.equal(r[1].isError, true, 'generic: open without project rejected');
assert.equal(r[2].structuredContent.queued, true, 'generic: project call works');
assert.equal(readdirSync(join(inbox, 'new')).length, 1, 'generic: legacy inbox count unchanged');

// 2) Broken registry: legacy calls still work, only project calls are rejected
writeFileSync(registry, '{ broken', 'utf8');
r = await call([
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi' }],
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi', project: 'demo' }],
  ['post_to_inbox', { cardId: 'c-2', request: 'legacy' }]
]);
assert.ok(r[0].structuredContent.url.includes(encodeURIComponent(VAULT)), 'legacy call works with a broken registry');
assert.equal(r[1].isError, true, 'project call rejected with a broken registry');
assert.equal(r[2].structuredContent.queued, true, 'legacy inbox works with a broken registry');

console.log('OK: 18 checks');
