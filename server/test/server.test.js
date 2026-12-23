// The whole server over real sockets: Node's own WebSocket client talks to
// our WebSocket code, the room layer and the dominoes rules together.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { startServer } from '../server.js';

const quiet = { error() {}, warn() {}, log() {} };
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

async function boot(dataDir) {
  dataDir ||= fs.mkdtempSync(path.join(os.tmpdir(), 'ffg-')); dirs.push(dataDir);
  const app = startServer({ port: 0, dataDir, screenKey: 'KEY', passcode: 'fam', botDelay: 5, log: quiet });
  await new Promise((r) => app.server.once('listening', r));
  return { app, dataDir, port: app.server.address().port };
}

function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const inbox = [];
  const waiters = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    inbox.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
  };
  const open = new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  return {
    ws, inbox, open,
    send: (m) => ws.send(JSON.stringify(m)),
    wait: (pred, ms = 3000) => new Promise((res, rej) => {
      const hit = inbox.find(pred);
      if (hit) return res(hit);
      const w = { pred, res };
      waiters.push(w);
      setTimeout(() => rej(new Error('timed out waiting')), ms).unref();
    }),
    latest: () => [...inbox].reverse().find((m) => m.t === 'snap'),
    close: () => ws.close(),
  };
}

test('pages, static files and health', async () => {
  const { app, port } = await boot();
  const get = (p) => fetch(`http://127.0.0.1:${port}${p}`);
  for (const p of ['/', '/screen', '/s/BCDF', '/j/BCDF', '/j', '/static/board.js']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  }
  assert.equal((await get('/static/../server.js')).status, 404);
  assert.equal((await get('/static/%2e%2e/server.js')).status, 404);
  assert.equal((await get('/nope')).status, 404);
  assert.deepEqual(await (await get('/health')).json(), { ok: true, rooms: 0, open: false });
  await app.close();
});

