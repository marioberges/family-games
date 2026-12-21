// Dominican dominoes: four players in two teams, partners opposite, a
// double-six set dealt out in full (no boneyard), first team to 200.
//
// Sources (read 7 Dec 2026):
//   https://www.dobleseis.com/guides/dominican-dominoes-rules  (the family's pick)
//   https://rdomino.com/reglas  (for the details the first page leaves open)
//
// Where the two differ, the house options below choose, and the defaults
// follow dobleseis.com. Everything is plain JSON so a room can be saved and
// reloaded mid-game.

import { GameError } from '../errors.js';

export const DEFAULTS = Object.freeze({
  target: 200,          // first team to reach this wins the match
  tranque: 'teams',     // blocked hand: 'teams' = lower team total wins (dobleseis);
                        //   'locker' = the player who blocked against the rival on their right (rdomino)
  capicu: 25,           // bonus for closing with a non-double that fits both (different) ends; 0 = off
  pasoCorrido: 0,       // bonus when the other three pass and you play again; 0 = off
});

export const SEATS = 4;
export const team = (seat) => seat % 2;          // seats 0 & 2 against 1 & 3
export const next = (seat) => (seat + 1) % SEATS; // counterclockwise: the rival on your right

const ALL = [];
for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) ALL.push([a, b]);

const pips = (hand) => hand.reduce((n, t) => n + t[0] + t[1], 0);
const same = (t, u) => (t[0] === u[0] && t[1] === u[1]) || (t[0] === u[1] && t[1] === u[0]);
const byValue = (t, u) => (t[0] - u[0]) || (t[1] - u[1]);

function cleanOptions(o = {}) {
  const opts = { ...DEFAULTS };
  if (Number.isInteger(o.target) && o.target >= 50 && o.target <= 1000) opts.target = o.target;
  if (o.tranque === 'teams' || o.tranque === 'locker') opts.tranque = o.tranque;
  for (const k of ['capicu', 'pasoCorrido']) {
    if (Number.isInteger(o[k]) && o[k] >= 0 && o[k] <= 100) opts[k] = o[k];
  }
  return opts;
}

