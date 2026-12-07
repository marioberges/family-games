// The family game server: serves the screen and hand pages, and runs rooms
// over WebSockets. No dependencies beyond Node itself.
//
//   PORT            default 3000
//   DATA_DIR        where rooms are saved (default ./data); on Fly.io, the volume at /data
//   SCREEN_KEY      held by the home screen (the Pi); opens the home room
//   HOST_PASSCODE   lets any other screen open a room
//   With neither set, anyone may open a room: fine on a laptop, never in production.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accept } from './lib/ws.js';
import { Rooms } from './lib/rooms.js';
import { makeAuth } from './lib/auth.js';
import { RateLimit } from './lib/ratelimit.js';
import { games } from './games/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon',
};

const PAGES = [
  [/^\/$/, 'index.html'],
  [/^\/screen\/?$/, 'screen.html'],
  [/^\/s\/[A-Za-z]{4}\/?$/, 'screen.html'],
  [/^\/j\/?$/, 'hand.html'],
  [/^\/j\/[A-Za-z]{4}\/?$/, 'hand.html'],
];

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; connect-src 'self' ws: wss:; "
    + "style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};

export function startServer({ port = 3000, dataDir = path.join(here, 'data'), screenKey = '', passcode = '',
  botDelay = 1200, log = console } = {}) {
  const auth = makeAuth({ screenKey, passcode });
  if (auth.open) log.warn('No SCREEN_KEY or HOST_PASSCODE set: anyone can open a room. Fine on a laptop only.');

  // ---- saving: one file, written after changes, at most twice a second ----
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'rooms.json');
  let saveTimer = null;
  const saveNow = () => {
    saveTimer = null;
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify(rooms.toJSON()));
      fs.renameSync(file + '.tmp', file);
    } catch (e) { log.error('could not save rooms', e); }
  };
  const save = () => { if (!saveTimer) saveTimer = setTimeout(saveNow, 500); };

  const rooms = new Rooms({
    games, auth, botDelay, log, onChange: save,
    limits: {
      create: new RateLimit({ capacity: 10, perMinute: 2 }),
      join: new RateLimit({ capacity: 40, perMinute: 40 }),
    },
  });
  try { rooms.load(JSON.parse(fs.readFileSync(file, 'utf8'))); }
  catch (e) { if (e.code !== 'ENOENT') log.error('could not read saved rooms; starting empty', e); }

  // ---- HTTP ----
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HEADERS); return res.end(); }
    if (p === '/health') {
      res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, rooms: rooms.rooms.size, open: auth.open }));
    }
    let rel = null;
    for (const [re, f] of PAGES) if (re.test(p)) rel = f;
    if (!rel && p.startsWith('/static/')) rel = 'static/' + p.slice(8);
    const full = rel && path.resolve(PUBLIC, rel);
    if (!full || !full.startsWith(PUBLIC + path.sep)) return notFound(res);
    fs.stat(full, (err, st) => {
      if (err || !st.isFile()) return notFound(res);
      const etag = `"${st.size.toString(36)}-${st.mtimeMs.toString(36)}"`;
      const head = { ...HEADERS, 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream',
        'Cache-Control': 'no-cache', ETag: etag };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); return res.end(); }
      res.writeHead(200, head);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(full).pipe(res);
    });
  });

  function notFound(res) {
    res.writeHead(404, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }

  // ---- WebSockets ----
  const sockets = new Set();
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/ws') return socket.destroy();
    const ws = accept(req, socket, head);
    if (!ws) return;
    // Fly.io puts the visitor's address in this header; elsewhere use the socket's.
    const ip = req.headers['fly-client-ip'] || socket.remoteAddress || 'unknown';
    const conn = {
      ip,
      ff: null,
      send: (obj) => ws.send(JSON.stringify(obj)),
      close: () => ws.close(),
    };
    sockets.add(ws);
    ws.on('message', (text) => {
      let msg;
      try { msg = JSON.parse(text); } catch { return conn.send({ t: 'error', code: 'bad-json' }); }
      try { rooms.handle(conn, msg); }
      catch (e) { log.error('message failed', e); conn.send({ t: 'error', code: 'server' }); }
    });
    ws.on('close', () => { sockets.delete(ws); rooms.leave(conn); });
  });

  // Ping every socket; drop ones that have gone quiet (a phone that slept
  // without saying goodbye). Also run the rooms' timers.
  const beat = setInterval(() => {
    const now = Date.now();
    for (const ws of sockets) {
      if (now - ws.lastSeen > 60_000) ws.terminate(); else ws.ping();
    }
    rooms.tick();
  }, 15_000);

  server.listen(port);
  return {
    server, rooms,
    close() {
      clearInterval(beat);
      if (saveTimer) { clearTimeout(saveTimer); saveNow(); }
      for (const ws of sockets) ws.terminate();
      return new Promise((r) => server.close(r));
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = startServer({
    port: Number(process.env.PORT) || 3000,
    dataDir: process.env.DATA_DIR || undefined,
    screenKey: process.env.SCREEN_KEY || '',
    passcode: process.env.HOST_PASSCODE || '',
  });
  app.server.on('listening', () => console.log(`family game server on :${app.server.address().port}`));
  const stop = async () => { await app.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
