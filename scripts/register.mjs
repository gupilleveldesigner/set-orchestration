#!/usr/bin/env node
// 프로젝트 폴더를 보드 등록부(~/.claude/board-projects.json)에 등록하고 우편함 폴더를 만든다.
// 사용: node register.mjs <프로젝트 폴더 절대경로> [--id <id>] [--name <이름>] [--board-url <보드 주소>]
// 결과(JSON 한 줄): { id, name, folder, inbox, boardUrl, created }
// 삭제: node register.mjs --remove <id>  — 등록부에서 그 항목만 뺀다. 결과: { id, folder, removed }
// 몇 번 실행해도 결과가 같다. 이미 등록된 폴더는 기존 항목을 그대로 돌려준다.
// 등록부가 깨져 있으면 덮어쓰지 않고 멈춘다(다른 프로젝트 항목을 잃지 않게).
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { homedir } from 'node:os';

const REGISTRY = process.env.BOARD_REGISTRY || join(homedir(), '.claude', 'board-projects.json');
const INBOX = process.env.BOARD_INBOX || join(homedir(), '.claude', 'board-inbox');
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/; // 런처 서버(server.mjs)의 ID_RE와 같아야 한다
const die = (msg) => { console.error(msg); process.exit(1); };

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const folderArg = args[0] && !args[0].startsWith('--') ? args[0] : null;
const norm = (p) => resolve(p).replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();

let reg = { schema: 1, boardUrl: '', projects: {} };
if (existsSync(REGISTRY)) {
  try { reg = JSON.parse(readFileSync(REGISTRY, 'utf8').replace(/^﻿/, '')); }
  catch { die('등록부를 읽지 못했습니다(JSON 오류): ' + REGISTRY + '. 고친 뒤 다시 실행해 주세요. 덮어쓰지 않았습니다.'); }
  if (!reg || typeof reg !== 'object') die('등록부 형식이 올바르지 않습니다: ' + REGISTRY);
  if (!reg.projects || typeof reg.projects !== 'object') reg.projects = {};
}
const save = () => {
  // 쓰는 도중에 런처 서버가 반쯤 쓴 파일을 읽지 않도록 임시 이름으로 쓴 뒤 바꾼다.
  const tmp = REGISTRY + '.tmp';
  writeFileSync(tmp, JSON.stringify(reg, null, 2) + '\n', 'utf8');
  renameSync(tmp, REGISTRY);
};

// 프로젝트 삭제: 등록부 항목만 뺀다. 우편함 폴더와 프로젝트 폴더는 건드리지 않는다.
if (args[0] === '--remove') {
  const rid = args[1];
  if (!rid || !Object.prototype.hasOwnProperty.call(reg.projects, rid)) die('등록부에 없는 프로젝트 id입니다: ' + (rid || '(없음)'));
  const removedFolder = (reg.projects[rid] && reg.projects[rid].folder) || '';
  delete reg.projects[rid];
  save();
  console.log(JSON.stringify({ id: rid, folder: removedFolder, removed: true }));
  process.exit(0);
}

if (!folderArg) die('사용: node register.mjs <프로젝트 폴더 절대경로> [--id <id>] [--name <이름>] [--board-url <보드 주소>]');
const folder = resolve(folderArg);
if (!existsSync(folder)) die('폴더가 없습니다: ' + folder);

let id = Object.keys(reg.projects).find((k) => reg.projects[k] && norm(reg.projects[k].folder || '') === norm(folder));
let created = false;
if (!id) {
  const reserved = (x) => x === 'new' || x === 'done'; // 기존 우편함 폴더 이름
  id = opt('--id') || basename(folder).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  if (!ID_RE.test(id) || reserved(id)) die('폴더 이름으로 프로젝트 id를 만들지 못했습니다. --id <영문·숫자·하이픈>로 지정해 주세요.');
  if (opt('--id') && reg.projects[id]) die('이미 다른 폴더가 쓰는 id입니다: ' + id + ' (' + reg.projects[id].folder + ')');
  for (let n = 2; reg.projects[id]; n++) id = id.replace(/-\d+$/, '') + '-' + n;
  reg.projects[id] = { name: opt('--name') || basename(folder), folder };
  if (!reg.schema) reg.schema = 1;
  created = true;
}
// 보드를 처음 게시한 뒤 그 주소를 등록부에 적는다(references/board-setup.md의 "처음 설치").
const boardUrl = opt('--board-url');
if (boardUrl !== undefined && !String(boardUrl).startsWith('https://claude.ai/')) die('보드 주소는 https://claude.ai/ 로 시작해야 합니다.');
const urlChanged = boardUrl !== undefined && reg.boardUrl !== boardUrl;
if (urlChanged) reg.boardUrl = boardUrl;
if (created || urlChanged) save();
const inbox = join(INBOX, id);
mkdirSync(join(inbox, 'new'), { recursive: true });
mkdirSync(join(inbox, 'done'), { recursive: true });
console.log(JSON.stringify({ id, name: reg.projects[id].name || id, folder: reg.projects[id].folder, inbox: inbox.replace(/\\/g, '/'), boardUrl: reg.boardUrl || '', created }));
