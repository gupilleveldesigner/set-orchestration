#!/usr/bin/env node
// Local board for agents without Claude artifacts (Codex, Gemini/Antigravity). See references/other-agents.md.
// Serves the same assets/board.html on 127.0.0.1 and keeps the cards in one JSON file. Node built-ins only.
//   start | stop                       start the board server in the background (prints the address) / stop it
//   register <folder> [--id] [--name]  register a project folder and create its project doc
//   list <cards|sessions|projects> [project id]      get <collection/id>
//   set|update <collection/id> <data.json>           delete <collection/id>
//   check [project id]                 list misfiled cards (project, title, lane, group, owner) and missing project lists; exit code 1 if any
//   image <picture file>               store a picture and print the value for a card's review images
//   wait <project id>                  block until a board request arrives, print the file paths, exit
//   ack <project id> <file name ...>   move handled requests to done/
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync, copyFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT = resolve(SELF, '../..');
const HOME = process.env.BOARD_HOME = resolve(process.env.BOARD_HOME || join(homedir(), '.agents', 'orchestration-board'));
const PORT = Number(process.env.BOARD_PORT) || 17843;
const URL_ = `http://127.0.0.1:${PORT}`;
const DB = join(HOME, 'db.json'), BLOBS = join(HOME, 'images');
// Kept apart from the Claude board's registry and inbox so neither board receives the other's requests.
Object.assign(process.env, { BOARD_REGISTRY: join(HOME, 'projects.json'), BOARD_INBOX: join(HOME, 'inbox'), BOARD_OUT_DIR: join(HOME, 'log'), BOARD_LIB: '1' });

const COLLS = ['cards', 'sessions', 'projects'];
const ID_RE = /^(?!__)[A-Za-z0-9_-]{1,64}$/;
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const die = (m) => { console.error(m); process.exit(1); };
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const splitPath = (p) => {
  const [c, id, more] = String(p).split('/');
  if (!COLLS.includes(c) || !ID_RE.test(id || '') || more !== undefined) throw new Error('Path must be cards/<id>, sessions/<id> or projects/<id>.');
  return [c, id];
};
// Raise this when the running server must be replaced by newer code: `start` restarts a server that reports a lower number.
const REV = 1;
const LANES = ['todo', 'doing', 'decide', 'done'];
// What is wrong with a card's filing fields. The board page (oddItems in assets/board.html) shows such cards as "Misfiled cards".
// With old, only fields whose value changes are checked, so a card that is already misfiled can still be edited and repaired.
const cardProblems = (projects, card, old) => {
  const bad = [], changed = (k) => !old || card[k] !== old[k];
  const p = typeof card.project === 'string' && Object.hasOwn(projects, card.project) ? projects[card.project] : null;
  if (changed('project') && !p) bad.push(`project ${card.project ? JSON.stringify(card.project) + ' is not registered' : 'is missing'} (registered: ${Object.keys(projects).join(', ') || 'none'})`);
  if (changed('title') && (typeof card.title !== 'string' || !card.title.trim())) bad.push('title is missing');
  if (changed('lane') && !LANES.includes(card.lane)) bad.push(`lane ${card.lane ? JSON.stringify(card.lane) + ' is unknown' : 'is missing'} (allowed: ${LANES.join(', ')})`);
  // Another project has other lists. A card adopted from no project is let through: the board page sends only the project.
  const moved = old && changed('project') && typeof old.project === 'string' && Object.hasOwn(projects, old.project);
  for (const [k, list] of [['group', p?.groups], ['owner', p?.owners]])
    if ((changed(k) || moved) && card[k] && Array.isArray(list) && list.length && !list.map(String).includes(card[k])) bad.push(`${k} ${JSON.stringify(card[k])} is not in ${k}s of projects/${card.project} (allowed: ${list.join(', ')})`);
  return bad;
};
const misfiled = (db, project) => [
  // Without these lists group and owner cannot be checked, so a wrong value would pass unnoticed.
  ...Object.entries(db.projects).filter(([id]) => !project || id === project).map(([id, p]) => ({ id: 'projects/' + id, title: p?.name,
    problems: ['groups', 'owners'].filter((k) => !Array.isArray(p?.[k]) || !p[k].length).map((k) => k + ' list is missing') })),
  ...Object.entries(db.cards).map(([id, c]) => [id, c || {}])
    .filter(([, c]) => !project || c.project === project || typeof c.project !== 'string' || !Object.hasOwn(db.projects, c.project))
    .map(([id, c]) => ({ id: 'cards/' + id, title: c.title, problems: cardProblems(db.projects, c) }))
].filter((c) => c.problems.length);

