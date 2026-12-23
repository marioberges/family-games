import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../games/dominoes/rules.js';
import { GameError } from '../games/errors.js';

const rng = (n) => Math.floor(Math.random() * n);
function seeded(seed) {
  let s = seed >>> 0;
  return (n) => { s = (s * 1664525 + 1013904223) >>> 0; return s % n; };
}

// A position built by hand: line, hands, whose turn. Not a full set; the rules
// only look at what is on the table.
function position({ line, hands, turn, opts = {}, events = [] }) {
  const st = R.setup({ rng });
  Object.assign(st, { line: line.map((t) => [...t]), root: 0, hands: hands.map((h) => h.map((t) => [...t])),
    turn, firstHand: false, events, phase: 'play' });
  Object.assign(st.opts, opts);
  return st;
}

test('the first hand opens with the double six, from whoever holds it', () => {
  for (let i = 0; i < 20; i++) {
    const st = R.setup({ rng });
    assert.ok(st.hands[st.turn].some((t) => t[0] === 6 && t[1] === 6));
    assert.deepEqual(R.legal(st, st.turn).map((m) => m.tile), [[6, 6]]);
    for (let s = 0; s < 4; s++) if (s !== st.turn) assert.deepEqual(R.legal(st, s), []);
  }
});

test('the deal uses all 28 tiles once, 7 each', () => {
  const st = R.setup({ rng });
  const all = st.hands.flat().map((t) => t.join());
  assert.equal(all.length, 28);
  assert.equal(new Set(all).size, 28);
  assert.ok(st.hands.every((h) => h.length === 7));
});

test('refused moves: wrong turn, a tile you lack, a tile that does not fit', () => {
  const st = position({ line: [[3, 5]], hands: [[[1, 2], [5, 6]], [[0, 0]], [[0, 1]], [[0, 2]]], turn: 0 });
  assert.throws(() => R.act(st, 1, { type: 'play', tile: [0, 0] }), (e) => e instanceof GameError && e.code === 'not-your-turn');
  assert.throws(() => R.act(st, 0, { type: 'play', tile: [4, 4] }), (e) => e.code === 'no-tile');
  assert.throws(() => R.act(st, 0, { type: 'play', tile: [1, 2] }), (e) => e.code === 'does-not-fit');
});

test('a tile that fits both ends needs an end; one that fits one end does not', () => {
  const st = position({ line: [[3, 5]], hands: [[[3, 5], [5, 6], [1, 1]], [[0, 0]], [[0, 1]], [[0, 2]]], turn: 0 });
  assert.throws(() => R.act(st, 0, { type: 'play', tile: [3, 5] }), (e) => e.code === 'pick-end');
  R.act(st, 0, { type: 'play', tile: [6, 5] });                 // either order of pips is fine
  assert.deepEqual(st.line, [[3, 5], [5, 6]]);
});

test('playing on the left keeps the line joined and the root in place', () => {
  const st = position({ line: [[3, 5]], hands: [[[1, 3], [6, 6]], [[0, 0]], [[0, 1]], [[0, 2]]], turn: 0 });
  R.act(st, 0, { type: 'play', tile: [1, 3], end: 'L' });
  assert.deepEqual(st.line, [[1, 3], [3, 5]]);
  assert.equal(st.root, 1);
});

test('players with nothing to play pass at once, and play moves on', () => {
  // After 0 plays [5,6]: ends 3 and 6. Seat 1 has no 3 or 6, seat 2 has a 6.
  const st = position({ line: [[3, 5]], hands: [[[5, 6], [1, 1]], [[0, 0], [0, 1]], [[6, 2], [2, 2]], [[4, 4]]], turn: 0 });
  R.act(st, 0, { type: 'play', tile: [5, 6] });
  assert.equal(st.turn, 2);
  assert.deepEqual(st.events.slice(-1), [{ k: 'pass', s: 1 }]);
});

