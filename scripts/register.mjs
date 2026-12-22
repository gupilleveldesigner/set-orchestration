#!/usr/bin/env node
// Registers a project folder in the board registry (~/.claude/board-projects.json) and creates its inbox folder.
// Usage: node register.mjs <absolute project folder path> [--id <id>] [--name <name>] [--board-url <board URL>]
// Result (one JSON line): { id, name, folder, inbox, boardUrl, created }
// Remove: node register.mjs --remove <id>  - drops only that entry from the registry. Result: { id, folder, removed }
// Idempotent. An already registered folder returns its existing entry unchanged.
// If the registry is corrupt, it stops without overwriting (so other project entries are not lost).
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { homedir } from 'node:os';

const REGISTRY = process.env.BOARD_REGISTRY || join(homedir(), '.claude', 'board-projects.json');
const INBOX = process.env.BOARD_INBOX || join(homedir(), '.claude', 'board-inbox');
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/; // must match ID_RE in the launcher server (server.mjs)
const die = (msg) => { console.error(msg); process.exit(1); };

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const folderArg = args[0] && !args[0].startsWith('--') ? args[0] : null;
const norm = (p) => resolve(p).replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();

let reg = { schema: 1, boardUrl: '', projects: {} };
if (existsSync(REGISTRY)) {
  try { reg = JSON.parse(readFileSync(REGISTRY, 'utf8').replace(/^﻿/, '')); }
  catch (e) { die('Could not read the registry ' + REGISTRY + ' (' + e.message + '). Fix it and run again. It was not overwritten.'); }
  if (!reg || typeof reg !== 'object') die('Invalid registry format: ' + REGISTRY);
  if (!reg.projects || typeof reg.projects !== 'object') reg.projects = {};
}
const save = () => {
  // Write under a temp name, then rename, so the launcher server never reads a half-written file.
  const tmp = REGISTRY + '.tmp';
  writeFileSync(tmp, JSON.stringify(reg, null, 2) + '\n', 'utf8');
  renameSync(tmp, REGISTRY);
};

// Project removal: drops only the registry entry. The inbox folder and project folder are left alone.
if (args[0] === '--remove') {
  const rid = args[1];
  if (!rid || !Object.prototype.hasOwnProperty.call(reg.projects, rid)) die('Project id is not in the registry: ' + (rid || '(none)'));
  const removedFolder = (reg.projects[rid] && reg.projects[rid].folder) || '';
  delete reg.projects[rid];
  save();
  console.log(JSON.stringify({ id: rid, folder: removedFolder, removed: true }));
  process.exit(0);
}

if (!folderArg) die('Usage: node register.mjs <absolute project folder path> [--id <id>] [--name <name>] [--board-url <board URL>]');
const folder = resolve(folderArg);
if (!existsSync(folder)) die('Folder does not exist: ' + folder);

let id = Object.keys(reg.projects).find((k) => reg.projects[k] && norm(reg.projects[k].folder || '') === norm(folder));
let created = false;
if (!id) {
  const reserved = (x) => x === 'new' || x === 'done'; // existing inbox folder names
  id = opt('--id') || basename(folder).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  if (!ID_RE.test(id) || reserved(id)) die('Could not derive a project id from the folder name. Specify one with --id <letters, digits, hyphens>.');
  if (opt('--id') && reg.projects[id]) die('This id is already used by another folder: ' + id + ' (' + reg.projects[id].folder + ')');
  for (let n = 2; reg.projects[id]; n++) id = id.replace(/-\d+$/, '') + '-' + n;
  reg.projects[id] = { name: opt('--name') || basename(folder), folder };
  if (!reg.schema) reg.schema = 1;
  created = true;
}
// After the board is first published, record its URL in the registry (references/board-setup.md, "First install").
const boardUrl = opt('--board-url');
if (boardUrl !== undefined && !/^(https:\/\/claude\.ai\/|http:\/\/127\.0\.0\.1:\d+\/)/.test(boardUrl)) die('The board URL must start with https://claude.ai/ (or be a local board, http://127.0.0.1:<port>/).');
const urlChanged = boardUrl !== undefined && reg.boardUrl !== boardUrl;
if (urlChanged) reg.boardUrl = boardUrl;
if (created || urlChanged) save();
const inbox = join(INBOX, id);
mkdirSync(join(inbox, 'new'), { recursive: true });
mkdirSync(join(inbox, 'done'), { recursive: true });
console.log(JSON.stringify({ id, name: reg.projects[id].name || id, folder: reg.projects[id].folder, inbox: inbox.replace(/\\/g, '/'), boardUrl: reg.boardUrl || '', created }));