/* ---------- decide cards ---------- */
// The user decides from the card alone. Same rule as the hook in SKILL.md and hasMaterial in assets/board.html.
function hasMaterial(c) {
  if (c.route && c.route.wait === true) return true;
  if (Array.isArray(c.reviewImages) && c.reviewImages.some((x) => /^(\/_blob\/)?[0-9a-f]{32}(?![^])|^data:image\/(png|jpeg|gif|webp|svg\+xml)[^,]*,./i.test(String((x && (x.asset || x.src)) || x).trim()))) return true;
  const s = (v) => (typeof v === 'string' ? v.trim() : '');
  const body = s(c.review) || (s(c.decidedAt) ? '' : s(c.detail));
  const links = [
    /\[[^\]\n]*\](\([^)\n]*\)|\[[^\]\n]*\])/g, /<a\s[^>]*>[^<]*<\/a>/gi, /[a-z]+:\/\/[!-~]+/gi,
    /([\x22\x27\x60])([a-z]:|[~.]{0,2})[\\/][^\x22\x27\x60\n]*\1/gi,
    /(?<![\p{L}\p{N}_])([a-z]:|[~.]{1,2})?[\\/][\p{L}\p{N}_.][\p{L}\p{N}_.\\/-]*/giu,
    /([\p{L}\p{N}_.-]+[\\/])*[\p{L}\p{N}_()-]+\.[a-z][a-z0-9]{1,4}(?![a-z0-9])/giu,
    /[\p{L}\p{N}_.-]+([\\/][\p{L}\p{N}_.-]+){2,}/gu
  ];
  let n = 0;
  for (const ch of links.reduce((t, re) => t.replace(re, ' '), body.slice(0, 4000))) if (/[\p{L}\p{N}]/u.test(ch)) n += ch > '\u2e80' ? 2 : 1;
  return n >= 80;
}
const checkDecide = async (op, path, data) => {
  const [c, id] = splitPath(path);
  if (c !== 'cards' || !['lane', 'note', 'detail', 'review', 'reviewImages', 'options', 'questions', 'route'].some((k) => k in data)) return;
  const db = await api('/api/db'), old = op === 'update' && Object.hasOwn(db[c], id) ? db[c][id] : {};
  const card = { ...old, ...data };
  if (card.lane === 'decide' && !hasMaterial(card)) throw new Error('Not saved. A card in the decide lane must carry the material itself: the user decides from the card alone and must not have to open a link, a file or another session. Put the content in review (what it is, the actual text, numbers or differences to judge, and what each choice leads to; for a short question, detail is enough, but it does not count while decidedAt is set: remove decidedAt when asking again), or upload pictures with the image command of local-board.mjs and list them in reviewImages. For a screen, design or other visual, a picture is needed. Links and paths do not count; put them in sources as extras. See Material on the card in references/board.md.');
};

/* ---------- server ---------- */
const SHIM = `(() => {
  const subs = []; let db = null;
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
  };
  const docs = (c) => ({ metadata: { fromCache: false }, docs: Object.entries(db[c]).map(([id, d]) => ({ id, data: () => d })) });
  const es = new EventSource('/api/events');
  es.onmessage = (e) => { db = JSON.parse(e.data); subs.forEach((s) => s.cb(docs(s.c))); };
  es.onerror = () => subs.forEach((s) => s.err && s.err());
  const store = { collection: (c) => ({
    onSnapshot: (cb, err) => { subs.push({ c, cb, err }); if (db) cb(docs(c)); },
    doc: (id = crypto.randomUUID()) => {
      const w = (op) => (data) => post('/api/db', { op, path: c + '/' + id, data });
      return { id, set: w('set'), update: w('update'), delete: w('delete') };
    } }) };
  const mcp = {
    listTools: async (server) => ({ servers: [{ server, tools: [{ name: 'post_to_inbox', description: 'project' }] }] }),
    callTool: async (_, name, args) => ({ structuredContent: await post('/api/inbox', args) }) };
  const caps = { db: store, mcp, user: { can: () => true } };
  window.BOARD_LOCAL = ${JSON.stringify(`node "${SELF.replace(/\\/g, '/')}"`)};
  window.claude = { use: async (n) => caps[n] || null };
})();`;
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0}[hidden]{display:none!important}</style><script src="/shim.js"></script></head><body>';

