import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rooms, HOST_GRACE, IDLE_RESET, cleanName } from '../lib/rooms.js';
import { makeAuth } from '../lib/auth.js';
import { RateLimit } from '../lib/ratelimit.js';
import { games } from '../games/index.js';
import { GameError } from '../games/errors.js';

const quiet = { error() {}, warn() {}, log() {} };

function setup({ auth = makeAuth({ screenKey: 'KEY', passcode: 'fam' }), extraGames = {}, limits = {} } = {}) {
  let now = 1_000_000;
  const timers = [];
  const rooms = new Rooms({
    games: { ...games, ...extraGames }, auth, limits, log: quiet,
    clock: () => now, botDelay: 0,
    schedule: (fn) => { timers.push(fn); return fn; },
    cancel: (fn) => { const i = timers.indexOf(fn); if (i >= 0) timers.splice(i, 1); },
  });
  const conn = (ip = '1.1.1.1') => {
    const c = { ip, ff: null, inbox: [], send(m) { this.inbox.push(m); }, close() {} };
    c.last = (t) => [...c.inbox].reverse().find((m) => !t || m.t === t);
    c.say = (m) => rooms.handle(c, m);
    return c;
  };
  const runBots = () => { let n = 0; while (timers.length && n++ < 10000) timers.shift()(); };
  return { rooms, conn, runBots, advance: (ms) => { now += ms; }, get now() { return now; } };
}

