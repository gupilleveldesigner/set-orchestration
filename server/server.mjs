#!/usr/bin/env node
// board-launcher
// 오케스트레이션 보드(아티팩트)의 "맡기기" 버튼이 부르는 로컬 MCP 서버.
// 도구는 셋이다: open_in_claude_app(바로 열기), post_to_inbox(총괄 세션 우편함), open_session_in_claude_app(담당 세션 열기)
//   보드가 보낸 지시문으로 Claude 앱 링크(claude://code/new?q=<지시문>&folder=<프로젝트 폴더>)를 만들어
//   OS에 열어 달라고 넘긴다. Claude 데스크톱 앱 안에 새 Code 세션이 열리고 입력창에 지시문이 채워진다.
//   콘솔 창은 띄우지 않는다(Windows에서는 PowerShell을 숨긴 채로 Start-Process만 한다).
//   보드 화면 안에서는 claude:// 링크가 막혀 있어서 이 서버를 거친다.
// 의존성 없음(Node 내장 모듈만). MCP stdio(줄 단위 JSON-RPC)를 직접 처리한다.
// 시험용: BOARD_LAUNCHER_DRYRUN=1 이면 링크를 열지 않고 만든 링크만 돌려준다.
// 환경 변수(전부 선택): LAUNCHER_NAME(서버 이름, 기본 board-launcher),
//   BOARD_DEFAULT_FOLDER(project 없이 부르는 옛 보드가 쓸 폴더. 없으면 project가 필수다), BOARD_REGISTRY, BOARD_INBOX

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, appendFileSync, renameSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';

const DEFAULT_FOLDER = process.env.BOARD_DEFAULT_FOLDER || '';
const OUT_DIR = join(homedir(), '.claude', 'board-handoffs');
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const Q_MAX = 13500;   // 앱은 q를 약 14,000자에서 자른다
const URL_MAX = 30000; // 앱에 넘어가는 명령줄 한도(32,767자) 안쪽
const DRYRUN = process.env.BOARD_LAUNCHER_DRYRUN === '1' || process.env.NEO_LAUNCHER_DRYRUN === '1'; // 뒤쪽은 옛 이름
const LOG = join(OUT_DIR, 'launcher.log');
function log(obj) {
  try { mkdirSync(OUT_DIR, { recursive: true }); appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...obj }) + '\n', 'utf8'); } catch {}
}

// 보드는 project(등록부의 프로젝트 id)를 함께 보낸다.
// 폴더는 등록부(/set-orchestration이 쓴다)에서만 가져온다: 보드 페이지가 임의 폴더에 세션을 열지 못하게 하는 경계.
const REGISTRY = process.env.BOARD_REGISTRY || join(homedir(), '.claude', 'board-projects.json');
// BOARD_DEFAULT_FOLDER가 없으면 project가 필수다. 있으면 project 없는 호출을 그 폴더와 공용 우편함(new/)으로 받는다.
const GENERIC = !DEFAULT_FOLDER;
const LEGACY = GENERIC ? '' : ' project가 없으면 기본 폴더로 동작한다.';
const PROJECT_PROP = { type: 'string', description: '프로젝트 id (등록부에 있는 것만).' + LEGACY };
function resolveProject(project) {
  if (project === undefined || project === null || project === '') {
    if (GENERIC) throw new Error('project가 필요합니다.');
    return null;
  }
  // new·done은 기존 우편함 폴더 이름이라 프로젝트 id로 쓰지 못한다.
  if (!ID_RE.test(String(project)) || project === 'new' || project === 'done') throw new Error('project 형식이 올바르지 않습니다.');
  let reg;
  try { reg = JSON.parse(readFileSync(REGISTRY, 'utf8').replace(/^﻿/, '')); }
  catch { throw new Error('프로젝트 등록부를 읽지 못했습니다(' + REGISTRY + '). 그 프로젝트 폴더에서 /set-orchestration을 다시 실행해 주세요.'); }
  const p = reg && reg.projects && Object.hasOwn(reg.projects, project) ? reg.projects[project] : null;
  if (!p || typeof p.folder !== 'string' || !p.folder.trim()) throw new Error('등록되지 않은 프로젝트입니다: ' + project);
  return { id: project, folder: p.folder };
}