async function serve() {
  mkdirSync(BLOBS, { recursive: true });
  const { postToInbox } = await import('./server.mjs');
  let db = { cards: {}, sessions: {}, projects: {} };
  // Read again before each use: a second server on another BOARD_PORT may have saved cards to the same file.
  const load = () => {
    if (existsSync(DB)) try { db = { ...db, ...readJson(DB) }; } catch (e) { throw new Error('Could not read ' + DB + ' (' + e.message + '). Fix it and try again. It was not overwritten.'); }
    return db;
  };
  load();
  const live = new Set();
  const event = () => 'data: ' + JSON.stringify(db) + '\n\n';
  const write = ({ op, path, data }) => {
    load();
    const [c, id] = splitPath(path), old = Object.hasOwn(db[c], id) ? db[c][id] : null;
    if (op !== 'set' && !old) throw new Error('No such doc: ' + path);
    if (op !== 'delete' && (!data || typeof data !== 'object' || Array.isArray(data))) throw new Error('Data must be a JSON object.');
    const next = { ...db, [c]: { ...db[c] } };
    if (op === 'delete') delete next[c][id];
    // {"__delete__": true} as a value removes that field, as on the Claude board (references/board.md).
    else if (op === 'set' || op === 'update') next[c][id] = Object.fromEntries(Object.entries(op === 'set' ? data : { ...old, ...data }).filter(([, v]) => v?.__delete__ !== true));
    else throw new Error('Unknown op.');
    if (c === 'cards' && op !== 'delete') {
      const bad = cardProblems(db.projects, next.cards[id], op === 'update' ? old : null);
      if (bad.length) throw new Error(`Not saved: ${path}: ${bad.join('; ')}.`);
    }
    // shortcut: the whole file is rewritten and resent on every change, move to per-doc files past a few thousand cards.
    writeFileSync(`${DB}.${process.pid}.tmp`, JSON.stringify(next, null, 1), 'utf8');
    renameSync(`${DB}.${process.pid}.tmp`, DB);
    db = next;
    for (const r of live) r.write(event());
    return { ok: true };
  };
  const server = createServer(async (req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' }); res.end(body); };
    const json = (code, o) => send(code, 'application/json; charset=utf-8', JSON.stringify(o));
    try {
      // Other websites open in the same browser must not reach the board: Host stops DNS rebinding, Origin stops cross-site posts.
      const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
      if (!hosts.includes(req.headers.host)) return json(403, { error: 'Bad host.' });
      const path = new URL(req.url, URL_).pathname;
      if (req.method === 'POST') {
        const o = req.headers.origin;
        if ((o && !hosts.includes(o.replace(/^http:\/\//, ''))) || !/^application\/json/.test(req.headers['content-type'] || '')) return json(403, { error: 'Bad origin.' });
        const parts = []; let size = 0;
        for await (const b of req) { size += b.length; if (size > 4e6) return json(413, { error: 'Too large.' }); parts.push(b); }
        const body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
        if (path === '/api/db') return json(200, write(body));
        if (path === '/api/inbox') return json(200, postToInbox(body));
        if (path === '/api/stop') { json(200, { ok: true }); return setTimeout(() => process.exit(0), 100); }
        return json(404, { error: 'Not found.' });
      }
      if (path === '/') return send(200, 'text/html; charset=utf-8', PAGE + readFileSync(join(ROOT, 'assets/board.html'), 'utf8') + '</body></html>');
      if (path === '/shim.js') return send(200, 'text/javascript; charset=utf-8', SHIM);
      if (path === '/api/ping') return json(200, { board: 'set-orchestration', home: HOME, rev: REV });
      if (path === '/api/db') return json(200, load());
      if (path === '/api/events') {
        load();
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        res.write(event()); live.add(res); return req.on('close', () => live.delete(res));
      }
      let m = /^\/lang\/([a-z-]+\.json)$/i.exec(path);
      if (m && existsSync(join(ROOT, 'assets/lang', m[1]))) return send(200, 'application/json; charset=utf-8', readFileSync(join(ROOT, 'assets/lang', m[1])));
      m = /^\/_blob\/([0-9a-f]{32})$/.exec(path);
      const img = m && readdirSync(BLOBS).find((f) => f.startsWith(m[1]));
      if (img) { res.setHeader('content-security-policy', "script-src 'none'"); return send(200, TYPES[extname(img)], readFileSync(join(BLOBS, img))); }
      json(404, { error: 'Not found.' });
    } catch (e) { json(400, { error: e.message }); }
  });
  server.on('error', (e) => die(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Set BOARD_PORT to another number.` : e.message));
  server.listen(PORT, '127.0.0.1', () => console.log(URL_));
}

/* ---------- commands ---------- */
const api = async (path, body) => {
  let r;
  try { r = await fetch(URL_ + path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error(`The board server is not running at ${URL_}. Run: node "${SELF}" start`); }
  const j = await r.json().catch(() => ({ error: 'Another program answers on this port. Set BOARD_PORT.' }));
  if (!r.ok || j.error) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const box = (id) => { if (!ID_RE.test(id || '')) die('Give the project id.'); return join(HOME, 'inbox', id); };
const waiting = (id) => { const d = join(box(id), 'new'); if (!existsSync(d)) die('Project is not registered: ' + id); return readdirSync(d).filter((f) => f.endsWith('.md') && !f.startsWith('.')).sort().map((f) => join(d, f)); };

async function start() {
  const ping = () => api('/api/ping').then((p) => (p.board === 'set-orchestration' && p.home === HOME ? p : null), () => null);
  const up = async () => ((await ping())?.rev || 0) >= REV;
  if (!(await up())) {
    // A server started before an update keeps the old code, without the newer checks.
    if (await ping()) { await api('/api/stop', {}); for (let i = 0; i < 25 && (await ping()); i++) await sleep(200); }
    spawn(process.execPath, [SELF, 'serve'], { cwd: homedir(), detached: true, stdio: 'ignore', windowsHide: true }).unref();
    for (let i = 0; i < 25 && !(await up()); i++) await sleep(200);
    if (!(await up())) die(`The board server did not start. See why with: node "${SELF}" serve`);
  }
  console.log(URL_);
}

const [cmd, a, ...rest] = process.argv.slice(2);
const out = (o) => console.log(JSON.stringify(o, null, 1));
try {
  if (cmd === 'serve') await serve();
  else if (cmd === 'start') await start();
  else if (cmd === 'stop') out(await api('/api/stop', {}));
  else if (cmd === 'register') {
    mkdirSync(HOME, { recursive: true });
    const p = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'scripts/register.mjs'), a || '', ...rest, '--board-url', URL_ + '/'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
    const db = await api('/api/db');
    if (!Object.hasOwn(db.projects, p.id)) await api('/api/db', { op: 'set', path: 'projects/' + p.id, data: { name: p.name, folder: p.folder, boardUrl: p.boardUrl } });
    out(p);
  } else if (cmd === 'list') {
    if (!COLLS.includes(a)) die('Give cards, sessions or projects.');
    const db = await api('/api/db');
    out(Object.entries(db[a]).map(([id, d]) => ({ id, ...d })).filter((d) => !rest[0] || d.project === rest[0]));
    // A card without a project is left out of a project's list, so say that it exists.
    const n = a === 'cards' ? misfiled(db, rest[0]).length : 0;
    if (n) console.error(`${n} filing problems (misfiled cards or missing project lists). List them with: check ${rest[0] || ''}`.trim());
  } else if (cmd === 'check') {
    const db = await api('/api/db');
    if (a && !Object.hasOwn(db.projects, a)) die('Project is not registered: ' + a);
    const bad = misfiled(db, a);
    out(bad);
    if (bad.length) process.exitCode = 1;
  } else if (cmd === 'get') {
    const [c, id] = splitPath(a), db = await api('/api/db');
    if (!Object.hasOwn(db[c], id)) die('No such doc: ' + a);
    out(db[c][id]);
  } else if (cmd === 'set' || cmd === 'update') {
    const data = readJson(rest[0] || die('Give a JSON file with the fields.'));
    if (data && typeof data === 'object') await checkDecide(cmd, a, data);
    out(await api('/api/db', { op: cmd, path: a, data }));
  }
  else if (cmd === 'delete') out(await api('/api/db', { op: 'delete', path: a }));
  else if (cmd === 'image') {
    const ext = extname(a || '').toLowerCase();
    if (!TYPES[ext]) die('Give a png, jpg, gif, webp or svg file.');
    const id = createHash('md5').update(readFileSync(a)).digest('hex');
    mkdirSync(BLOBS, { recursive: true }); copyFileSync(a, join(BLOBS, id + ext));
    console.log('/_blob/' + id);
  } else if (cmd === 'wait') {
    let f;
    while (!(f = waiting(a)).length) await sleep(2000);
    console.log(f.join('\n'));
    // Codex does not resume when a background command ends, so queue a message for the thread that started the wait.
    const t = process.env.CODEX_THREAD_ID;
    if (t && /^[0-9a-f-]{36}$/i.test(t)) spawn(`codex queue --thread ${t} --message "Board request arrived for project ${a}. Handle the inbox."`, { shell: true, stdio: 'ignore', windowsHide: true });
  } else if (cmd === 'ack') {
    for (const n of rest) {
      const from = join(box(a), 'new', n);
      if (basename(n) !== n || !n.endsWith('.md') || !existsSync(from)) { console.error('Not found: ' + n); process.exitCode = 1; continue; }
      renameSync(from, join(box(a), 'done', n)); console.log('Moved: ' + n);
    }
    console.log('Left in new/:\n' + waiting(a).join('\n') + '\nNext: start the wait again now.');
  } else die(readFileSync(SELF, 'utf8').split('\n').slice(1, 11).join('\n').replace(/^\/\/ ?/gm, ''));
} catch (e) { die(e.message); }
