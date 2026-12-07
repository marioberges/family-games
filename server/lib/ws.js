// A small WebSocket server (RFC 6455): text messages only, no extensions.
// Written here rather than installed so the server has no dependencies.
// Tested against Node's own WebSocket client and against Chrome.

import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const MAX_MESSAGE = 64 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });

// Answer an HTTP upgrade request. Returns a WsConn, or null if refused.
export function accept(req, socket, head) {
  const key = req.headers['sec-websocket-key'];
  const ok = String(req.headers.upgrade || '').toLowerCase() === 'websocket'
    && req.headers['sec-websocket-version'] === '13'
    && typeof key === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(key);
  // A page on another site must not be able to open a socket here.
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const sameOrigin = !origin || origin.replace(/^https?:\/\//, '') === host;
  if (!ok || !sameOrigin) {
    socket.end(`HTTP/1.1 ${ok ? 403 : 400} ${ok ? 'Forbidden' : 'Bad Request'}\r\nConnection: close\r\n\r\n`);
    return null;
  }
  const acceptKey = createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
    + `Sec-WebSocket-Accept: ${acceptKey}\r\n\r\n`);
  const conn = new WsConn(socket);
  if (head && head.length) conn._data(head);
  return conn;
}

function frame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.from([0x80 | opcode, len]); }
  else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeUInt32BE(0, 2); header.writeUInt32BE(len, 6); }
  return Buffer.concat([header, payload]);
}

// Read one frame from the front of buf: null if incomplete, {error} if bad.
function parse(buf) {
  if (buf.length < 2) return null;
  const b0 = buf[0], b1 = buf[1];
  if (b0 & 0x70) return { error: 1002 };            // no extensions were agreed
  if (!(b1 & 0x80)) return { error: 1002 };         // browsers must mask
  const fin = !!(b0 & 0x80), opcode = b0 & 0x0f;
  let len = b1 & 0x7f, off = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); off = 4; }
  else if (len === 127) {
    if (buf.length < 10) return null;
    if (buf.readUInt32BE(2) !== 0) return { error: 1009 };
    len = buf.readUInt32BE(6); off = 10;
  }
  if (opcode >= 8 && (!fin || len > 125)) return { error: 1002 };
  if (len > MAX_MESSAGE) return { error: 1009 };
  if (buf.length < off + 4 + len) return null;
  const mask = buf.subarray(off, off + 4);
  const payload = Buffer.from(buf.subarray(off + 4, off + 4 + len));
  for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
  return { fin, opcode, payload, size: off + 4 + len };
}

export class WsConn extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.parts = null;
    this.open = true;
    this.lastSeen = Date.now();
    socket.setNoDelay(true);
    socket.on('data', (d) => this._data(d));
    socket.on('close', () => this._gone());
    socket.on('error', () => socket.destroy());
  }

  send(text) {
    if (this.open) this.socket.write(frame(0x1, Buffer.from(text, 'utf8')));
  }

  ping() {
    if (this.open) this.socket.write(frame(0x9, Buffer.alloc(0)));
  }

  close(code = 1000) {
    if (!this.open) return;
    this.open = false;
    const p = Buffer.alloc(2); p.writeUInt16BE(code);
    this.socket.end(frame(0x8, p));
    setTimeout(() => this.socket.destroy(), 2000).unref();
  }

  terminate() { this.open = false; this.socket.destroy(); }

  _data(chunk) {
    this.lastSeen = Date.now();
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      const f = parse(this.buf);
      if (!f) return;
      if (f.error) return this.close(f.error);
      this.buf = this.buf.subarray(f.size);
      this._frame(f);
      if (!this.open) return;
    }
  }

  _frame({ fin, opcode, payload }) {
    switch (opcode) {
      case 0x0: // continuation
        if (!this.parts) return this.close(1002);
        this.parts.push(payload);
        if (this.parts.reduce((n, p) => n + p.length, 0) > MAX_MESSAGE) return this.close(1009);
        if (fin) { const all = Buffer.concat(this.parts); this.parts = null; this._message(all); }
        return;
      case 0x1: // text
        if (this.parts) return this.close(1002);
        if (fin) this._message(payload); else this.parts = [payload];
        return;
      case 0x8: // close: answer and hang up
        if (this.open) { this.open = false; this.socket.end(frame(0x8, payload.subarray(0, 2))); }
        return;
      case 0x9: if (this.open) this.socket.write(frame(0xA, payload)); return;
      case 0xA: return;
      default: return this.close(opcode === 0x2 ? 1003 : 1002);
    }
  }

  _message(buf) {
    let text;
    try { text = decoder.decode(buf); } catch { return this.close(1007); }
    this.emit('message', text);
  }

  _gone() {
    if (this.gone) return;
    this.gone = true; this.open = false;
    this.emit('close');
  }
}