test('domino: the winners score every pip left, partner included', () => {
  const st = position({ line: [[3, 4]], hands: [[[4, 6]], [[1, 1]], [[2, 3]], [[6, 6]]], turn: 0 });
  R.act(st, 0, { type: 'play', tile: [4, 6] });
  assert.equal(st.phase, 'handOver');
  assert.equal(st.result.reason, 'domino');
  assert.equal(st.result.winner, 0);
  assert.equal(st.result.points, 2 + 5 + 12);
  assert.deepEqual(st.scores, [19, 0]);
  assert.equal(st.leader, 0);
});

test('capicú: a non-double that fits both different ends earns the bonus', () => {
  const st = position({ line: [[3, 5]], hands: [[[3, 5]], [[1, 1]], [[0, 0]], [[0, 1]]], turn: 0 });
  R.act(st, 0, { type: 'play', tile: [3, 5], end: 'R' });
  assert.deepEqual(st.result.bonuses, [{ kind: 'capicu', pts: 25 }]);
  assert.equal(st.scores[0], 3 + 25);
});

test('no capicú when the ends match, or the last tile is a double', () => {
  let st = position({ line: [[3, 4], [4, 3]], hands: [[[3, 6]], [[1, 1]], [[0, 0]], [[0, 1]]], turn: 0 });
  R.act(st, 0, { type: 'play', tile: [3, 6] });
  assert.deepEqual(st.result.bonuses, []);
  st = position({ line: [[3, 4], [4, 3]], hands: [[[3, 3]], [[1, 1]], [[0, 0]], [[0, 1]]], turn: 0 });
  R.act(st, 0, { type: 'play', tile: [3, 3] });
  assert.deepEqual(st.result.bonuses, []);
  st = position({ line: [[3, 5]], hands: [[[3, 5]], [[1, 1]], [[0, 0]], [[0, 1]]], turn: 0, opts: { capicu: 0 } });
  R.act(st, 0, { type: 'play', tile: [3, 5], end: 'R' });
  assert.deepEqual(st.result.bonuses, []);
});

// Seat 0 plays 5|5, leaving ends 5 and 5 with no 5 left anywhere: blocked.
const blocked = (opts, h3 = [[3, 4]]) => position({
  line: [[5, 1], [1, 5]], turn: 0, opts,
  hands: [[[5, 5], [6, 6]], [[0, 1]], [[2, 2]], h3],
});

test('tranque, team rule: the lower team total wins; the winner scores the other three hands', () => {
  const st = blocked({ tranque: 'teams' });
  R.act(st, 0, { type: 'play', tile: [5, 5] });
  assert.equal(st.result.reason, 'tranque');
  assert.equal(st.result.locker, 0);
  assert.deepEqual(st.result.teamPips, [16, 8]);
  assert.equal(st.result.winner, 1);               // team 2's player with fewer pips
  assert.equal(st.result.points, 12 + 4 + 7);
  assert.deepEqual(st.scores, [0, 23]);
  assert.equal(st.leader, 1);
});

test('tranque, team rule: a tie goes to the team that blocked', () => {
  const st = blocked({ tranque: 'teams' }, [[6, 6], [1, 2]]);   // teams 16 and 16
  R.act(st, 0, { type: 'play', tile: [5, 5] });
  assert.equal(st.result.team, 0);
  assert.equal(st.result.winner, 2);                // seat 2 holds 4 pips, seat 0 holds 12
});

test('tranque, locker rule: only the blocker and the rival on their right are compared', () => {
  let st = blocked({ tranque: 'locker' });
  R.act(st, 0, { type: 'play', tile: [5, 5] });
  assert.equal(st.result.winner, 1);                // 1 pip beats 12
  st = position({ line: [[5, 1], [1, 5]], turn: 0, opts: { tranque: 'locker' },
    hands: [[[5, 5], [0, 1]], [[6, 6]], [[6, 5]], [[6, 4]]] });
  // 6|5 in seat 2 can play: not blocked. Give seat 2 no 5 instead.
  st.hands[2] = [[6, 4]];
  R.act(st, 0, { type: 'play', tile: [5, 5] });
  assert.equal(st.result.winner, 0);                // 1 pip against 12
  st = position({ line: [[5, 1], [1, 5]], turn: 0, opts: { tranque: 'locker' },
    hands: [[[5, 5], [3, 3]], [[2, 4]], [[0, 0]], [[0, 1]]] });
  R.act(st, 0, { type: 'play', tile: [5, 5] });
  assert.equal(st.result.winner, 0);                // 6 against 6: the blocker wins
});

