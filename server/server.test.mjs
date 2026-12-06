// 자가 검사: node server.test.mjs
// 실제 링크를 열지 않고(DRYRUN) 임시 등록부·임시 우편함으로 기존 호출과 project 호출을 확인한다.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const tmp = mkdtempSync(join(tmpdir(), 'board-launcher-'));
const registry = join(tmp, 'board-projects.json');
const inbox = join(tmp, 'inbox');
const VAULT = join(tmp, '기본 폴더'); // BOARD_DEFAULT_FOLDER로 넘기는 값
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

// 1) 정상 등록부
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
assert.ok(r[0].structuredContent.url.endsWith('&folder=' + encodeURIComponent(VAULT)), '기존 호출은 기본 폴더');
assert.ok(r[1].structuredContent.url.endsWith('&folder=' + encodeURIComponent(FOLDER)), 'project 호출은 등록된 폴더');
assert.equal(r[2].isError, true, '미등록 프로젝트 거절');
assert.equal(r[3].isError, true, '경로 문자가 든 id 거절');
assert.equal(r[4].isError, true, '예약된 id(new) 거절');
assert.equal(readdirSync(join(inbox, 'new')).length, 1, '기존 우편함에 1건');
assert.equal(readdirSync(join(inbox, 'demo', 'new')).length, 1, '프로젝트 우편함에 1건');
assert.equal(r[7].isError, true, '미등록 프로젝트 우편함 거절');
assert.ok(!existsSync(join(inbox, 'nope')), '거절된 프로젝트는 폴더를 만들지 않는다');

// 1-2) 기본 폴더가 없는 서버(새로 설치한 상태): project 없는 호출은 거절
r = await call([
  ['post_to_inbox', { cardId: 'c-9', request: 'no project' }],
  ['open_in_claude_app', { cardId: 'c-9', prompt: 'hi' }],
  ['post_to_inbox', { cardId: 'c-9', request: 'proj', project: 'demo' }]
], { BOARD_DEFAULT_FOLDER: '' });
assert.equal(r[0].isError, true, '범용: project 없는 우편함 거절');
assert.equal(r[1].isError, true, '범용: project 없는 열기 거절');
assert.equal(r[2].structuredContent.queued, true, '범용: project 호출 동작');
assert.equal(readdirSync(join(inbox, 'new')).length, 1, '범용: 기존 우편함에 늘지 않음');

// 2) 깨진 등록부: 기존 호출은 그대로, project 호출만 거절
writeFileSync(registry, '{ broken', 'utf8');
r = await call([
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi' }],
  ['open_in_claude_app', { cardId: 'c-1', prompt: 'hi', project: 'demo' }],
  ['post_to_inbox', { cardId: 'c-2', request: 'legacy' }]
]);
assert.ok(r[0].structuredContent.url.includes(encodeURIComponent(VAULT)), '깨진 등록부에서도 기존 호출 동작');
assert.equal(r[1].isError, true, '깨진 등록부에서 project 호출 거절');
assert.equal(r[2].structuredContent.queued, true, '깨진 등록부에서도 기존 우편함 동작');

console.log('OK: 18 checks');
