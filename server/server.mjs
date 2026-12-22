#!/usr/bin/env node
// board-launcher
// Local MCP server called by the "hand off" buttons on the orchestration board (an artifact).
// Three tools: open_in_claude_app (open directly), post_to_inbox (main session inbox), open_session_in_claude_app (open the owner session)
//   Builds a Claude app link (claude://code/new?q=<brief>&folder=<project folder>) from the brief the board sends
//   and asks the OS to open it. A new Code session opens in the Claude desktop app with the brief prefilled.
//   No console window is shown (on Windows, only a hidden PowerShell runs Start-Process).
//   claude:// links are blocked inside the board page, so the board goes through this server.
// No dependencies (Node built-ins only). Handles MCP stdio (line-delimited JSON-RPC) directly.
// For testing: with BOARD_LAUNCHER_DRYRUN=1 the link is not opened; the built link is returned.
// Environment variables (all optional): LAUNCHER_NAME (server name, default board-launcher),
//   BOARD_DEFAULT_FOLDER (folder for old boards that call without project; if unset, project is required), BOARD_REGISTRY, BOARD_INBOX

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, appendFileSync, renameSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const DEFAULT_FOLDER = process.env.BOARD_DEFAULT_FOLDER || '';
const OUT_DIR = process.env.BOARD_OUT_DIR || join(homedir(), '.claude', 'board-handoffs');
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const Q_MAX = 13500;   // the app truncates q at about 14,000 chars
const URL_MAX = 30000; // stays under the command-line limit passed to the app (32,767 chars)
const DRYRUN = process.env.BOARD_LAUNCHER_DRYRUN === '1' || process.env.NEO_LAUNCHER_DRYRUN === '1'; // the latter is the old name
const LOG = join(OUT_DIR, 'launcher.log');
function log(obj) {
  try { mkdirSync(OUT_DIR, { recursive: true }); appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...obj }) + '\n', 'utf8'); } catch {}
}

// The board also sends project (the project id in the registry).
// The folder comes only from the registry (written by /set-orchestration): this keeps a board page from opening a session in an arbitrary folder.
const REGISTRY = process.env.BOARD_REGISTRY || join(homedir(), '.claude', 'board-projects.json');
// Without BOARD_DEFAULT_FOLDER, project is required. With it, calls without project go to that folder and the shared inbox (new/).
const GENERIC = !DEFAULT_FOLDER;
const LEGACY = GENERIC ? '' : ' Without project, the default folder is used.';
const PROJECT_PROP = { type: 'string', description: 'Project id (only ids in the registry).' + LEGACY };
function resolveProject(project) {
  if (project === undefined || project === null || project === '') {
    if (GENERIC) throw new Error('project is required.');
    return null;
  }
  // new and done are existing inbox folder names, so they cannot be project ids.
  if (!ID_RE.test(String(project)) || project === 'new' || project === 'done') throw new Error('Invalid project format.');
  let reg;
  try { reg = JSON.parse(readFileSync(REGISTRY, 'utf8').replace(/^﻿/, '')); }
  catch { throw new Error('Could not read the project registry (' + REGISTRY + '). Run /set-orchestration again in that project folder.'); }
  const p = reg && reg.projects && Object.hasOwn(reg.projects, project) ? reg.projects[project] : null;
  if (!p || typeof p.folder !== 'string' || !p.folder.trim()) throw new Error('Project is not registered: ' + project);
  return { id: project, folder: p.folder };
}

const TOOL = {
  name: 'open_in_claude_app',
  description: 'Opens a new Code session in the Claude desktop app with the board card brief (prefills the input box). The working folder is the registered folder of project. No console window is shown.' + LEGACY,
  inputSchema: {
    type: 'object',
    properties: {
      cardId: { type: 'string', description: 'Board card id (letters, digits, -, _; up to 64 chars)' },
      prompt: { type: 'string', description: 'Brief to prefill in the input box (13,500 chars or fewer)' },
      project: PROJECT_PROP
    },
    required: ['cardId', 'prompt'],
    additionalProperties: false
  },
  annotations: { readOnlyHint: false, destructiveHint: false }
};