const TOOL = {
  name: 'open_in_claude_app',
  description: '보드 카드 지시문으로 Claude 데스크톱 앱에 새 Code 세션을 연다(입력창 미리 채우기). 작업 폴더는 project의 등록된 폴더다. 콘솔 창은 띄우지 않는다.' + LEGACY,
  inputSchema: {
    type: 'object',
    properties: {
      cardId: { type: 'string', description: '보드 카드 id (영문·숫자·-·_ 64자 이내)' },
      prompt: { type: 'string', description: '입력창에 채울 지시문 (13,500자 이하)' },
      project: PROJECT_PROP
    },
    required: ['cardId', 'prompt'],
    additionalProperties: false
  },
  annotations: { readOnlyHint: false, destructiveHint: false }
};

// 우편함: 보드의 "총괄 세션에 맡기기"가 요청을 파일로 넣고, 총괄 세션의 대기 스크립트(wait-inbox.sh)가 그 파일을 집는다.
const INBOX = process.env.BOARD_INBOX || join(homedir(), '.claude', 'board-inbox');
const REQ_MAX = 60000;
const INBOX_TOOL = {
  name: 'post_to_inbox',
  description: '보드 카드 요청을 총괄 세션 우편함에 파일로 넣는다. 위치는 ~/.claude/board-inbox/<project>/new. 총괄 세션이 대기 중이면 깨어나 처리한다.' + LEGACY,
  inputSchema: {
    type: 'object',
    properties: {
      cardId: { type: 'string', description: '보드 카드 id (영문·숫자·-·_ 64자 이내)' },
      request: { type: 'string', description: '총괄 세션에 보낼 요청 (60,000자 이하)' },
      project: PROJECT_PROP
    },
    required: ['cardId', 'request'],
    additionalProperties: false
  },
  annotations: { readOnlyHint: false, destructiveHint: false }
};
function postToInbox(args) {
  const { cardId, request } = args || {};
  if (!ID_RE.test(String(cardId || ''))) throw new Error('cardId 형식이 올바르지 않습니다.');
  if (typeof request !== 'string' || !request.trim()) throw new Error('요청이 비어 있습니다.');
  if (request.length > REQ_MAX) throw new Error('요청이 너무 깁니다(' + REQ_MAX + '자 이하).');
  const p = resolveProject(args.project);
  const dir = p ? join(INBOX, p.id, 'new') : join(INBOX, 'new');
  mkdirSync(dir, { recursive: true });
  const at = new Date().toISOString();
  const name = at.replace(/[:.]/g, '-') + '-' + cardId + '.md';
  // 쓰는 도중에 대기 스크립트가 집지 않도록 임시 이름으로 쓴 뒤 바꾼다.
  const tmp = join(dir, '.' + name + '.part');
  writeFileSync(tmp, request, 'utf8');
  renameSync(tmp, join(dir, name));
  log({ inbox: name, project: p ? p.id : null, length: request.length });
  return { queued: true, at, file: name };
}
// 담당 세션 바로가기: 카드의 sessionId(local_…)로 이미 있는 세션을 앱에서 연다.
// 링크는 세션 목록 도구가 주는 claude://claude.ai/epitaxy/<id> 형식(앱이 그 세션 화면으로 바로 이동).
const SID_RE = /^local_[A-Za-z0-9-]{1,64}$/;
const SESSION_TOOL = {
  name: 'open_session_in_claude_app',
  description: '보드 카드의 담당 세션(local_… id)을 Claude 데스크톱 앱에서 연다. 새 세션을 만들지 않는다. 콘솔 창은 띄우지 않는다.',
  inputSchema: {
    type: 'object',
    properties: {
      cardId: { type: 'string', description: '보드 카드 id (영문·숫자·-·_ 64자 이내)' },
      sessionId: { type: 'string', description: '열 세션 id (local_로 시작)' }
    },
    required: ['cardId', 'sessionId'],
    additionalProperties: false
  },
  annotations: { readOnlyHint: false, destructiveHint: false }
};
function openSession(args) {
  const { cardId, sessionId } = args || {};
  if (!ID_RE.test(String(cardId || ''))) throw new Error('cardId 형식이 올바르지 않습니다.');
  if (!SID_RE.test(String(sessionId || ''))) throw new Error('sessionId 형식이 올바르지 않습니다(local_로 시작).');
  const url = 'claude://claude.ai/epitaxy/' + sessionId;
  if (DRYRUN) return { dryRun: true, url };
  launch(cardId, url);
  return { opened: true, sessionId };
}
const TOOLS = { [TOOL.name]: openLink, [INBOX_TOOL.name]: postToInbox, [SESSION_TOOL.name]: openSession };