test('a whole match: a screen, one person and three computer players', async () => {
  const { app, port } = await boot();
  const screen = client(port); await screen.open;
  screen.send({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  const { code } = await screen.wait((m) => m.t === 'welcome');

  const ana = client(port); await ana.open;
  ana.send({ t: 'hello', role: 'hand', code });
  await ana.wait((m) => m.t === 'need-name');
  ana.send({ t: 'join', name: 'Ana' });
  await ana.wait((m) => m.t === 'welcome');
  ana.send({ t: 'host', action: 'start', game: 'dominoes', options: { target: 60 } });

  let hands = 0;
  for (let guard = 0; guard < 3000; guard++) {
    const snap = await ana.wait((m) => m.t === 'snap' && m.v > (ana.seen || 0));
    ana.seen = snap.v;
    const v = snap.view;
    if (!v) continue;
    if (v.phase === 'matchOver') break;
    if (v.phase === 'handOver') { hands++; ana.send({ t: 'host', action: 'control', control: { type: 'next' } }); continue; }
    if (v.turn === v.you.seat) {
      const m = v.you.legal[0];
      ana.send({ t: 'act', action: { type: 'play', tile: m.tile, end: m.ends.at(-1) } });
    }
  }
  const end = screen.latest();
  assert.equal(end.view.phase, 'matchOver');
  assert.ok(Math.max(...end.view.scores) >= 60);
  assert.equal(end.view.you, null);
  assert.ok(hands >= 1 || end.view.handNo === 1);
  screen.close(); ana.close();
  await app.close();
});

test('a restart mid-game: the room and the hand come back from disk', async () => {
  const first = await boot();
  const screen = client(first.port); await screen.open;
  screen.send({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  const { code } = await screen.wait((m) => m.t === 'welcome');
  const ana = client(first.port); await ana.open;
  ana.send({ t: 'hello', role: 'hand', code });
  ana.send({ t: 'join', name: 'Ana' });
  const { member } = await ana.wait((m) => m.t === 'welcome');
  ana.send({ t: 'host', action: 'start', game: 'dominoes' });
  const before = await ana.wait((m) => m.t === 'snap' && m.phase === 'game');
  screen.close(); ana.close();
  await first.app.close();

  const second = await boot(first.dataDir);
  const back = client(second.port); await back.open;
  back.send({ t: 'hello', role: 'hand', code, member });
  const snap = await back.wait((m) => m.t === 'snap' && m.phase === 'game');
  assert.equal(snap.you.seat, before.you.seat);
  assert.equal(snap.view.you.hand.length > 0, true);
  const pi = client(second.port); await pi.open;
  pi.send({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  assert.equal((await pi.wait((m) => m.t === 'welcome')).code, code);
  back.close(); pi.close();
  await second.app.close();
});

// Raw socket checks of our WebSocket code: what browsers send, and what they must not.
function rawSocket(port, headers = {}) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    const key = crypto.randomBytes(16).toString('base64');
    const h = { Host: `127.0.0.1:${port}`, Upgrade: 'websocket', Connection: 'Upgrade',
      'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': '13', ...headers };
    s.write(`GET /ws HTTP/1.1\r\n${Object.entries(h).filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    let data = Buffer.alloc(0);
    s.on('data', (d) => { data = Buffer.concat([data, d]); });
    s.once('data', () => resolve({ s, key, get data() { return data; }, reset() { data = Buffer.alloc(0); } }));
  });
}

function maskedFrame(opcode, payload, fin = true) {
  const mask = crypto.randomBytes(4);
  const p = Buffer.from(payload);
  const body = Buffer.from(p.map((b, i) => b ^ mask[i & 3]));
  let head;
  if (p.length < 126) head = Buffer.from([(fin ? 0x80 : 0) | opcode, 0x80 | p.length]);
  else { head = Buffer.alloc(4); head[0] = (fin ? 0x80 : 0) | opcode; head[1] = 0x80 | 126; head.writeUInt16BE(p.length, 2); }
  return Buffer.concat([head, mask, body]);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('websocket: handshake, fragmented messages, pings, and refusals', async () => {
  const { app, port } = await boot();
  const ok = await rawSocket(port);
  const expect = crypto.createHash('sha1').update(ok.key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  assert.match(ok.data.toString(), new RegExp(`^HTTP/1.1 101[\\s\\S]*Sec-WebSocket-Accept: ${expect.replace(/[+/]/g, '\\$&')}`));
  ok.reset();
  // A message in two pieces, with a ping in the middle.
  ok.s.write(maskedFrame(0x1, '{"t":"pi', false));
  ok.s.write(maskedFrame(0x9, 'hi'));
  ok.s.write(maskedFrame(0x0, 'ng"}', true));
  await sleep(100);
  const d = ok.data;
  assert.deepEqual([...d.subarray(0, 4)], [0x8a, 2, 0x68, 0x69]);              // pong "hi"
  assert.equal(d.subarray(4).toString('utf8', 2), '{"t":"pong"}');
  // Unmasked frames are refused with 1002.
  ok.reset();
  ok.s.write(Buffer.from([0x81, 0x02, 0x7b, 0x7d]));
  await sleep(100);
  assert.deepEqual([...ok.data.subarray(0, 4)], [0x88, 2, 0x03, 0xea]);
  ok.s.destroy();

  const big = await rawSocket(port);
  big.reset();
  const head = Buffer.from([0x81, 0x80 | 127, 0, 0, 0, 0, 0, 2, 0, 0]);        // 128 KiB announced
  big.s.write(head);
  await sleep(100);
  assert.deepEqual([...big.data.subarray(0, 4)], [0x88, 2, 0x03, 0xf1]);       // 1009: too big
  big.s.destroy();

  const bad = await rawSocket(port, { Origin: 'https://evil.example' });
  assert.match(bad.data.toString(), /^HTTP\/1.1 403/);
  bad.s.destroy();
  const old = await rawSocket(port, { 'Sec-WebSocket-Version': '8' });
  assert.match(old.data.toString(), /^HTTP\/1.1 400/);
  old.s.destroy();
  await app.close();
});

test('a phone that comes back while the old socket still looks alive keeps one seat', async () => {
  const { app, port } = await boot();
  const screen = client(port); await screen.open;
  screen.send({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  const { code } = await screen.wait((m) => m.t === 'welcome');
  const a = client(port); await a.open;
  a.send({ t: 'hello', role: 'hand', code }); a.send({ t: 'join', name: 'Ana' });
  const { member } = await a.wait((m) => m.t === 'welcome');
  const b = client(port); await b.open;               // same phone, new socket; old one not closed yet
  b.send({ t: 'hello', role: 'hand', code, member });
  await b.wait((m) => m.t === 'welcome');
  a.ws.close();
  await sleep(100);
  const snap = screen.latest();
  assert.equal(snap.members.length, 1);
  assert.equal(snap.members[0].here, true);
  b.close(); screen.close();
  await app.close();
});