// Inbox: the board's "hand off to main session" drops the request as a file, and the main session's wait script (wait-inbox.sh) picks it up.
const INBOX = process.env.BOARD_INBOX || join(homedir(), '.claude', 'board-inbox');
const REQ_MAX = 60000;
const INBOX_TOOL = {
  name: 'post_to_inbox',
  description: 'Puts a board card request into the main session inbox as a file, at ~/.claude/board-inbox/<project>/new. If the main session is waiting, it wakes up and handles it.' + LEGACY,
  inputSchema: {
    type: 'object',
    properties: {
      cardId: { type: 'string', description: 'Board card id (letters, digits, -, _; up to 64 chars)' },
      request: { type: 'string', description: 'Request to send to the main session (60,000 chars or fewer)' },
      project: PROJECT_PROP
    },
    required: ['cardId', 'request'],
    additionalProperties: false
  },
  annotations: { readOnlyHint: false, destructiveHint: false }
};
function postToInbox(args) {
  const { cardId, request } = args || {};
  if (!ID_RE.test(String(cardId || ''))) throw new Error('Invalid cardId format.');
  if (typeof request !== 'string' || !request.trim()) throw new Error('The request is empty.');
  if (request.length > REQ_MAX) throw new Error('The request is too long (' + REQ_MAX + ' chars or fewer).');
  const p = resolveProject(args.project);
  const dir = p ? join(INBOX, p.id, 'new') : join(INBOX, 'new');
  mkdirSync(dir, { recursive: true });
  const at = new Date().toISOString();
  const name = at.replace(/[:.]/g, '-') + '-' + cardId + '.md';
  // Write under a temp name, then rename, so the wait script does not pick up a half-written file.
  const tmp = join(dir, '.' + name + '.part');
  writeFileSync(tmp, request, 'utf8');
  renameSync(tmp, join(dir, name));
  log({ inbox: name, project: p ? p.id : null, length: request.length });
  return { queued: true, at, file: name };
}
// Owner session shortcut: opens an existing session in the app by the card's sessionId (local_...).
// The link uses the claude://claude.ai/epitaxy/<id> form given by the session list tool (the app goes straight to that session).
const SID_RE = /^local_[A-Za-z0-9-]{1,64}$/;
const SESSION_TOOL = {
  name: 'open_session_in_claude_app',
  description: 'Opens the board card owner session (local_... id) in the Claude desktop app. Does not create a new session. No console window is shown.',
  inputSchema: {
    type: 'object',
    properties: {
      cardId: { type: 'string', description: 'Board card id (letters, digits, -, _; up to 64 chars)' },
      sessionId: { type: 'string', description: 'Session id to open (starts with local_)' }
    },
    required: ['cardId', 'sessionId'],
    additionalProperties: false
  },
  annotations: { readOnlyHint: false, destructiveHint: false }
};
function openSession(args) {
  const { cardId, sessionId } = args || {};
  if (!ID_RE.test(String(cardId || ''))) throw new Error('Invalid cardId format.');
  if (!SID_RE.test(String(sessionId || ''))) throw new Error('Invalid sessionId format (must start with local_).');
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
  if (!ID_RE.test(String(cardId || ''))) throw new Error('Invalid cardId format.');
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('The brief is empty.');
  if (prompt.length > Q_MAX) throw new Error('The brief is too long (' + Q_MAX + ' chars or fewer).');
  const p = resolveProject(args.project);
  const url = 'claude://code/new?q=' + encodeURIComponent(prompt) + '&folder=' + encodeURIComponent(p ? p.folder : DEFAULT_FOLDER);
  if (url.length > URL_MAX) throw new Error('The link is too long (' + url.length + ' chars). Shorten the brief.');
  if (DRYRUN) return { dryRun: true, url };
  return { opened: true, ...launch(cardId, url) };
}

function launch(cardId, url) {
  // Windows: a long link as a command-line argument causes quoting and length problems, so write it to a file and let a hidden PowerShell read and open it.
  mkdirSync(OUT_DIR, { recursive: true });
  const at = new Date().toISOString();
  const file = join(OUT_DIR, cardId + '-' + at.replace(/[:.]/g, '-') + '.url.txt');
  writeFileSync(file, url, 'utf8');
  const script = '$u = Get-Content -Raw -Encoding UTF8 -LiteralPath ' + psq(file) + '; Start-Process $u.Trim()';
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const child = process.platform === 'win32'
    ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    // shortcut: opening on macOS/Linux is untested, verify on first use there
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
      if (!Object.hasOwn(TOOLS, name)) return reply(id, { isError: true, content: [{ type: 'text', text: 'Unknown tool: ' + name }] });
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

if (!process.env.BOARD_LIB) { // local-board.mjs imports postToInbox only
const onLine = (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  if (Array.isArray(msg)) msg.forEach(handle); else handle(msg);
};
// Not readline: it also splits at U+2028/U+2029, which JSON leaves unescaped inside pasted card text.
let buf = '';
process.stdin.setEncoding('utf8').on('data', (d) => { const lines = (buf + d).split('\n'); buf = lines.pop(); lines.forEach(onLine); });
process.stdin.on('end', () => { onLine(buf); setTimeout(() => process.exit(0), 3000); }); // leave time to log the open result
}
export { postToInbox };