function screenAndHost(t) {
  const screen = t.conn();
  screen.say({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  const code = screen.last('welcome').code;
  const ana = t.conn('2.2.2.2');
  ana.say({ t: 'hello', role: 'hand', code });
  assert.equal(ana.last().t, 'snap');
  assert.ok(ana.inbox.some((m) => m.t === 'need-name'));
  ana.say({ t: 'join', name: '  Ana  ' });
  const member = ana.last('welcome').member;
  return { screen, code, ana, member };
}

test('room codes are four letters with no vowels', () => {
  const t = setup();
  for (let i = 0; i < 50; i++) assert.match(t.rooms.create().code, /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
});

test('opening a room: the screen key, the passcode (which gives a token), or neither', () => {
  const t = setup();
  const a = t.conn();
  a.say({ t: 'hello', role: 'screen', create: true });
  assert.equal(a.last().code, 'need-passcode');
  a.say({ t: 'hello', role: 'screen', create: true, passcode: 'nope' });
  assert.equal(a.last().code, 'wrong-passcode');
  a.say({ t: 'hello', role: 'screen', create: true, passcode: 'fam' });
  const token = a.last('welcome').token;
  assert.ok(token);
  const b = t.conn();
  b.say({ t: 'hello', role: 'screen', create: true, token });
  assert.ok(b.last('welcome').code);
  b.say({ t: 'hello', role: 'screen', create: true, token: token.slice(0, -2) + 'xx' });
  assert.equal(b.last().code, 'need-passcode');
});

test('the home screen always gets the same room back', () => {
  const t = setup();
  const a = t.conn(); a.say({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  const b = t.conn(); b.say({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  assert.equal(a.last('welcome').code, b.last('welcome').code);
});

test('the first player to join is host; later ones are not', () => {
  const t = setup();
  const { code, ana } = screenAndHost(t);
  assert.deepEqual(ana.last('snap').you, { id: ana.last('welcome').member.id, name: 'Ana', host: true, seat: -1 });
  const leo = t.conn('3.3.3.3');
  leo.say({ t: 'hello', role: 'hand', code });
  leo.say({ t: 'join', name: 'Leo' });
  assert.equal(leo.last('snap').you.host, false);
  leo.say({ t: 'host', action: 'start', game: 'dominoes' });
  assert.equal(leo.last().code, 'not-host');
});

test('a player who comes back with their secret gets the same seat; a wrong secret does not', () => {
  const t = setup();
  const { code, ana, member } = screenAndHost(t);
  ana.say({ t: 'host', action: 'start', game: 'dominoes' });
  const seat = ana.last('snap').you.seat;
  t.rooms.leave(ana);
  const again = t.conn('9.9.9.9');
  again.say({ t: 'hello', role: 'hand', code, member });
  assert.equal(again.last('snap').you.seat, seat);
  assert.equal(again.last('snap').you.host, true);
  const thief = t.conn();
  thief.say({ t: 'hello', role: 'hand', code, member: { id: member.id, secret: 'guess' } });
  assert.ok(thief.inbox.some((m) => m.t === 'need-name'));
  assert.deepEqual(thief.last('snap').you, { joined: false });
});

test('the same player on two tabs: closing one keeps them connected', () => {
  const t = setup();
  const { code, ana, member, screen } = screenAndHost(t);
  const tab2 = t.conn();
  tab2.say({ t: 'hello', role: 'hand', code, member });
  t.rooms.leave(ana);
  assert.equal(screen.last('snap').members[0].here, true);
  t.rooms.leave(tab2);
  assert.equal(screen.last('snap').members[0].here, false);
});

test('host gone for a minute: the earliest player still here takes over', () => {
  const t = setup();
  const { code, ana, screen } = screenAndHost(t);
  const leo = t.conn(); leo.say({ t: 'hello', role: 'hand', code }); leo.say({ t: 'join', name: 'Leo' });
  t.rooms.leave(ana);
  t.advance(HOST_GRACE - 1000); t.rooms.tick();
  assert.equal(leo.last('snap').you.host, false);
  t.advance(2000); t.rooms.tick();
  assert.equal(leo.last('snap').you.host, true);
  assert.equal(screen.last('snap').members.find((m) => m.host).name, 'Leo');
});

test('everyone gone for ten minutes: the room starts fresh with a new code; the screen stays', () => {
  const t = setup();
  const { code, ana, screen } = screenAndHost(t);
  t.rooms.leave(ana);
  t.advance(IDLE_RESET + 1000); t.rooms.tick();
  const now = screen.last('snap');
  assert.notEqual(now.code, code);
  assert.equal(now.members.length, 0);
  assert.equal(screen.last('welcome').code, now.code);
  const late = t.conn(); late.say({ t: 'hello', role: 'hand', code });
  assert.equal(late.last().code, 'no-room');
});

test('a room nobody is in is deleted after ten minutes, unless it is the home room', () => {
  const t = setup();
  const s = t.conn(); s.say({ t: 'hello', role: 'screen', create: true, passcode: 'fam' });
  const h = t.conn(); h.say({ t: 'hello', role: 'screen', create: true, key: 'KEY' });
  t.rooms.leave(s); t.rooms.leave(h);
  t.advance(IDLE_RESET + 1); t.rooms.tick();
  assert.equal(t.rooms.rooms.size, 1);
  assert.equal([...t.rooms.rooms.values()][0].home, true);
});

test('start fills empty seats with computer players, who then play', () => {
  const t = setup();
  const { ana, screen } = screenAndHost(t);
  ana.say({ t: 'host', action: 'start', game: 'dominoes' });
  const snap = screen.last('snap');
  assert.equal(snap.phase, 'game');
  assert.equal(snap.seats.length, 4);
  assert.equal(snap.seats.filter((s) => s.bot).length, 3);
  assert.equal(snap.view.you, null);
  // Let the computers play; answer for Ana whenever it is her turn.
  for (let i = 0; i < 2000 && ana.last('snap').view.phase === 'play'; i++) {
    t.runBots();
    const v = ana.last('snap').view;
    if (v.phase === 'play' && v.turn === v.you.seat) {
      const m = v.you.legal[0];
      ana.say({ t: 'act', action: { type: 'play', tile: m.tile, end: m.ends[0] } });
    }
  }
  assert.notEqual(ana.last('snap').view.phase, 'play');
  assert.equal(screen.last('snap').view.result.hands.length, 4);   // hands shown once the hand is over
});

test('refused moves go back to the one player who tried', () => {
  const t = setup();
  const { ana, screen } = screenAndHost(t);
  ana.say({ t: 'host', action: 'start', game: 'dominoes' });
  const before = screen.inbox.length;
  ana.say({ t: 'act', action: { type: 'play', tile: [9, 9] } });
  assert.equal(ana.last().t, 'error');
  assert.equal(screen.inbox.length, before);
});

test('a game that crashes ends that game, not the room', () => {
  const broken = { id: 'broken', name: 'Broken', seats: 1,
    setup: () => ({ n: 0 }), turn: () => 0, bot: () => null, view: (st) => ({ n: st.n }),
    control: () => { throw new Error('boom'); },
    act: (st) => { st.n = 99; throw new TypeError('oops'); } };
  const t = setup({ extraGames: { broken } });
  const { ana, screen, code } = screenAndHost(t);
  ana.say({ t: 'host', action: 'start', game: 'broken' });
  ana.say({ t: 'act', action: {} });
  const snap = screen.last('snap');
  assert.equal(snap.phase, 'lobby');
  assert.match(snap.notice, /problem/);
  assert.equal(snap.code, code);
  assert.equal(snap.members.length, 1);
  ana.say({ t: 'host', action: 'start', game: 'dominoes' });     // and the room still works
  assert.equal(screen.last('snap').phase, 'game');
});

test('joining mid-game means watching until the next game', () => {
  const t = setup();
  const { ana, code } = screenAndHost(t);
  ana.say({ t: 'host', action: 'start', game: 'dominoes' });
  const leo = t.conn(); leo.say({ t: 'hello', role: 'hand', code }); leo.say({ t: 'join', name: 'Leo' });
  assert.equal(leo.last('snap').you.seat, -1);
  assert.equal(leo.last('snap').view.you, null);
  leo.say({ t: 'act', action: { type: 'play', tile: [6, 6] } });
  assert.equal(leo.last().code, 'watching');
  ana.say({ t: 'host', action: 'end' });
  ana.say({ t: 'host', action: 'start', game: 'dominoes' });
  assert.ok(leo.last('snap').you.seat >= 0);
});

test('host tools in the lobby: add, move, remove, hand over', () => {
  const t = setup();
  const { ana, code, screen } = screenAndHost(t);
  const leo = t.conn(); leo.say({ t: 'hello', role: 'hand', code }); leo.say({ t: 'join', name: 'Leo' });
  ana.say({ t: 'host', action: 'add-bot' });
  let ms = screen.last('snap').members;
  assert.deepEqual(ms.map((m) => m.name), ['Ana', 'Leo', 'Computer 1']);
  ana.say({ t: 'host', action: 'move', id: ms[2].id });
  assert.deepEqual(screen.last('snap').members.map((m) => m.name), ['Ana', 'Computer 1', 'Leo']);
  ana.say({ t: 'host', action: 'remove', id: ms[1].id });
  assert.equal(leo.last().t, 'removed');
  assert.deepEqual(screen.last('snap').members.map((m) => m.name), ['Ana', 'Computer 1']);
  ana.say({ t: 'host', action: 'make-host', id: ms[2].id });
  assert.equal(ana.last().code, 'bad-member');               // computers cannot host
});

test('room codes are rate-limited per address', () => {
  const t = setup({ limits: { join: new RateLimit({ capacity: 3, perMinute: 1 }) } });
  const c = t.conn('5.5.5.5');
  for (let i = 0; i < 3; i++) { c.say({ t: 'hello', role: 'hand', code: 'BBBB' }); assert.equal(c.last().code, 'no-room'); }
  c.say({ t: 'hello', role: 'hand', code: 'BBBB' });
  assert.equal(c.last().code, 'slow-down');
  const other = t.conn('6.6.6.6');
  other.say({ t: 'hello', role: 'hand', code: 'BBBB' });
  assert.equal(other.last().code, 'no-room');
});

test('rooms are saved and come back after a restart, mid-game', () => {
  const t = setup();
  const { ana, code, member } = screenAndHost(t);
  ana.say({ t: 'host', action: 'start', game: 'dominoes' });
  const saved = JSON.parse(JSON.stringify(t.rooms));
  assert.ok(!JSON.stringify(saved).includes('"conns"'));
  const t2 = setup();
  t2.rooms.load(saved);
  const back = t2.conn(); back.say({ t: 'hello', role: 'hand', code, member });
  const snap = back.last('snap');
  assert.equal(snap.phase, 'game');
  assert.deepEqual(snap.view.you.hand, ana.last('snap').view.you.hand);
});

test('names are cleaned', () => {
  assert.equal(cleanName('  <b>Ana</b>\u0007  María  '), 'bAna/b María');
  assert.equal(cleanName('x'.repeat(40)).length, 16);
  assert.equal(cleanName(undefined), '');
});
