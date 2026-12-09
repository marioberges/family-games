// Rooms, seats and the host rules. Knows nothing about sockets (a connection
// is anything with send(obj) and close()) and nothing about any one game's
// rules (those come through the interface in games/index.js).
//
// Every change bumps the room's version and sends each connection a complete
// snapshot of what it may see, so a page that joins late or reconnects needs
// no history.

import { randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';
import { GameError } from '../games/errors.js';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';      // no vowels: a code cannot spell a word
export const HOST_GRACE = 60_000;          // host gone this long: the next player takes over
export const IDLE_RESET = 10 * 60_000;     // every player gone this long: the room starts fresh
export const MAX_MEMBERS = 12;
export const MAX_ROOMS = 200;

const id = (n) => randomBytes(n).toString('base64url');
const rng = (n) => randomInt(n);
const secretEq = (a, b) => typeof a === 'string' && typeof b === 'string'
  && timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export function cleanName(s) {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
}

export function cleanCode(s) {
  return String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export class Rooms {
  constructor({ games, auth, limits = {}, clock = () => Date.now(), botDelay = 1200,
    schedule = (fn, ms) => setTimeout(fn, ms), cancel = (t) => clearTimeout(t),
    onChange = () => {}, log = console } = {}) {
    Object.assign(this, { games, auth, limits, clock, botDelay, schedule, cancel, onChange, log });
    this.rooms = new Map();
  }

  // ---- connections --------------------------------------------------------

  handle(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    try {
      switch (msg.t) {
        case 'ping': return conn.send({ t: 'pong' });
        case 'hello': return this.hello(conn, msg);
        case 'join': return this.join(conn, msg);
        case 'host': return this.hostAction(conn, msg);
        case 'act': return this.act(conn, msg);
        default: return conn.send({ t: 'error', code: 'unknown-message' });
      }
    } catch (e) {
      if (e instanceof GameError) return conn.send({ t: 'error', code: e.code, message: e.message });
      throw e;
    }
  }

  hello(conn, m) {
    this.leave(conn);
    const ip = conn.ip || 'local';
    const role = m.role === 'screen' ? 'screen' : 'hand';
    let room;
    if (role === 'screen' && m.create) {
      const a = this.auth.check(m);
      if (!a.ok) return conn.send({ t: 'error', code: a.error });
      room = a.home ? this.homeRoom() : null;
      if (!room) {
        if (!a.home && this.limits.create && !this.limits.create.allow(ip)) return conn.send({ t: 'error', code: 'slow-down' });
        if (this.rooms.size >= MAX_ROOMS) return conn.send({ t: 'error', code: 'full' });
        room = this.create({ home: !!a.home });
      }
      this.attach(conn, room, 'screen', null);
      conn.send({ t: 'welcome', role, code: room.code, ...(a.token ? { token: a.token } : {}) });
      return this.changed(room);
    }

    if (this.limits.join && !this.limits.join.allow(ip)) return conn.send({ t: 'error', code: 'slow-down' });
    room = this.rooms.get(cleanCode(m.code));
    if (!room) return conn.send({ t: 'error', code: 'no-room' });

    if (role === 'screen') {
      this.attach(conn, room, 'screen', null);
      conn.send({ t: 'welcome', role, code: room.code });
      return this.changed(room);
    }
    const mem = m.member && room.members.find((x) => x.id === m.member.id && !x.bot);
    if (mem && secretEq(m.member.secret, mem.secret)) {
      this.attach(conn, room, 'hand', mem);
      conn.send({ t: 'welcome', role, code: room.code, member: { id: mem.id } });
      return this.changed(room);
    }
    this.attach(conn, room, 'hand', null);
    conn.send({ t: 'need-name', code: room.code });
    return this.send(conn, room);
  }

  join(conn, m) {
    const c = conn.ff;
    if (!c || c.role !== 'hand') throw new GameError('no-room');
    if (c.memberId) throw new GameError('already-joined');
    const room = this.rooms.get(c.code);
    if (!room) throw new GameError('no-room');
    if (room.members.length >= MAX_MEMBERS) throw new GameError('room-full', 'This room is full.');
    const now = this.clock();
    const mem = { id: id(6), secret: id(18), name: cleanName(m.name) || 'Player', bot: false,
      joined: now, conns: 0, lastSeen: now };
    if (room.phase !== 'lobby') mem.watching = true;   // joins the next game
    room.members.push(mem);
    if (!room.hostId || !room.members.some((x) => x.id === room.hostId)) room.hostId = mem.id;
    room.conns.delete(conn);
    this.attach(conn, room, 'hand', mem);
    conn.send({ t: 'welcome', role: 'hand', code: room.code, member: { id: mem.id, secret: mem.secret } });
    this.changed(room);
  }

  // A connection went away (or said hello again).
  leave(conn) {
    const c = conn.ff;
    if (!c) return;
    conn.ff = null;
    const room = this.rooms.get(c.code);
    if (!room) return;
    room.conns.delete(conn);
    room.lastActive = this.clock();
    const mem = c.memberId && room.members.find((x) => x.id === c.memberId);
    if (mem) { mem.conns = Math.max(0, mem.conns - 1); mem.lastSeen = this.clock(); this.changed(room); }
  }

  attach(conn, room, role, mem) {
    conn.ff = { code: room.code, role, memberId: mem ? mem.id : null };
    room.conns.add(conn);
    room.lastActive = this.clock();
    if (mem) { mem.conns += 1; mem.lastSeen = this.clock(); }
  }

  // ---- host and players ---------------------------------------------------

  memberOf(conn) {
    const c = conn.ff;
    const room = c && this.rooms.get(c.code);
    const mem = room && c.memberId && room.members.find((x) => x.id === c.memberId);
    if (!mem) throw new GameError('not-joined', 'Join the room first.');
    return { room, mem };
  }

  hostAction(conn, m) {
    const { room, mem } = this.memberOf(conn);
    if (room.hostId !== mem.id) throw new GameError('not-host', 'Only the host can do that.');
    const lobby = room.phase === 'lobby';
    const need = (ok) => { if (!ok) throw new GameError('not-now'); };
    switch (m.action) {
      case 'start': {
        need(lobby);
        const game = this.games[m.game];
        if (!game) throw new GameError('no-game');
        // Seats follow the lobby's order. People come before computer players
        // when there are more of everyone than seats; empty seats get
        // computer players, who leave again when the game ends.
        let players = room.members.filter((x) => !x.watching);
        while (players.length > game.seats && players.some((x) => x.bot)) {
          const last = players.findLast((x) => x.bot);
          players = players.filter((x) => x !== last);
        }
        let n = room.members.filter((x) => x.bot).length + 1;
        while (players.length < game.seats) {
          const b = this.newBot(room, n++); b.auto = true;
          room.members.push(b); players.push(b);
        }
        room.seats = players.slice(0, game.seats).map((x) => x.id);
        room.gameId = game.id;
        room.state = this.safe(room, () => game.setup({ rng, options: m.options }));
        if (!room.state) return;
        room.phase = 'game';
        room.notice = null;
        break;
      }
      case 'control': {
        need(!lobby);
        const game = this.games[room.gameId];
        const st = this.safe(room, () => game.control(room.state, m.control, { rng }));
        if (!st) return;
        room.state = st;
        break;
      }
      case 'end':
        need(!lobby);
        this.toLobby(room, null);
        break;
      case 'add-bot':
        need(lobby && room.members.length < MAX_MEMBERS);
        room.members.push(this.newBot(room, room.members.filter((x) => x.bot).length + 1));
        break;
      case 'remove': {
        need(lobby);
        const who = room.members.find((x) => x.id === m.id);
        if (!who || who.id === mem.id) throw new GameError('bad-member');
        room.members = room.members.filter((x) => x !== who);
        for (const k of [...room.conns]) {
          if (k.ff?.memberId === who.id) { k.send({ t: 'removed' }); this.leave(k); }
        }
        break;
      }
      case 'move': {
        // Move a member one place earlier in the seating order (teams follow order).
        need(lobby);
        const i = room.members.findIndex((x) => x.id === m.id);
        if (i <= 0) throw new GameError('bad-member');
        [room.members[i - 1], room.members[i]] = [room.members[i], room.members[i - 1]];
        break;
      }
      case 'shuffle':
        need(lobby);
        for (let i = room.members.length - 1; i > 0; i--) {
          const j = randomInt(i + 1);
          [room.members[i], room.members[j]] = [room.members[j], room.members[i]];
        }
        break;
      case 'make-host': {
        const who = room.members.find((x) => x.id === m.id && !x.bot);
        if (!who) throw new GameError('bad-member');
        room.hostId = who.id;
        break;
      }
      default: throw new GameError('bad-action');
    }
    this.changed(room);
  }

  act(conn, m) {
    const { room, mem } = this.memberOf(conn);
    if (room.phase !== 'game') throw new GameError('not-now');
    const seat = room.seats.indexOf(mem.id);
    if (seat < 0) throw new GameError('watching', 'You are watching this game.');
    const game = this.games[room.gameId];
    const st = this.safe(room, () => game.act(room.state, seat, m.action, { rng }));
    if (st) { room.state = st; this.changed(room); }
  }

  newBot(room, n) {
    const now = this.clock();
    return { id: id(6), secret: null, name: `Computer ${n}`, bot: true, joined: now, conns: 0, lastSeen: now };
  }

  toLobby(room, notice) {
    room.phase = 'lobby'; room.state = null; room.gameId = null; room.seats = [];
    room.notice = notice;
    room.members = room.members.filter((x) => !x.auto);
    for (const x of room.members) delete x.watching;
  }

  // Run game code. A refused move is the player's problem; anything else is a
  // bug in the game, which ends the game but never the room.
  safe(room, fn) {
    try {
      // Work on a copy, so a game that fails half-way leaves no half-made move.
      const backup = room.state;
      room.state = backup ? structuredClone(backup) : backup;
      try { return fn(); } finally { room.state = backup; }
    } catch (e) {
      if (e instanceof GameError) throw e;
      this.log.error(`game ${room.gameId} failed in room ${room.code}:`, e);
      this.toLobby(room, 'The game stopped because of a problem. Sorry! Start it again from the lobby.');
      this.changed(room);
      return null;
    }
  }

  // ---- rooms --------------------------------------------------------------

  newCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 4; i++) c += LETTERS[randomInt(LETTERS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  create({ home = false } = {}) {
    const now = this.clock();
    const room = { code: this.newCode(), home, created: now, lastActive: now, members: [], hostId: null,
      phase: 'lobby', gameId: null, seats: [], state: null, version: 0, notice: null, conns: new Set(), bot: null };
    this.rooms.set(room.code, room);
    return room;
  }

  homeRoom() {
    for (const r of this.rooms.values()) if (r.home) return r;
    return null;
  }

  // Called every few seconds: host hand-over, fresh starts, clean-up.
  tick() {
    const now = this.clock();
    for (const room of [...this.rooms.values()]) {
      const humans = room.members.filter((x) => !x.bot);
      const host = humans.find((x) => x.id === room.hostId);
      if (host && host.conns === 0 && now - host.lastSeen >= HOST_GRACE) {
        const heir = humans.find((x) => x.conns > 0);
        if (heir) { room.hostId = heir.id; this.changed(room); }
      }
      const idle = now - room.lastActive >= IDLE_RESET;
      const allGone = humans.every((x) => x.conns === 0 && now - x.lastSeen >= IDLE_RESET);
      if (room.members.length && (humans.length ? allGone : idle)) this.reset(room);
      if (room.conns.size === 0 && !room.members.length && idle && !room.home) {
        this.rooms.delete(room.code);
        this.onChange();
      }
    }
  }

  // Everyone has gone: a new code, an empty lobby. Screens stay attached.
  reset(room) {
    if (room.bot) { this.cancel(room.bot); room.bot = null; }
    this.rooms.delete(room.code);
    room.code = this.newCode();
    this.rooms.set(room.code, room);
    room.members = []; room.hostId = null;
    this.toLobby(room, null);
    for (const k of room.conns) {
      if (!k.ff) continue;
      k.ff.code = room.code;
      if (k.ff.role === 'hand') { k.ff.memberId = null; k.send({ t: 'need-name', code: room.code }); }
      else k.send({ t: 'welcome', role: 'screen', code: room.code });
    }
    this.changed(room);
  }

  // ---- snapshots ----------------------------------------------------------

  changed(room) {
    room.version += 1;
    for (const conn of room.conns) this.send(conn, room);
    this.scheduleBot(room);
    this.onChange();
  }

  send(conn, room) {
    try { conn.send(this.snapshot(room, conn)); }
    catch (e) { this.log.error('snapshot failed', e); }
  }

  snapshot(room, conn) {
    const c = conn.ff || {};
    const mem = c.memberId && room.members.find((x) => x.id === c.memberId);
    const game = room.gameId && this.games[room.gameId];
    const seat = mem && room.phase === 'game' ? room.seats.indexOf(mem.id) : -1;
    let view = null;
    if (room.phase === 'game' && game) {
      try { view = game.view(room.state, c.role === 'hand' && seat >= 0 ? seat : null); }
      catch (e) { this.log.error('view failed', e); }
    }
    return {
      t: 'snap',
      v: room.version,
      code: room.code,
      phase: room.phase,
      notice: room.notice,
      game: game ? { id: game.id, name: game.name } : null,
      games: Object.values(this.games).map((g) => ({ id: g.id, name: g.name, blurb: g.blurb, seats: g.seats })),
      members: room.members.map((x) => ({ id: x.id, name: x.name, bot: x.bot, host: x.id === room.hostId,
        here: x.bot || x.conns > 0, seat: room.phase === 'game' ? room.seats.indexOf(x.id) : -1 })),
      seats: room.phase === 'game' ? room.seats.map((sid) => {
        const x = room.members.find((y) => y.id === sid);
        return x ? { name: x.name, bot: x.bot, here: x.bot || x.conns > 0 } : { name: '?', bot: false, here: false };
      }) : [],
      screens: [...room.conns].filter((k) => k.ff?.role === 'screen').length,
      you: c.role === 'hand' ? (mem ? { id: mem.id, name: mem.name, host: mem.id === room.hostId, seat } : { joined: false }) : null,
      view,
    };
  }

  // ---- computer players ---------------------------------------------------

  scheduleBot(room) {
    if (room.bot) { this.cancel(room.bot); room.bot = null; }
    if (room.phase !== 'game') return;
    const game = this.games[room.gameId];
    let seat;
    try { seat = game.turn(room.state); } catch { return; }
    if (seat == null) return;
    const mem = room.members.find((x) => x.id === room.seats[seat]);
    if (!mem?.bot) return;
    const v = room.version;
    room.bot = this.schedule(() => {
      room.bot = null;
      if (room.version !== v || room.phase !== 'game' || !this.rooms.has(room.code)) return;
      const action = this.safe(room, () => game.bot(room.state, seat));
      if (!action) return;
      try {
        const st = this.safe(room, () => game.act(room.state, seat, action, { rng }));
        if (st) { room.state = st; this.changed(room); }
      } catch (e) {
        this.log.error('computer player made a refused move', e);
        this.toLobby(room, 'The game stopped because of a problem. Sorry! Start it again from the lobby.');
        this.changed(room);
      }
    }, this.botDelay);
  }

  // ---- saving -------------------------------------------------------------

  toJSON() {
    return {
      v: 1,
      rooms: [...this.rooms.values()].map((r) => ({
        code: r.code, home: r.home, created: r.created, lastActive: r.lastActive,
        members: r.members.map(({ conns, ...x }) => x), hostId: r.hostId,
        phase: r.phase, gameId: r.gameId, seats: r.seats, state: r.state, version: r.version, notice: r.notice,
      })),
    };
  }

  load(data) {
    if (!data || data.v !== 1 || !Array.isArray(data.rooms)) return;
    const now = this.clock();
    for (const r of data.rooms) {
      if (r.gameId && !this.games[r.gameId]) { r.phase = 'lobby'; r.state = null; r.gameId = null; r.seats = []; }
      const room = { ...r, conns: new Set(), bot: null, lastActive: now,
        members: r.members.map((x) => ({ ...x, conns: 0, lastSeen: now })) };
      this.rooms.set(room.code, room);
      this.scheduleBot(room);
    }
  }
}