const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
const psq = (s) => "'" + String(s).replace(/'/g, "''") + "'";

function openLink(args) {
  const { cardId, prompt } = args || {};
  if (!ID_RE.test(String(cardId || ''))) throw new Error('cardId 형식이 올바르지 않습니다.');
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('지시문이 비어 있습니다.');
  if (prompt.length > Q_MAX) throw new Error('지시문이 너무 깁니다(' + Q_MAX + '자 이하).');
  const p = resolveProject(args.project);
  const url = 'claude://code/new?q=' + encodeURIComponent(prompt) + '&folder=' + encodeURIComponent(p ? p.folder : DEFAULT_FOLDER);
  if (url.length > URL_MAX) throw new Error('링크가 너무 깁니다(' + url.length + '자). 지시문을 줄여 주세요.');
  if (DRYRUN) return { dryRun: true, url };
  return { opened: true, ...launch(cardId, url) };
}

function launch(cardId, url) {
  // Windows: 긴 링크를 명령줄 인자로 넘기면 따옴표·길이 문제가 생기므로 파일에 적고 숨긴 PowerShell이 읽어 연다.
  mkdirSync(OUT_DIR, { recursive: true });
  const at = new Date().toISOString();
  const file = join(OUT_DIR, cardId + '-' + at.replace(/[:.]/g, '-') + '.url.txt');
  writeFileSync(file, url, 'utf8');
  const script = '$u = Get-Content -Raw -Encoding UTF8 -LiteralPath ' + psq(file) + '; Start-Process $u.Trim()';
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const child = process.platform === 'win32'
    ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    // shortcut: macOS·Linux 열기는 시험하지 않았다, 그 OS에서 처음 쓸 때 확인한다
    : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  child.on('error', (e) => log({ cardId, file, error: e.message }));
  child.on('exit', (code) => log({ cardId, file, urlLength: url.length, exit: code, stderr: stderr.trim().slice(0, 500) }));
  return { at, urlLength: url.length };
}

function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  if (!method) return;
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: (params && params.protocolVersion) || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: process.env.LAUNCHER_NAME || 'board-launcher', version: '3.3.0' }
      });
    case 'ping':
      return reply(id, {});
    case 'tools/list':
      return reply(id, { tools: [TOOL, INBOX_TOOL, SESSION_TOOL] });
    case 'tools/call': {
      const name = params && params.name;
      if (!Object.hasOwn(TOOLS, name)) return reply(id, { isError: true, content: [{ type: 'text', text: '알 수 없는 도구: ' + name }] });
      try {
        const r = TOOLS[name](params.arguments);
        return reply(id, { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r });
      } catch (e) {
        return reply(id, { isError: true, content: [{ type: 'text', text: String(e && e.message || e) }] });
      }
    }
    default:
      if (isRequest && !method.startsWith('notifications/')) fail(id, -32601, 'Method not found: ' + method);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  if (Array.isArray(msg)) msg.forEach(handle); else handle(msg);
});
rl.on('close', () => setTimeout(() => process.exit(0), 3000)); // 열기 결과 기록을 남길 시간을 둔다