function shuffleDeal(rng) {
  const d = ALL.map((t) => [...t]);
  for (let i = d.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return [0, 1, 2, 3].map((p) => d.slice(p * 7, p * 7 + 7));
}

// ctx.rng(n) returns an integer in [0, n). ctx.deal (tests only) fixes the hands.
export function setup(ctx = {}) {
  const st = {
    v: 1,
    opts: cleanOptions(ctx.options),
    scores: [0, 0],
    handNo: 0,
    firstHand: true,
    phase: 'play',
    hands: null, line: [], root: 0, turn: null, leader: null,
    events: [], result: null,
  };
  return newHand(st, ctx);
}

function newHand(st, ctx) {
  const hands = ctx.deal ? ctx.deal.map((h) => h.map((t) => [...t])) : shuffleDeal(ctx.rng);
  if (hands.length !== SEATS || hands.some((h) => h.length !== 7)) throw new Error('bad deal');
  st.hands = hands.map((h) => h.sort(byValue));
  st.line = []; st.root = 0; st.events = []; st.result = null; st.phase = 'play';
  st.handNo += 1;
  if (st.firstHand) st.leader = st.hands.findIndex((h) => h.some((t) => t[0] === 6 && t[1] === 6));
  st.turn = st.leader;
  return st;
}

const ends = (st) => (st.line.length ? [st.line[0][0], st.line[st.line.length - 1][1]] : null);

// The tiles a seat may play now, each with the ends it fits ('L', 'R').
export function legal(st, seat) {
  if (st.phase !== 'play' || seat !== st.turn) return [];
  const hand = st.hands[seat];
  const out = [];
  if (!st.line.length) {
    hand.forEach((t, i) => {
      // The first hand of a match opens with the double six.
      if (!st.firstHand || (t[0] === 6 && t[1] === 6)) out.push({ i, tile: [...t], ends: ['L'] });
    });
    return out;
  }
  const [L, R] = ends(st);
  hand.forEach((t, i) => {
    const e = [];
    if (t.includes(L)) e.push('L');
    if (t.includes(R) && (L !== R || !e.length)) e.push('R');
    if (e.length) out.push({ i, tile: [...t], ends: e });
  });
  return out;
}

export function turn(st) {
  return st.phase === 'play' ? st.turn : null;
}

export function act(st, seat, action, ctx = {}) {
  if (st.phase !== 'play') throw new GameError('not-now', 'The hand is over.');
  if (seat !== st.turn) throw new GameError('not-your-turn', 'It is not your turn.');
  if (!action || action.type !== 'play' || !Array.isArray(action.tile)) throw new GameError('bad-action');
  const hand = st.hands[seat];
  const move = legal(st, seat).find((m) => same(m.tile, action.tile));
  if (!move) {
    if (!hand.some((t) => same(t, action.tile))) throw new GameError('no-tile', 'You do not have that tile.');
    throw new GameError('does-not-fit', 'That tile does not fit.');
  }
  let end = action.end;
  if (!move.ends.includes(end)) {
    if (move.ends.length === 1) end = move.ends[0];
    else throw new GameError('pick-end', 'Choose which end to play on.');
  }
  const before = ends(st);
  const t = hand[move.i];
  let placed;
  if (!st.line.length) { placed = [t[0], t[1]]; st.line.push(placed); st.root = 0; }
  else if (end === 'L') { placed = t[1] === before[0] ? [t[0], t[1]] : [t[1], t[0]]; st.line.unshift(placed); st.root += 1; }
  else { placed = t[0] === before[1] ? [t[0], t[1]] : [t[1], t[0]]; st.line.push(placed); }
  hand.splice(move.i, 1);
  st.events.push({ k: 'play', s: seat, t: placed, e: end });

  // Paso corrido: the other three passed, and this seat plays again.
  const ev = st.events;
  if (st.opts.pasoCorrido > 0 && ev.length >= 5) {
    const [p, a, b, c] = ev.slice(-5, -1);
    if (p.k === 'play' && p.s === seat && [a, b, c].every((x) => x.k === 'pass' && x.s !== seat)) {
      st.scores[team(seat)] += st.opts.pasoCorrido;
      ev.push({ k: 'bonus', s: seat, kind: 'paso-corrido', pts: st.opts.pasoCorrido });
    }
  }

  if (!hand.length) {
    const capicu = st.opts.capicu > 0 && before && t[0] !== t[1] && before[0] !== before[1]
      && t.includes(before[0]) && t.includes(before[1]);
    return finish(st, { reason: 'domino', winner: seat, capicu });
  }
  st.turn = next(seat);
  return autoPass(st, seat);
}

// Seats with nothing to play pass at once. Four passes in a row: tranque.
function autoPass(st, locker) {
  for (let passes = 0; passes < SEATS; passes++) {
    if (legal(st, st.turn).length) return st;
    st.events.push({ k: 'pass', s: st.turn });
    st.turn = next(st.turn);
  }
  return finish(st, { reason: 'tranque', locker });
}

function finish(st, { reason, winner, locker, capicu }) {
  const counts = st.hands.map(pips);
  const teamPips = [counts[0] + counts[2], counts[1] + counts[3]];
  if (reason === 'tranque') {
    const rival = next(locker);
    if (st.opts.tranque === 'locker') {
      winner = counts[rival] < counts[locker] ? rival : locker;
    } else {
      const lt = team(locker);
      const winTeam = teamPips[1 - lt] < teamPips[lt] ? 1 - lt : lt; // a tie goes to the team that blocked
      // The winning team's player with fewer pips; on a tie, the one nearer the locker.
      const order = [locker, next(locker), next(next(locker)), next(next(next(locker)))].filter((s) => team(s) === winTeam);
      winner = counts[order[1]] < counts[order[0]] ? order[1] : order[0];
    }
  }
  const points = counts.reduce((n, c, s) => (s === winner ? n : n + c), 0);
  const bonuses = [];
  if (capicu) bonuses.push({ kind: 'capicu', pts: st.opts.capicu });
  const wt = team(winner);
  st.scores[wt] += points + bonuses.reduce((n, b) => n + b.pts, 0);
  st.result = {
    reason, winner, team: wt, points, bonuses,
    locker: reason === 'tranque' ? locker : null,
    pips: counts, teamPips,
    hands: st.hands.map((h) => h.map((x) => [...x])),
  };
  st.leader = winner;           // the hand's winner opens the next one, with any tile
  st.firstHand = false;
  st.turn = null;
  const top = st.scores[0] === st.scores[1] ? wt : (st.scores[0] > st.scores[1] ? 0 : 1);
  if (st.scores[top] >= st.opts.target) { st.phase = 'matchOver'; st.result.matchWinner = top; }
  else st.phase = 'handOver';
  return st;
}

// The host moves things along between hands.
export function control(st, action, ctx = {}) {
  if (action?.type !== 'next') throw new GameError('bad-action');
  if (st.phase === 'handOver') return newHand(st, ctx);
  if (st.phase === 'matchOver') return setup({ ...ctx, options: st.opts });
  throw new GameError('not-now', 'The hand is still being played.');
}

// A plain computer player: play the heaviest tile, doubles first.
export function bot(st, seat) {
  const moves = legal(st, seat);
  if (!moves.length) return null;
  const score = (m) => (m.tile[0] === m.tile[1] ? 100 : 0) + m.tile[0] + m.tile[1];
  moves.sort((a, b) => score(b) - score(a));
  return { type: 'play', tile: moves[0].tile, end: moves[0].ends[0] };
}

// What one seat may see (seat = null: the shared screen). Other hands stay
// hidden until the hand is over.
export function view(st, seat) {
  const open = st.phase !== 'play';
  const v = {
    phase: st.phase,
    handNo: st.handNo,
    scores: [...st.scores],
    opts: { ...st.opts },
    line: st.line.map((t) => [...t]),
    root: st.root,
    ends: ends(st),
    turn: st.turn,
    leader: st.leader,
    firstHand: st.firstHand,
    counts: st.hands.map((h) => h.length),
    events: st.events.slice(-12).map((e) => ({ ...e, t: e.t ? [...e.t] : undefined })),
    result: open && st.result ? structuredClone(st.result) : null,
    you: null,
  };
  if (Number.isInteger(seat) && seat >= 0 && seat < SEATS) {
    v.you = {
      seat,
      team: team(seat),
      hand: st.hands[seat].map((t) => [...t]),
      legal: legal(st, seat).map((m) => ({ tile: m.tile, ends: m.ends })),
    };
  }
  return v;
}