test('paso corrido: optional bonus when the other three pass and you play again', () => {
  const st = position({ line: [[2, 3]], turn: 0, opts: { pasoCorrido: 25 },
    hands: [[[3, 4], [4, 4], [1, 1]], [[0, 0]], [[0, 1]], [[0, 0]]] });
  R.act(st, 0, { type: 'play', tile: [3, 4] });       // ends 2 and 4: seats 1, 2, 3 pass
  assert.equal(st.turn, 0);
  R.act(st, 0, { type: 'play', tile: [4, 4] });
  assert.ok(st.events.some((e) => e.k === 'bonus' && e.kind === 'paso-corrido' && e.s === 0 && e.pts === 25));
  assert.equal(st.scores[0], 25);
});

test('later hands: the last winner opens with any tile', () => {
  const st = position({ line: [[3, 4]], hands: [[[4, 6]], [[1, 1]], [[2, 3]], [[6, 6]]], turn: 0 });
  R.act(st, 0, { type: 'play', tile: [4, 6] });
  R.control(st, { type: 'next' }, { rng });
  assert.equal(st.phase, 'play');
  assert.equal(st.handNo, 2);
  assert.equal(st.turn, 0);
  assert.equal(R.legal(st, 0).length, 7);
});

test('the shared screen never sees a hand during play; each seat sees only its own', () => {
  const st = R.setup({ rng });
  const pub = R.view(st, null);
  assert.equal(pub.you, null);
  assert.equal(pub.result, null);
  assert.deepEqual(pub.counts, [7, 7, 7, 7]);
  const tiles = JSON.stringify({ line: pub.line, events: pub.events, ends: pub.ends });
  assert.equal(tiles, JSON.stringify({ line: [], events: [], ends: null }));
  assert.deepEqual(Object.keys(pub).sort(), ['counts', 'ends', 'events', 'firstHand', 'handNo', 'leader',
    'line', 'opts', 'phase', 'result', 'root', 'scores', 'turn', 'you']);
  const mine = R.view(st, 1);
  assert.deepEqual(mine.you.hand, st.hands[1]);
  const { you, scores, ...rest } = mine;
  assert.deepEqual(Object.keys(you).sort(), ['hand', 'legal', 'seat', 'team']);
  const s = JSON.stringify(rest);
  for (const t of st.hands[3]) assert.ok(!s.includes(`[${t[0]},${t[1]}]`));
});

test('computer players finish whole matches; tiles are never lost or doubled', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = seeded(seed);
    let st = R.setup({ rng: r, options: { pasoCorrido: 25 } });
    let hands = 0, guard = 0;
    while (st.phase !== 'matchOver') {
      if (st.phase === 'handOver') { R.control(st, { type: 'next' }, { rng: r }); hands++; continue; }
      const s = R.turn(st);
      R.act(st, s, R.bot(st, s), { rng: r });
      const onTable = st.line.length + st.hands.reduce((n, h) => n + h.length, 0);
      assert.equal(onTable, 28);
      for (let i = 1; i < st.line.length; i++) assert.equal(st.line[i - 1][1], st.line[i][0]);
      assert.ok(++guard < 5000);
    }
    assert.ok(Math.max(...st.scores) >= 200, `seed ${seed}`);
    assert.ok(hands >= 1);
    const again = R.control(st, { type: 'next' }, { rng: r });
    assert.deepEqual(again.scores, [0, 0]);
    assert.equal(again.firstHand, true);
  }
});
