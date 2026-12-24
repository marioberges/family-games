import { boot, ok, eq, report } from "./harness.mjs";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
import { checkZoomLock } from "./zoomlock.mjs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
const GAMES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "games");
const DIR = path.join(GAMES, "romp");
const KEY = "romp:world:v1";
const BOOK_KEY = "romp:book:v1";

/* Romp loads planck.min.js from its own folder. The rig boots a copy with the
   library inlined, so it needs no file loading. Planck's own "use strict" is
   respaced so the probe lands in the game's scope, not the library's.
   Every call is awaited so this suite also runs under a browser-backed rig. */
let html = fs.readFileSync(path.join(DIR, "index.html"), "utf8");
const lib = fs.readFileSync(path.join(DIR, "planck.min.js"), "utf8").split('"use strict";').join('"use strict" ;');
const TAG = '<script src="planck.min.js"></script>';
ok(html.includes(TAG), "index.html loads planck.min.js from its own folder");
ok(!lib.includes("</script"), "the library can be inlined for the test");
ok(fs.readFileSync(path.join(DIR, "sw.js"), "utf8").includes('"./planck.min.js"'), "sw.js precaches planck.min.js");
html = html.replace(TAG, () => "<script>" + lib + "</script>");
const FILE = path.join(os.tmpdir(), "romp-under-test.html");
fs.writeFileSync(FILE, html);

const quiet = errs => errs.filter(e => !/getContext|Not implemented: HTMLCanvasElement/i.test(e));

/* ---- doodles, in pad units (0..1000), as the pad stores them ---- */
const W10 = 160;  // pen width x 10
const stroke = (pts, c = 0) => ({c, p: pts.flatMap(([x, y]) => [Math.round(x), Math.round(y), W10])});
const ring = (cx, cy, rx, ry = rx, n = 48) =>
  Array.from({length: n + 1}, (_, i) => [cx + rx * Math.cos(i / n * 2 * Math.PI), cy + ry * Math.sin(i / n * 2 * Math.PI)]);
const line = (x0, y0, x1, y1, n = 16) => Array.from({length: n + 1}, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]);
const D = {
  ball:  [stroke(ring(500, 500, 130)), stroke(ring(460, 470, 10, 10, 8)), stroke(ring(540, 470, 10, 10, 8))],
  stick: [stroke(ring(500, 250, 55)), stroke(line(500, 305, 500, 620)), stroke(line(500, 400, 410, 500)),
          stroke(line(500, 400, 590, 500)), stroke(line(500, 620, 430, 820)), stroke(line(500, 620, 570, 820))],
  worm:  [stroke([...line(120, 520, 880, 520, 40), ...line(880, 520, 880, 590, 4), ...line(880, 590, 120, 590, 40), ...line(120, 590, 120, 520, 4)])],
  box:   [stroke([...line(380, 380, 640, 380), ...line(640, 380, 640, 620), ...line(640, 620, 380, 620), ...line(380, 620, 380, 380)])],
  mouse: [stroke(ring(500, 500, 55)), stroke(ring(460, 440, 18, 18, 12)), stroke(ring(540, 440, 18, 18, 12))],
  dot:   [{c: 2, p: [500, 500, 120]}]
};
const J = x => JSON.stringify(x);

/* ---- boot ---- */
let g = await boot(FILE);
eq(quiet(g.errors), [], "boots without error");
await g.ev("paused = true");
ok(await g.ev("typeof P.World === 'function' && typeof P.Polygon === 'function'"), "Planck is loaded");
eq(await g.ev("chars.length"), 0, "a fresh world is empty");
eq(await g.ev("layoutId"), "ledges", "and starts on the Ledges");
ok(await g.ev("!document.getElementById('hint').classList.contains('gone')"), "with a hint saying what to do");
eq(await g.ev("[...document.querySelectorAll('[data-layout]')].map(b => b.dataset.layout)"), ["ledges", "gap", "burrow"], "three places to pick from");

/* ---- the places ---- */
const inside = `(pt, poly) => { let s = 0;
  for(let i = 0; i < poly.length; i++){ const a = poly[i], b = poly[(i + 1) % poly.length];
    const cr = (b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]);
    if(cr !== 0){ if(s && Math.sign(cr) !== s) return false; s = Math.sign(cr); } }
  return true; }`;
eq(await g.ev(`Object.values(LAYOUTS).flatMap(L => L.solids).filter(p => p.length < 3 ||
   p.some(([x, y]) => x < 0 || x > W || y < 0 || y > H)).length`), 0, "every solid sits inside the world");
eq(await g.ev(`(() => { const inside = ${inside};
   return Object.entries(LAYOUTS).filter(([k, L]) => L.solids.some(p => inside(L.star, p) || inside(L.spawn, p))).map(([k]) => k); })()`),
   [], "no star or spawn point is buried in the ground");
eq(await g.ev("Object.values(LAYOUTS).map(L => !!(L.guide && L.guide.value > 0 && L.about))"), [true, true, true], "each place has a size guide and a one-line description");
eq(await g.ev("Object.values(LAYOUTS).map(L => L.guide.kind + ': ' + /is this (tall|wide|low)$/.test(L.guide.label))"),
   ["step: true", "gap: true", "tunnel: true"], "each guide says in plain words what it measures");

/* ---- shape decides movement ---- */
const kinds = {};
for(const [name, strokes] of Object.entries(D)){
  kinds[name] = await g.ev(`(() => { const a = analyse(${J(strokes)}); return {style: movesFor(a.traits).style,
    n: a.hull.length, t: a.traits, convex: a.hull.every((p, i, h) => { const q = h[(i + 1) % h.length], r = h[(i + 2) % h.length];
      return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) >= -1e-6; }) }; })()`);
}
eq(kinds.ball.style, "roller", "a round doodle rolls");
eq(kinds.stick.style, "jumper", "a tall stick figure is a jumper");
eq(kinds.worm.style, "crawler", "a long flat doodle crawls");
eq(kinds.box.style, "hopper", "a squarish doodle hops");
ok(Object.values(kinds).every(k => k.n >= 3 && k.n <= 12 && k.convex), "every collider is convex with 3–12 corners (Planck's limit)");
ok(kinds.ball.t.solidity > .85, "a drawn ring is filled in, not hollow: solidity " + kinds.ball.t.solidity.toFixed(2));
ok(kinds.stick.t.solidity < .6, "a stick figure stays spindly: solidity " + kinds.stick.t.solidity.toFixed(2));
ok(Math.max(kinds.dot.t.w, kinds.dot.t.h) >= 29, "a single dot still makes a character big enough to see");
ok(kinds.mouse.t.h < 85, "a small doodle fits the Burrow's tunnel: " + kinds.mouse.t.h.toFixed(0) + " units tall");
ok(kinds.worm.t.w > 220, "a long doodle is longer than the Gap: " + kinds.worm.t.w.toFixed(0) + " units");

/* ---- the drawing card: Apple Pencil, and no marks from a resting palm ---- */
await g.ev("openCard()");
ok(await g.ev("cardOpen && !document.getElementById('card').hidden"), "the pencil button opens the drawing card");
ok(await g.ev("guideShows()"), "drawing for a place, the pad shows its size guide");
ok(await g.ev("(() => { tracePic = {width: 10, height: 10}; const on = guideShows(); tracePic = null; return !on; })()"), "but not over a photo being traced");
ok(await g.ev("document.getElementById('done').disabled"), "nothing drawn yet: 'Let it go!' waits");
await g.ev(`(() => { const r = pad.getBoundingClientRect();
  padDown({pointerId: 1, pointerType: "touch", clientX: r.left + 10, clientY: r.top + 10});
  padMove({pointerId: 1, pointerType: "touch", clientX: r.left + 60, clientY: r.top + 60});
  padUp({pointerId: 1}); })()`);
eq(await g.ev("strokes.length"), 1, "before any Pencil, a finger draws");
await g.ev(`(() => { const r = pad.getBoundingClientRect();
  padDown({pointerId: 2, pointerType: "pen", pressure: .9, clientX: r.left + 100, clientY: r.top + 100});
  padMove({pointerId: 2, pointerType: "pen", pressure: .9, clientX: r.left + 160, clientY: r.top + 150});
  padUp({pointerId: 2}); })()`);
eq(await g.ev("strokes.length"), 2, "the Pencil draws");
ok(await g.ev("strokes[1].p[2] > strokes[0].p[2]"), "a firm Pencil line is bolder than a finger line");
await g.ev(`(() => { const r = pad.getBoundingClientRect();
  padDown({pointerId: 3, pointerType: "touch", clientX: r.left + 200, clientY: r.top + 200});
  padMove({pointerId: 3, pointerType: "touch", clientX: r.left + 260, clientY: r.top + 260});
  padUp({pointerId: 3}); })()`);
eq(await g.ev("strokes.length"), 2, "once a Pencil has been used, a palm or finger leaves no mark");
ok(await g.ev("!document.getElementById('done').disabled"), "with something drawn, 'Let it go!' is ready");
await g.click("#done");
eq(await g.ev("[cardOpen, chars.length]"), [false, 1], "'Let it go!' closes the card and drops the doodle in");

/* ---- the eraser, and undo by whole actions ---- */
const drag = (id, type, pts) => `(() => { const r = pad.getBoundingClientRect(), w = r.width || padPx, h = r.height || padPx;
  const at = ([x, y]) => ({pointerId: ${id}, pointerType: "${type}", pressure: .5, clientX: r.left + x / PAD * w, clientY: r.top + y / PAD * h});
  const pts = ${J(pts)};
  padDown(at(pts[0])); for(const q of pts.slice(1)) padMove(at(q)); padUp(at(pts[pts.length - 1])); })()`;
await g.ev("closeCard(); openCard()");
await g.ev(drag(20, "pen", line(100, 500, 900, 500, 60)));
const full = await g.ev("strokes[0].p.length");
eq(await g.ev("[strokes.length, document.getElementById('undo').disabled]"), [1, false], "a line drawn; Undo is ready");
await g.click("#eraser");
eq(await g.ev("[erasing, document.getElementById('eraser').getAttribute('aria-pressed')]"), [true, "true"], "the eraser switches on");
await g.ev(drag(21, "pen", line(500, 380, 500, 620, 12)));
eq(await g.ev("strokes.length"), 2, "rubbing across the middle of a line splits it in two");
eq(await g.ev("strokes.every(s => { for(let i = 0; i < s.p.length; i += 3) if(Math.abs(s.p[i] - 500) < 20) return false; return true; })"), true,
   "and nothing is left where the eraser went");
await g.ev(drag(22, "pen", line(100, 100, 300, 120, 8)));
eq(await g.ev("[strokes.length, history.length]"), [2, 2], "rubbing where there's nothing changes nothing and adds no undo step");
await g.click("#undo");
eq(await g.ev("[strokes.length, strokes[0].p.length]"), [1, full], "Undo brings the whole line back");
await g.ev(drag(23, "pen", line(80, 500, 920, 500, 60)));
eq(await g.ev("[strokes.length, document.getElementById('done').disabled]"), [0, true], "rubbing along the whole line rubs it all out");
await g.click("#undo");
await g.ev("document.querySelectorAll('#swatches .sw')[2].click()");
eq(await g.ev("[erasing, colorIdx]"), [false, 2], "picking a colour puts the eraser away");
await g.click("#wipe");
eq(await g.ev("strokes.length"), 0, "Start over clears the pad");
await g.click("#undo");
eq(await g.ev("strokes.length"), 1, "and Undo brings it back");
await g.ev("closeCard()");

/* ---- the world runs ---- */
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c);
  ${J(Object.keys(D))}.forEach(k => spawn(${J(D)}[k])); })()`);
await g.ev("for(let i = 0; i < 900; i++) tick(STEP)");
eq(await g.ev(`chars.filter(c => { const p = c.body.getPosition();
  return !isFinite(p.x) || !isFinite(p.y) || toU(p.x) < 0 || toU(p.x) > W || toU(p.y) > H; }).length`),
   0, "after 15 s on the Ledges everyone is still inside the world");
ok(await g.ev("chars.every(c => c.sprite || !document.createElement('canvas').getContext)"), "each doodle has its cut-out sticker when there is a canvas");

/* ---- the Gap: a long doodle lies across it; the pit's spring throws you out ---- */
await g.ev("goTo('gap')");
eq(await g.ev("[layoutId, chars.length, chars.every(c => !!c.body)]"), ["gap", 6, true], "moving to the Gap brings everyone along");
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c);
  const w = spawn(${J(D.worm)}); w.held = true;
  w.body.setTransform(V(toM(800), toM(560)), 0); w.body.setLinearVelocity(V(0, 0)); })()`);
await g.ev("for(let i = 0; i < 180; i++) tick(STEP)");
ok(await g.ev("toU(chars[0].body.getPosition().y) < 660"), "a doodle longer than the gap rests across it as a bridge");
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c);
  const b = spawn(${J(D.ball)}); b.held = true;
  b.body.setTransform(V(toM(800), toM(700)), 0); b.body.setLinearVelocity(V(0, 0)); })()`);
eq(await g.ev(`(() => { let top = Infinity;
  for(let i = 0; i < 240; i++){ tick(STEP); top = Math.min(top, toU(chars[0].body.getPosition().y)); }
  return top < 640; })()`), true, "anything that falls in the pit is sprung back out above the cliffs");

/* ---- the Burrow: small enough fits through the tunnel ---- */
await g.ev("goTo('burrow')");
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c);
  const m = spawn(${J(D.mouse)}); m.body.setTransform(V(toM(500), toM(860)), 0);
  m.mood = {kind: "seek", t: 1e9}; m.dir = 1; })()`);
eq(await g.ev(`(() => { for(let i = 0; i < 60 * 40; i++){ tick(STEP);
    if(toU(chars[0].body.getPosition().x) > 1320) return true; chars[0].mood = {kind: "seek", t: 1e9}; }
  return toU(chars[0].body.getPosition().x); })()`), true, "a small doodle heading for the star gets through the tunnel");

/* ---- the doodle book: keep, name, change, drop in anywhere ---- */
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c); })()`);
eq(await g.ev("book.length"), 0, "the book starts empty");
await g.ev(`(() => { openCard(); strokes = ${J(D.ball)}; document.getElementById("nameIn").value = "  Bouncy   Bob "; syncCard(); })()`);
await g.click("#done");
eq(await g.ev("[book.length, book[0].name, chars.length, chars[0].bookId === book[0].id]"), [1, "Bouncy Bob", 1, true],
   "naming a doodle keeps it in the book, and the one dropped in belongs to that page");
await g.ev(`(() => { openCard(); strokes = ${J(D.dot)}; syncCard(); letItGo(); })()`);
eq(await g.ev("[book.length, chars.length, chars[1].bookId]"), [1, 2, null], "an unnamed doodle romps but isn't kept");
const bookSaved = JSON.parse(await g.ev("localStorage.getItem(BOOK_KEY)"));
eq([bookSaved.v, bookSaved.doodles.length, bookSaved.doodles[0].name], [await g.ev("BOOK_V"), 1, "Bouncy Bob"], "the book is saved under its own key, with a version");
await g.ev("openBook()");
eq(await g.ev("[...document.querySelectorAll('#shelf .dcard .dname')].map(n => n.textContent)"), ["Bouncy Bob"], "My doodles shows each kept doodle by name");
await g.click("#shelf .dcard .drop");
eq(await g.ev("[bookOpen, chars.length, chars[2].bookId === book[0].id]"), [false, 3, true], "'Drop in' closes the book and drops a copy into the place");
await g.ev(`(() => { const c = chars[2]; c.held = true; star.visible = true;
  c.body.setTransform(V(toM(star.x), toM(star.y)), 0); tick(STEP); })()`);
eq(await g.ev("[chars[2].stars, book[0].stars]"), [1, 1], "a star a kept doodle collects is counted on its page too");
await g.ev(`(() => { openBook(); document.querySelector("#shelf .dcard .edit").click(); })()`);
eq(await g.ev("[cardOpen, strokes.length, document.getElementById('nameIn').value]"), [true, 3, "Bouncy Bob"],
   "'Change' opens the drawing card with the doodle and its name");
await g.ev(`(() => { strokes.push(${J(D.stick[1])}); document.getElementById("nameIn").value = "Bob"; letItGo(); })()`);
eq(await g.ev("[book.length, book[0].name, book[0].strokes.length, book[0].stars, chars.length]"), [1, "Bob", 4, 1, 4],
   "changing it updates the same page (new drawing, new name, stars kept) and drops the new version in");
await g.ev("openWho(chars[1])");
ok(await g.ev("!document.getElementById('who').hidden && document.getElementById('whoKeep').textContent === 'Keep in my book'"),
   "pressing and holding a character opens its own card");
await g.ev("document.getElementById('whoName').value = 'Dot'");
await g.click("#whoKeep");
eq(await g.ev("[book.length, book[1].name, chars[1].bookId === book[1].id, document.getElementById('whoKeep').disabled]"), [2, "Dot", true, true],
   "'Keep in my book' keeps a character that's already romping");
await g.ev("document.getElementById('whoName').value = 'Dotty'; document.getElementById('whoName').dispatchEvent(new Event('input'))");
eq(await g.ev("book[1].name"), "Dotty", "renaming it on its card renames its page");
await g.ev(`(() => { const c = chars[1]; c.held = true; c.body.setTransform(V(toM(500), toM(700)), 0); })()`);
await g.click("#whoEdit");
eq(await g.ev("[cardOpen, !!editing && editing.charId === chars[1].id]"), [true, true], "'Change drawing' opens its drawing");
await g.ev(`(() => { strokes = ${J(D.mouse)}; letItGo(); })()`);
eq(await g.ev("[chars.length, chars.filter(c => c.bookId === book[1].id).length, Math.abs(toU(chars[chars.length - 1].body.getPosition().x) - 500) < 5]"),
   [4, 1, true], "the changed one takes the old one's place");
await g.ev("openWho(chars[0])");
await g.click("#whoHome");
eq(await g.ev("[chars.length, book.length, whoChar]"), [3, 2, null], "'Send home' takes it out of the world but not out of the book");
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c); save(); })()`);
eq(await g.ev("book.length"), 2, "clearing the world leaves the book alone");
await g.ev("openBook()");
await g.click("#shelf .dcard .remove");
eq(await g.ev("book.length"), 2, "removing from the book asks twice");
await g.click("#shelf .dcard .remove");
eq(await g.ev("[book.length, book[0].name, document.querySelectorAll('#shelf .dcard').length]"), [1, "Bob", 1], "and the second tap removes it");
await g.ev(`(() => { closeBook(); const c = spawn(${J(D.box)}, {bookId: book[0].id}); save(); })()`);
const keptBook = await g.ev("localStorage.getItem(BOOK_KEY)");
const keptWorld = await g.ev("localStorage.getItem(KEY)");
g.close();

g = await boot(FILE, {storage: {[BOOK_KEY]: keptBook, [KEY]: keptWorld}});
eq(quiet(g.errors), [], "boots with a book without error");
eq(await g.ev("[book.length, book[0].name, book[0].stars, chars.length, chars[0].bookId === book[0].id]"), [1, "Bob", 1, 1, true],
   "the book and the world's link to it survive a restart");
g.close();

const newerBook = JSON.stringify({v: 99, doodles: JSON.parse(keptBook).doodles, extra: 1});
g = await boot(FILE, {storage: {[BOOK_KEY]: newerBook}});
await g.ev(`(() => { paused = true; keepInBook(${J(D.dot)}, "New"); saveBook(); })()`);
eq([await g.ev("bookReadOnly"), await g.ev("localStorage.getItem(BOOK_KEY)")], [true, newerBook],
   "a book from a newer build is read-only here, never saved over");
g.close();
g = await boot(FILE);
await g.ev("paused = true; goTo('burrow')");

/* ---- saving ---- */
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c);
  spawn(${J(D.ball)}); spawn(${J(D.stick)}); spawn(${J(D.worm)}); chars[1].stars = 3; save(); })()`);
const saved = JSON.parse(await g.ev("localStorage.getItem(KEY)"));
eq([saved.v, saved.layout, saved.chars.length], [await g.ev("DATA_V"), "burrow", 3], "the world is saved with a version, the place and everyone in it");
ok(saved.chars.every(c => Array.isArray(c.strokes) && Number.isFinite(c.x) && Number.isFinite(c.y)), "each character keeps its strokes and where it was");
ok(JSON.stringify(saved).length < 60000, "three characters fit easily in storage: " + JSON.stringify(saved).length + " bytes");
await g.ev(`(() => { for(let i = 0; i < 14; i++) spawn(${J(D.dot)}); })()`);
eq(await g.ev("chars.length"), 12, "at most twelve characters: the oldest leaves to make room");
g.close();

g = await boot(FILE, {storage: {[KEY]: JSON.stringify(saved)}});
eq(quiet(g.errors), [], "boots from a saved world without error");
eq(await g.ev("[layoutId, chars.length, chars[1].stars, readOnly]"), ["burrow", 3, 3, false], "everyone comes back, stars and all");
eq(await g.ev("JSON.stringify(chars.map(c => c.strokes))"), JSON.stringify(saved.chars.map(c => c.strokes)), "drawn exactly as they were");
eq(await g.ev("document.getElementById('hint').classList.contains('gone')"), true, "no 'draw someone' hint when the world has people in it");
g.close();

const v1 = JSON.stringify({...saved, v: 1});
g = await boot(FILE, {storage: {[KEY]: v1}});
eq(await g.ev("[readOnly, chars.length]"), [false, 3], "a world saved by the first build (v1) loads");
await g.ev("paused = true; save()");
eq(JSON.parse(await g.ev("localStorage.getItem(KEY)")).v, await g.ev("DATA_V"), "and is saved back as the current version");
g.close();

const newer = JSON.stringify({...saved, v: 99, future: true});
g = await boot(FILE, {storage: {[KEY]: newer}});
eq(quiet(g.errors), [], "boots from a newer build's data without error");
eq(await g.ev("readOnly"), true, "data from a newer build makes this one read-only");
await g.ev("paused = true; spawn(" + J(D.dot) + "); save()");
eq(await g.ev("localStorage.getItem(KEY)"), newer, "and it never saves over it");
g.close();

g = await boot(FILE, {storage: {[KEY]: "{not json"}});
eq([quiet(g.errors).length, await g.ev("chars.length")], [0, 0], "unreadable saved data just means a fresh world");
g.close();

/* ---- the pad: the Pencil wins, a palm can't press buttons, Scribble stays out ---- */
const SQ_KEY = "romp:squiggle:v1";
g = await boot(FILE);
await g.ev("paused = true; openCard()");
await g.ev(`(() => { const r = pad.getBoundingClientRect();
  padDown({pointerId: 1, pointerType: "touch", clientX: r.left + 10, clientY: r.top + 10});
  padMove({pointerId: 1, pointerType: "touch", clientX: r.left + 80, clientY: r.top + 80});
  padDown({pointerId: 2, pointerType: "pen", pressure: .5, clientX: r.left + 200, clientY: r.top + 200});
  padMove({pointerId: 1, pointerType: "touch", clientX: r.left + 120, clientY: r.top + 120});
  padMove({pointerId: 2, pointerType: "pen", pressure: .5, clientX: r.left + 260, clientY: r.top + 240});
  padUp({pointerId: 1}); padUp({pointerId: 2}); })()`);
eq(await g.ev("[strokes.length, strokes[0].p[0] > 150, history.length]"), [1, true, 1],
   "a palm that lands first draws until the Pencil comes down; then its line is taken back and the Pencil draws");
const fire = (sel, type, pointerType, id) => `document.querySelector(${J(sel)}).dispatchEvent(new PointerEvent(${J(type)},
  {bubbles: true, cancelable: true, pointerType: ${J(pointerType)}, pointerId: ${id}}))`;
await g.ev(`(() => { ${fire("#pad", "pointerdown", "pen", 7)}; ${fire("#cancel", "pointerdown", "touch", 8)};
  ${fire("#pad", "pointerup", "pen", 7)}; ${fire("#cancel", "pointerup", "touch", 8)};
  document.getElementById("cancel").click(); })()`);
eq(await g.ev("cardOpen"), true, "a palm resting on 'Not now' while the Pencil draws doesn't close the card");
await g.ev("swallowUntil = 0; penLiftedAt = -1e9");
await g.ev(`(() => { ${fire("#swatches .sw:nth-child(3)", "pointerdown", "touch", 9)}; ${fire("#swatches .sw:nth-child(3)", "pointerup", "touch", 9)};
  document.querySelector("#swatches .sw:nth-child(3)").click(); })()`);
eq(await g.ev("colorIdx"), 2, "a real tap, away from the Pencil, still picks a colour");
eq(await g.ev(`["touchstart", "touchmove"].map(t => { const e = new Event(t, {bubbles: true, cancelable: true});
  pad.dispatchEvent(e); return e.defaultPrevented; })`), [true, true],
   "touches on the pad are cancelled, so Scribble doesn't hold back the Pencil");
eq(await g.ev("document.querySelectorAll('#swatches .sw').length"), 6, "six pens to pick from; graphite is only for squiggles");
g.close();

/* ---- More colours: a bigger palette behind one button ---- */
g = await boot(FILE);
await g.ev("paused = true; openCard()");
eq(await g.ev("[document.querySelectorAll('#swatches .sw').length, !!document.getElementById('moreBtn'), document.getElementById('morePal').hidden]"),
   [6, true, true], "the everyday six stay as they are, with a More colours button beside them, closed");
await g.click("#moreBtn");
eq(await g.ev("[moreOpen, document.getElementById('morePal').hidden, document.querySelectorAll('#palGrid .sw').length]"), [true, false, 18],
   "More colours opens a bigger palette over the pad");
eq(await g.ev("[...document.querySelectorAll('#palGrid .sw')].map(b => +b.dataset.i).every(i => i >= 7 && COLORS[i] && i !== SQ_INK)"), true,
   "the new colours come after graphite, so older drawings keep theirs");
await g.ev("document.querySelectorAll('#palGrid .sw')[0].click()");
eq(await g.ev("[colorIdx, moreOpen, document.getElementById('moreBtn').getAttribute('aria-pressed'), document.getElementById('moreBtn').classList.contains('picked')]"),
   [7, false, "true", true], "picking one closes the palette, and the button wears that colour");
eq(await g.ev("[...document.querySelectorAll('#swatches .sw')].some(b => b.getAttribute('aria-pressed') === 'true')"), false, "none of the six looks picked");
await g.ev(drag(1, "pen", [[200, 200], [400, 300]]));
eq(await g.ev("strokes[0].c"), 7, "and the line is drawn in it");
await g.click("#moreBtn");
await g.ev(drag(2, "pen", [[500, 500], [700, 700]]));
eq(await g.ev("[moreOpen, strokes.length]"), [false, 1], "a tap on the pad while the palette is open just closes it");
await g.ev("setEraser(true); document.getElementById('moreBtn').click(); document.querySelectorAll('#palGrid .sw')[17].click()");
eq(await g.ev("[erasing, colorIdx, colorOf(colorIdx)]"), [false, 24, "#FFFFFF"], "picking from the palette puts the eraser away too");
await g.ev("document.querySelectorAll('#swatches .sw')[1].click()");
eq(await g.ev("[colorIdx, document.getElementById('moreBtn').getAttribute('aria-pressed'), document.getElementById('moreBtn').classList.contains('picked')]"),
   [1, "false", false], "an everyday colour puts the button back to its rainbow");
await g.ev(`(() => { document.getElementById("nameIn").value = "Pinky"; strokes = [${J(stroke(ring(500, 500, 120), 7))}, ${J(stroke(line(440, 480, 560, 480), 19))}];
  syncCard(); letItGo(); save(); })()`);
const pinky = await g.ev("localStorage.getItem(BOOK_KEY)"), pinkyWorld = await g.ev("localStorage.getItem(KEY)");
await g.ev("openSqShelf(); openSqMake()");
eq(await g.ev("getComputedStyle(document.getElementById('moreBtn')).display"), "none", "making a squiggle for a friend is graphite only: no More colours");
await g.ev("closeCard(); openSquiggle()");
eq(await g.ev("[colorIdx, getComputedStyle(document.getElementById('moreBtn')).display !== 'none']"), [1, true], "finishing a squiggle has them all, and the colour comes back after");
g.close();
g = await boot(FILE, {storage: {[BOOK_KEY]: pinky, [KEY]: pinkyWorld}});
eq(await g.ev("[book[0].strokes.map(s => s.c), chars[0].strokes.map(s => s.c)]"), [[7, 19], [7, 19]], "new colours are kept in the book and the world");
g.close();

/* ---- Fill: tap inside a shape to pour colour into it ---- */
const tap = (id, x, y) => drag(id, "pen", [[x, y]]);
const fillCells = `(s => { let n = 0; for(let k = 0; k < s.f.length; k += 3) n += s.f[k + 2] - s.f[k + 1] + 1; return n; })`;
g = await boot(FILE);
await g.ev("paused = true; openCard()");
eq(await g.ev("[!!document.getElementById('fillBtn'), filling]"), [true, false], "a Fill tool beside the eraser, off to start with");
await g.ev(`(() => { strokes = [${J(stroke(ring(500, 500, 200, 200, 64)))}]; history = []; redrawPad(); syncCard(); })()`);
await g.click("#fillBtn");
await g.ev("document.querySelectorAll('#swatches .sw')[1].click()");
eq(await g.ev("[filling, colorIdx]"), [true, 1], "Fill on; picking a colour keeps it on");
await g.ev(tap(1, 500, 500));
eq(await g.ev("[strokes.length, strokes[1].c, isFill(strokes[1]), history.length]"), [2, 1, true, 1], "a tap inside a closed shape pours the colour in, as one undoable step");
const inRing = await g.ev(`(() => { const f = strokes[1].f; let out = 0, max = 0;
  for(let k = 0; k < f.length; k += 3) for(let i = f[k + 1]; i <= f[k + 2]; i++){
    const d = Math.hypot((i + .5) * FC - 500, (f[k] + .5) * FC - 500); max = Math.max(max, d); if(d > 200) out++; }
  return {out, max: Math.round(max), n: ${fillCells}(strokes[1])}; })()`);
ok(inRing.out === 0 && inRing.max > 180, "the colour fills the ring up to its line and stops there: reaches " + inRing.max + " of 200");
ok(inRing.n > 6000, "and fills it all: " + inRing.n + " cells");
await g.ev(tap(2, 700, 500));
eq(await g.ev("[strokes.length, history.length]"), [2, 1], "a tap right on a line pours nothing and isn't a step");
await g.ev(tap(3, 520, 480));
eq(await g.ev("[strokes.length, history.length]"), [2, 1], "nor is pouring the same colour again");
await g.ev("pickColor(9)");
await g.ev(tap(4, 520, 480));
eq(await g.ev(`[strokes.length, strokes[1].c, ${fillCells}(strokes[1]) === ${inRing.n}]`), [2, 9, true],
   "another colour poured on top replaces it, and the old fill is dropped rather than kept underneath");
await g.click("#undo");
eq(await g.ev("[strokes.length, strokes[1].c]"), [2, 1], "Undo brings the first colour back");
await g.click("#undo");
eq(await g.ev("strokes.length"), 1, "and Undo again takes the fill away");
await g.ev(tap(5, 900, 100));
eq(await g.ev(`(() => { const f = strokes[strokes.length - 1].f; let edge = false, inside = 0;
  for(let k = 0; k < f.length; k += 3){ if(f[k + 1] === 0 || f[k + 2] === FG - 1 || f[k] === 0) edge = true;
    for(let i = f[k + 1]; i <= f[k + 2]; i++) if(Math.hypot((i + .5) * FC - 500, (f[k] + .5) * FC - 500) < 180) inside++; }
  return [edge, inside]; })()`), [true, 0], "outside the ring, the colour fills the page around it but not inside");
await g.click("#undo");
await g.ev(`(() => { strokes = [${J(stroke(ring(500, 500, 200, 200, 64).slice(0, 56)))}]; history = []; redrawPad(); })()`);
await g.ev(tap(6, 500, 500));
eq(await g.ev(`(() => { const f = strokes[1].f; return f.some((v, k) => k % 3 === 0 && (v === 0 || v === FG - 1)) || f.some((v, k) => k % 3 && (v === 0 || v === FG - 1)); })()`),
   true, "a shape left open lets the colour spill out round the gap (allowed: Undo is there)");
await g.ev(`(() => { strokes = [${J(stroke(ring(500, 500, 200, 200, 64)))}]; history = []; pickColor(4); pourAt(500, 500, 4); })()`);
const before = await g.ev(`${fillCells}(strokes[1])`);
await g.ev("setEraser(true)");
eq(await g.ev("[erasing, filling]"), [true, false], "the eraser and Fill take turns");
await g.ev(drag(7, "pen", [[450, 500], [550, 500]]));
eq(await g.ev(`[strokes.length, ${fillCells}(strokes[1]) < ${before}, strokes[1].f.length > 3]`), [2, true, true], "the eraser rubs a hole in a fill too");
await g.ev("setFill(true)");
eq(await g.ev("[erasing, filling]"), [false, true], "and Fill puts the eraser away");
await g.ev(`(() => { setFill(false); setEraser(false); strokes = [${J(stroke(ring(500, 500, 200, 200, 64)))}]; pourAt(500, 500, 4);
  document.getElementById("nameIn").value = "Sunny"; syncCard(); letItGo(); save(); })()`);
eq(await g.ev("[chars.length, book[0].strokes.length, isFill(book[0].strokes[1])]"), [1, 2, true], "a filled doodle romps, and the book keeps its fill");
eq(await g.ev(`(() => { const plain = makeChar(${J([stroke(ring(500, 500, 200, 200, 64))])}); addBody(plain, 300, 300, 0);
  const m = [plain.body.getMass(), chars[0].body.getMass()]; world.destroyBody(plain.body); return m[1] > m[0] * 2; })()`),
   true, "filled ink has weight: the filled doodle is heavier than the empty one");
const sunnyBook = await g.ev("localStorage.getItem(BOOK_KEY)"), sunnyWorld = await g.ev("localStorage.getItem(KEY)");
eq([JSON.parse(sunnyBook).v, JSON.parse(sunnyWorld).v], [await g.ev("BOOK_V"), await g.ev("DATA_V")], "with fills, the book and the world are saved at their current versions");
eq(await g.ev("validStrokes([{c: 1, f: [1, 2]}]) || validStrokes([{c: 1, f: [1, 2, 3.5]}]) || validStrokes([{c: 1, f: [1, 2, 900]}])"), false,
   "a broken fill isn't let in");
g.close();
g = await boot(FILE, {storage: {[BOOK_KEY]: sunnyBook, [KEY]: sunnyWorld}});
eq(await g.ev("[book[0].strokes.length, isFill(chars[0].strokes[1]), chars[0].strokes[1].c]"), [2, true, 4], "fills come back after a restart");
g.close();
const v1book = JSON.stringify({v: 1, doodles: [{id: "dold", name: "Old", strokes: D.ball, stars: 2, made: 1}]});
g = await boot(FILE, {storage: {[BOOK_KEY]: v1book}});
await g.ev("paused = true; saveBook()");
eq([await g.ev("[bookReadOnly, book[0].name, book[0].hinges]"), JSON.parse(await g.ev("localStorage.getItem(BOOK_KEY)")).v], [[false, "Old", []], await g.ev("BOOK_V")],
   "a book from before fills and hinges loads, every page given an empty list of hinges, and is saved back at the current version");
await g.ev("openSqShelf(); openSquiggle()");
const sqFill = await g.ev(`(() => { const b = sqBase; strokes = []; setFill(true); pickColor(2);
  const before = strokes.length;
  for(let x = 100; x <= 900 && strokes.length === before; x += 50) for(let y = 100; y <= 900 && strokes.length === before; y += 50) pourAt(x, y, 2);
  return strokes.length; })()`);
eq(sqFill, 1, "in Squiggle, colour can be poured too, and the squiggle's own lines hold it in");
eq(await g.ev("sqBase.every(s => !isFill(s))"), true, "the squiggle itself never changes");
await g.ev(`(() => { strokes.push(${J(stroke(line(100, 100, 200, 200)))}); saveSq(); letItGo(); })()`);
eq(await g.ev("[sqData.drawings.length, isFill(sqData.drawings[0].strokes[0])]"), [1, true], "a finished squiggle keeps its fill");
await g.click("#sqSend");
eq(await g.ev("book[book.length - 1].strokes.some(isFill)"), true, "and takes it to the doodle book");
await g.ev("closeSqView(); openSqMake()");
eq(await g.ev("getComputedStyle(document.getElementById('fillBtn')).display"), "none", "making a squiggle for a friend: no Fill");
g.close();

/* ---- Ink has weight: a fill moves the centre of mass ---- */
g = await boot(FILE);
await g.ev("paused = true; goTo('burrow')");
const RING = [stroke(ring(500, 500, 150, 150, 64))];
const ringFill = (pred) => `(() => { const st = ${J(RING)}; const f = [];
  for(let j = 0; j < FG; j++){ let a = -1;
    for(let i = 0; i <= FG; i++){ const x = (i + .5) * FC, y = (j + .5) * FC;
      const on = i < FG && Math.hypot(x - 500, y - 500) < 140 && (${pred});
      if(on && a < 0) a = i; else if(!on && a >= 0){ f.push(j, a, i - 1); a = -1; } } }
  return st.concat([{c: 1, f}]); })()`;
const com = await g.ev(`(() => { const out = {};
  for(const [k, s] of Object.entries({plain: ${J(RING)}, bottom: ${ringFill("y > 500")}, left: ${ringFill("x < 500")}, all: ${ringFill("true")}})){
    const c = makeChar(s); addBody(c, 800, 400, 0);
    const lc = c.body.getLocalCenter(); out[k] = {x: toU(lc.x), y: toU(lc.y), m: c.body.getMass(), I: c.body.getInertia()};
    world.destroyBody(c.body); }
  return out; })()`);
ok(Math.abs(com.plain.x) < .5 && Math.abs(com.plain.y) < .5, "an empty ring balances in its middle");
ok(com.bottom.y > 8 && Math.abs(com.bottom.x) < 1.5, "filled at the bottom, its weight sits low: " + com.bottom.y.toFixed(1) + " units down");
ok(com.left.x < -8 && Math.abs(com.left.y) < 1.5, "filled on the left, it sits left: " + com.left.x.toFixed(1) + " units");
ok(Math.abs(com.all.x) < 1.5 && Math.abs(com.all.y) < 1.5 && com.all.m > com.bottom.m && com.bottom.m > com.plain.m * 1.5,
   "filled all over, it balances in the middle again, and is the heaviest");
ok(com.bottom.I > com.plain.I, "and harder to spin");
const kinds2 = await g.ev(`(() => { const out = {};
  for(const [k, s] of Object.entries({plain: ${J(RING)}, bottom: ${ringFill("y > 500")}, top: ${ringFill("y < 500")}, left: ${ringFill("x < 500")}, all: ${ringFill("true")}})){
    const c = makeChar(s); out[k] = [c.mv.style, Math.round(c.rest * 10) / 10]; }
  return out; })()`);
eq(kinds2, {plain: ["roller", 0], bottom: ["weeble", 0], top: ["weeble", 3.1], left: ["weeble", -1.6], all: ["roller", 0]},
   "a round doodle weighted off centre is a weeble that stands with its heavy side down; filled evenly, it still rolls");
const settle = await g.ev(`(() => { const out = {};
  for(const [k, s] of Object.entries({plain: ${J(RING)}, weeble: ${ringFill("y < 500")}})){
    for(const c of chars.slice()) removeChar(c);
    const c = spawn(s);
    c.body.setTransform(V(toM(300), toM(900 - 52)), 0); c.body.setLinearVelocity(V(0, 0));
    let sum = 0, n = 0;
    for(let i = 0; i < 60 * 10; i++){ c.mood = {kind: "rest", t: 9}; tick(STEP); if(i >= 60 * 6){ sum += Math.cos(c.body.getAngle()); n++; } }
    out[k] = sum / n;
  }
  return out; })()`);
ok(settle.weeble < -.6, "dropped in with its heavy side up, a weeble turns itself over: cos(angle) " + settle.weeble.toFixed(2));
const lean = await g.ev(`(() => { const out = {};
  const box = ${J([stroke(ring(500, 500, 100, 150, 64))])}, f = [];
  for(let j = 0; j < FG; j++){ let a = -1; for(let i = 0; i <= FG; i++){ const x = (i + .5) * FC, y = (j + .5) * FC;
    const on = i < FG && x < 500 && ((x - 500) / 92) ** 2 + ((y - 500) / 142) ** 2 < 1; if(on && a < 0) a = i; else if(!on && a >= 0){ f.push(j, a, i - 1); a = -1; } } }
  for(const [k, s] of Object.entries({plain: box, left: box.concat([{c: 3, f}])})){
    for(const c of chars.slice()) removeChar(c);
    const c = spawn(s); c.body.setTransform(V(toM(300), toM(840)), 0); c.body.setLinearVelocity(V(0, 0));
    let sum = 0, n = 0;
    for(let i = 0; i < 60 * 8; i++){ c.mood = {kind: "rest", t: 9}; c.hopT = 9; tick(STEP); if(i >= 60 * 4){ sum += normAngle(c.body.getAngle()); n++; } }
    out[k] = [c.mv.style, sum / n];
  }
  return out; })()`);
eq([lean.plain[0], lean.left[0]], ["hopper", "hopper"], "a tall oval filled down one side still hops");
ok(lean.left[1] < lean.plain[1] - .1, "but leans toward its fill: " + lean.left[1].toFixed(2) + " rad, against " + lean.plain[1].toFixed(2) + " empty");
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c);
  const L = spawn(${ringFill("x < 500")}.map(s => s.p ? {...s, p: s.p} : s)); })()`);
eq(quiet(g.errors), [], "a lopsided doodle romps without error");
g.close();

/* ---- Tilt and shake: gravity follows the iPad ---- */
g = await boot(FILE);
await g.ev("paused = true");
eq(await g.ev("[motionAvailable(), document.getElementById('tiltBtn').hidden]"), [false, true], "no motion to read (a computer): no Tilt button");
g.close();
/* A touch screen with motion to read. jsdom has no DeviceOrientationEvent, so
   it gets a stand-in; a real browser keeps its own. */
const touchy = "Object.defineProperty(navigator, 'maxTouchPoints', {get: () => 5});" +
  "if(typeof DeviceOrientationEvent === 'undefined') window.DeviceOrientationEvent = class extends Event { constructor(t, o = {}){ super(t); Object.assign(this, o); } };";
g = await boot(FILE, {init: touchy});
await g.ev("paused = true; goTo('burrow')");
eq(await g.ev("[motionAvailable(), document.getElementById('tiltBtn').hidden, tiltOn, GDIR.x, GDIR.y]"), [true, false, false, 0, 1],
   "on a touch device the Tilt button is there, off, and down is down");
await g.ev("DeviceOrientationEvent.requestPermission = () => Promise.resolve('denied')");
await g.click("#tiltBtn");
await new Promise(r => setTimeout(r, 50));
eq(await g.ev("[tiltOn, document.getElementById('tiltBtn').getAttribute('aria-pressed'), /didn't allow/.test(document.getElementById('hint').textContent)]"),
   [false, "false", true], "if the iPad says no to motion, Tilt stays off and says so");
await g.ev("window.asked = 0; DeviceOrientationEvent.requestPermission = () => (window.asked++, Promise.resolve('granted'))");
await g.click("#tiltBtn");
await new Promise(r => setTimeout(r, 50));
eq(await g.ev("[window.asked, tiltOn, document.getElementById('tiltBtn').getAttribute('aria-pressed'), !!ceiling]"), [1, true, "true", true],
   "the tap on Tilt asks for motion, and once allowed it's on, with a lid on the world");
const grav = async (beta, gamma) => { await g.ev(`window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", {alpha: 0, beta: ${beta}, gamma: ${gamma}}));
  for(let i = 0; i < 90; i++) tick(STEP)`); return g.ev("[Math.round(GDIR.x * 100) / 100, Math.round(GDIR.y * 100) / 100, Math.round(Math.hypot(world.getGravity().x, world.getGravity().y))]"); };
eq(await grav(70, 0), [0, 1, 26], "held up, tipped back a little: down is still down, at the same strength");
const right = await grav(20, 40);
ok(right[0] > .5 && right[1] > 0 && right[2] === 26, "tipped to the right: gravity swings right, same strength: " + J(right));
eq(await grav(70, 3), [0, 1, 26], "a wobble of a few degrees off upright is just down");
const flatKeep = await grav(0, 0);
eq(flatKeep, [0, 1, 26], "lying flat on a table: no way is down, so the last one stays");
await g.ev("screenAngle = () => 90");
const turned = await grav(0, -60);
ok(turned[1] > .8 && Math.abs(turned[0]) < .2, "with the screen turned to landscape, down is turned with it: " + J(turned));
await g.ev("screenAngle = () => 0");
const sideways = await grav(0, 90);
ok(sideways[0] > .95, "on its side: everything falls right: " + J(sideways));
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c); const b = spawn(${J(D.box)}); b.body.setTransform(V(toM(1300), toM(500)), 0); })()`);
await g.ev("for(let i = 0; i < 60 * 3; i++) tick(STEP)");
eq(await g.ev(`(() => { const c = chars[0]; let stood = false;
  for(let i = 0; i < 60; i++){ c.mood = {kind: "rest", t: 9}; c.hopT = 9; tick(STEP); stood = stood || isGrounded(c.body); }
  c.hopT = 0;
  return [toU(c.body.getPosition().x) > W - 120, stood]; })()`), [true, true],
   "a doodle falls against the right-hand wall, and stands on it as its ground");
const wallLife = await g.ev(`(() => { const c = chars[0]; let hops = 0, wasUp = true;
  for(let i = 0; i < 60 * 8; i++){ c.mood = {kind: "wander", t: 9}; tick(STEP);
    const up = !isGrounded(c.body); if(up && !wasUp) hops++; wasUp = up; }
  return [hops, Math.abs(normAngle(c.body.getAngle() + Math.PI / 2)) < .6]; })()`);
ok(wallLife[0] >= 3 && wallLife[1], "and keeps hopping about, standing up from the wall: " + J(wallLife));
await grav(-60, 0);
await g.ev("for(let i = 0; i < 60 * 2; i++) tick(STEP)");
const lid = await g.ev("toU(chars[0].body.getPosition().y)");
ok(lid > -10 && lid < 120, "turned upside down, everyone lands on the lid, still in the world: y " + Math.round(lid));
await g.ev("goTo('gap')");
eq(await g.ev("[!!ceiling, Math.round(GDIR.y * 10) / 10]"), [true, -1], "moving to another place while tilting keeps the lid and the tilt");
await grav(70, 0);
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c); const b = spawn(${J(D.box)}); b.body.setTransform(V(toM(300), toM(560)), 0); })()`);
await g.ev("for(let i = 0; i < 60; i++) tick(STEP)");
await g.ev(`(() => { const c = chars[0]; c.body.setLinearVelocity(V(0, 0)); shakeCool = 0;
  onMotion({accelerationIncludingGravity: {x: 0, y: 9.2, z: 3.4}, acceleration: {x: 22, y: 0, z: 0}}); })()`);
const shook = await g.ev("chars[0].body.getLinearVelocity().x");
ok(shook > 4, "a sharp shake to the right jolts everyone right: " + shook.toFixed(1) + " m/s");
await g.ev(`(() => { const c = chars[0]; c.body.setLinearVelocity(V(0, 0)); shakeCool = 0;
  onMotion({accelerationIncludingGravity: {x: 0, y: .3, z: .2}, acceleration: {x: 3, y: 1, z: 0}}); })()`);
eq(await g.ev("Math.abs(chars[0].body.getLinearVelocity().x) < .5"), true, "an ordinary wobble isn't a shake");
await g.ev(`(() => { for(let i = 0; i < 25; i++) onMotion({accelerationIncludingGravity: {x: 0, y: -9.2, z: -3.4}, acceleration: {x: 0, y: 0, z: 0}});
  const c = chars[0]; c.body.setLinearVelocity(V(0, 0)); shakeCool = 0;
  onMotion({accelerationIncludingGravity: {x: 0, y: -9.2, z: -3.4}, acceleration: {x: -22, y: 0, z: 0}}); })()`);
eq(await g.ev("[motionSign, chars[0].body.getLinearVelocity().x > 4]"), [-1, true],
   "an iPad that reports motion the other way round is noticed, and a shake still goes the way the iPad moved");
await g.click("#tiltBtn");
await new Promise(r => setTimeout(r, 30));
eq(await g.ev("[tiltOn, GDIR.x, GDIR.y, world.getGravity().y, !!ceiling]"), [false, 0, 1, 26, false], "Tilt off: down is down again, and the lid comes off");
await g.ev(`(() => { window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", {alpha: 0, beta: 0, gamma: 90})); for(let i = 0; i < 30; i++) tick(STEP); })()`);
eq(await g.ev("[GDIR.x, GDIR.y]"), [0, 1], "and the iPad's tilting is ignored");
g.close();
g = await boot(FILE, {init: touchy});
eq(await g.ev("[tiltOn, GDIR.y]"), [false, 1], "Tilt isn't remembered: every launch starts with down being down");
g.close();

/* ---- Tinker: hinge dots and the wiggle preview ---- */
g = await boot(FILE);
await g.ev("paused = true; goTo('ledges')");
const HIP = [500, 620];
const rig = async (strokes, hs) => g.ev(`(() => { const r = rigParts(analyse(${J(strokes)}), ${J(hs)});
  return {ok: r.ok, n: r.parts ? r.parts.length : 0, joints: r.joints ? r.joints.length : 0,
    sizes: r.parts ? r.parts.map(p => p.cells.length) : []}; })()`);
const hip = await rig(D.stick, [HIP]);
eq([hip.ok, hip.n, hip.joints], [[true], 3, 2], "a hinge where the legs meet the body: body and two legs, each leg on its own joint");
ok(hip.sizes[0] > hip.sizes[1] && hip.sizes[0] > hip.sizes[2], "the body (with the head) is the main part");
eq(await rig(D.ball, [[500, 500]]), {ok: [false], n: 0, joints: 0, sizes: []}, "a hinge in the middle of a ball has nothing to swing: still one body");
const legs = await rig(D.stick, [[465, 720], [535, 720]]);
eq([legs.ok, legs.n], [[true, true], 3], "a hinge half way down each leg: the bottom of each leg swings");
eq((await rig(D.stick, [HIP, [500, 400]])).ok, [true, true], "a second hinge at the shoulders works too");
eq((await rig(D.stick, [[500, 500]])).n, 2, "a hinge half way down the body is a waist: top half and bottom half");
eq((await rig(D.worm, [[700, 555]])).n, 2, "a hinge part way along a worm: a tail");
eq(await g.ev("cleanHinges([[1, 2], [3, 'x'], [5000, 4], null, [9.6, 9.4], [1, 1], [2, 2], [3, 3], [4, 4]])"), [[1, 2], [10, 9], [1, 1], [2, 2]],
   "hinges are tidied on the way in: bad ones dropped, at most four");

/* the card */
await g.ev("openCard()");
eq(await g.ev("[document.getElementById('tinkerBtn').disabled, tinkering]"), [true, false], "nothing drawn: nothing to tinker with");
await g.ev(`(() => { strokes = ${J(D.stick)}; syncCard(); })()`);
eq(await g.ev("[document.getElementById('tinkerBtn').disabled, getComputedStyle(document.getElementById('tinkerTools')).display]"), [false, "none"],
   "plain drawing shows no hinge tools, just the Tinker button");
await g.click("#tinkerBtn");
eq(await g.ev(`[tinkering, document.getElementById('card').classList.contains('tinker'),
  getComputedStyle(document.getElementById('swatches')).display, getComputedStyle(document.getElementById('tinkerTools')).display,
  document.getElementById('wipe').textContent, document.getElementById('wiggleBtn').disabled]`), [true, true, "none", "flex", "No hinges", true],
   "Tinker swaps the pens for hinge tools; nothing to wiggle yet");
await g.ev(tap(1, 900, 100));
eq(await g.ev("[hinges.length, strokes.length, /on the doodle/.test(document.getElementById('tinkerSay').textContent)]"), [0, 6, true],
   "a tap off the doodle pins nothing (and draws nothing), and says where hinges go");
await g.ev(tap(2, 500, 250));
eq(await g.ev("[hinges.length, tinkerRig.ok[0], document.getElementById('wiggleBtn').disabled, /Nothing swings/.test(document.getElementById('tinkerSay').textContent)]"),
   [1, false, true, true], "a dot in the middle of the head has nothing to swing, and the card says so");
await g.ev(tap(3, 505, 255));
eq(await g.ev("hinges.length"), 0, "a tap on a dot takes it out");
await g.ev(tap(4, HIP[0], HIP[1]));
eq(await g.ev("[hinges.length, tinkerRig.ok[0], tinkerRig.parts.length, document.getElementById('wiggleBtn').disabled, !!wiggle]"), [1, true, 3, false, true],
   "a dot where the legs join: it works, the legs are tinted as parts, and the doodle wiggles to show it");
const wig = await g.ev(`(() => { const out = []; for(let i = 0; i < 60; i++) wiggleStep(STEP);
  const c = wiggle.c; return c.parts.slice(1).map(b => Math.abs(normAngle(b.getAngle() - c.body.getAngle()))); })()`);
ok(wig.some(a => a > .05), "while it wiggles, the legs swing about the hinge: " + J(wig.map(a => +a.toFixed(2))));
await g.click("#wiggleBtn");
eq(await g.ev("wiggle"), null, "Wiggle again stops it");
await g.ev(tap(5, 465, 760)); await g.ev(tap(6, 535, 760)); await g.ev(tap(7, 500, 400)); await g.ev(tap(8, 500, 300));
eq(await g.ev("[hinges.length, /most/.test(document.getElementById('tinkerSay').textContent)]"), [4, true], "four hinges is the most");
await g.click("#undo");
eq(await g.ev("hinges.length"), 3, "Undo takes hinges back one at a time");
await g.click("#wipe");
eq(await g.ev("[hinges.length, strokes.length]"), [0, 6], "'No hinges' takes them all out and leaves the drawing");
await g.click("#undo");
eq(await g.ev("hinges.length"), 3, "and Undo puts them back");
await g.ev("hinges = [[500, 620]]; syncTinker()");
await g.click("#tinkerBtn");
eq(await g.ev("[tinkering, getComputedStyle(document.getElementById('swatches')).display !== 'none', document.getElementById('wipe').textContent, hinges.length]"),
   [false, true, "Start over", 1], "Tinker off: back to the pens, hinges kept");
await g.ev("document.getElementById('nameIn').value = 'Legs'");
await g.click("#done");
const legsInfo = await g.ev(`(() => { const c = chars[chars.length - 1];
  let joints = 0; for(let j = world.getJointList(); j; j = j.getNext()) joints++;
  return {parts: c.parts.length, main: c.body === c.parts[0], joints, group: c.parts.map(b => b.getFixtureList().getFilterGroupIndex()),
    hinges: c.hinges, page: book[0].hinges, sprites: c.partSprites.every(Boolean)}; })()`);
// each part's sticker needs a real canvas: jsdom has none, the browser-backed rig does
const CANVAS = await g.ev("!!(document.createElement('canvas').getContext && document.createElement('canvas').getContext('2d'))");
eq([legsInfo.parts, legsInfo.main, legsInfo.joints, legsInfo.hinges, legsInfo.page, legsInfo.sprites || !CANVAS], [3, true, 2, [[500, 620]], [[500, 620]], true],
   "'Let it go!' drops in a doodle in three parts on two hinges, and the book keeps its hinges");
ok(legsInfo.group.every(gi => gi < 0 && gi === legsInfo.group[0]), "its parts never bump into each other");
await g.ev("for(let i = 0; i < 60 * 12; i++) tick(STEP)");
const after = await g.ev(`(() => { const c = chars[chars.length - 1];
  const ok = c.parts.every(b => { const p = b.getPosition(); return isFinite(p.x) && isFinite(p.y) && toU(p.x) > 0 && toU(p.x) < W && toU(p.y) < H; });
  let gap = 0; for(let j = world.getJointList(); j; j = j.getNext()){ const a = j.getAnchorA(), b = j.getAnchorB(); gap = Math.max(gap, toU(Math.hypot(a.x - b.x, a.y - b.y))); }
  const moved = toU(Math.abs(c.body.getPosition().x - toM(LAYOUTS.ledges.spawn[0])));
  return {ok, gap, moved}; })()`);
ok(after.ok && after.gap < 6, "after 12 s on the Ledges, all its parts are in the world and the joints hold: worst gap " + after.gap.toFixed(1) + " units");
ok(after.moved > 40, "and it gets about: " + Math.round(after.moved) + " units from where it started");
const reach = await g.ev(`(() => { const c = chars[chars.length - 1]; c.held = true; star.visible = true;
  const k = c.shape.k, m0 = c.rig.parts[0], leg = c.rig.parts[1];
  placeChar(c, star.x - (leg.cx - m0.cx) * k, star.y - (leg.cy - m0.cy) * k, 0);
  const p = c.body.getPosition(), far = Math.hypot(toU(p.x) - star.x, toU(p.y) - star.y) - (Math.sqrt(polyArea(m0.hull)) * k * .5 + 34);
  tick(STEP); return far; })()`);
ok(reach > 0, "with only a leg on the star, the body itself is out of reach of it: " + Math.round(reach) + " units");
eq(await g.ev("[chars[chars.length - 1].stars, book[0].stars]"), [1, 1], "it's one character: a star picked up by a leg counts for the whole doodle");
await g.ev("chars[chars.length - 1].held = false; save()");
const legsBook = await g.ev("localStorage.getItem(BOOK_KEY)"), legsWorld = await g.ev("localStorage.getItem(KEY)");
eq([JSON.parse(legsBook).v, JSON.parse(legsBook).doodles[0].hinges, JSON.parse(legsWorld).v, JSON.parse(legsWorld).chars.pop().hinges],
   [await g.ev("BOOK_V"), [[500, 620]], await g.ev("DATA_V"), [[500, 620]]], "hinges are saved beside the lines, in the book and the world");
await g.ev("openBook()");
await g.click("#shelf .dcard .edit");
eq(await g.ev("[cardOpen, hinges, tinkering]"), [true, [[500, 620]], false], "'Change' on a kept doodle brings its hinges, ready to Tinker");
await g.ev("closeCard(); openWho(chars[chars.length - 1])");
await g.click("#whoEdit");
eq(await g.ev("hinges"), [[500, 620]], "so does 'Change drawing' on a character in the world");
await g.ev("closeCard()");
await g.ev(`(() => { openCard(); strokes = ${J(D.ball)}; hinges = []; syncCard(); letItGo(); })()`);
eq(await g.ev("[chars[chars.length - 1].parts, chars[chars.length - 1].rig.parts]"), [null, null], "a doodle with no hinges is one body, as before");
await g.ev("goTo('gap')");
eq(await g.ev("chars.filter(c => c.hinges.length).map(c => [c.parts.length, c.body === c.parts[0]])"), [[3, true]], "moving to another place brings a doodle in parts along, parts and all");
await g.ev("openSqShelf(); openSquiggle()");
eq(await g.ev("getComputedStyle(document.getElementById('tinkerBtn')).display"), "none", "Squiggle has no Tinker");
g.close();
g = await boot(FILE, {storage: {[BOOK_KEY]: legsBook, [KEY]: legsWorld}});
eq(quiet(g.errors), [], "boots with a doodle in parts without error");
eq(await g.ev("[book[0].hinges, chars.find(c => c.hinges.length).parts.length]"), [[[500, 620]], 3], "and it comes back in parts after a restart");
g.close();
const oldWorld = JSON.stringify({...JSON.parse(legsWorld), v: 3, chars: JSON.parse(legsWorld).chars.map(({hinges, ...c}) => c)});
g = await boot(FILE, {storage: {[KEY]: oldWorld}});
eq(await g.ev("[readOnly, chars.every(c => !c.parts && Array.isArray(c.hinges) && !c.hinges.length)]"), [false, true], "a world from before hinges loads, nobody in parts");
g.close();

/* ---- Tinker: springy ink and muscle hinges ---- */
g = await boot(FILE);
await g.ev("paused = true; goTo('burrow')");
const SPR = await g.ev("SPRING_INK");
const BODY = [stroke([...line(380, 300, 620, 300), ...line(620, 300, 620, 480), ...line(620, 480, 380, 480), ...line(380, 480, 380, 300)])];
const POGO = BODY.concat([stroke(line(500, 480, 500, 760, 20), SPR)]);
const NECK = [stroke(ring(500, 180, 70)), stroke(line(500, 250, 500, 420, 14), SPR), stroke([...line(400, 420, 600, 420), ...line(600, 420, 600, 600), ...line(600, 600, 400, 600), ...line(400, 600, 400, 420)])];
const sr = async strokes => g.ev(`(() => { const r = rigParts(analyse(${J(strokes)}), [], ${J(strokes)});
  return r.parts ? {n: r.parts.length, springs: r.joints.filter(j => j.kind === "spring").length, hinges: r.joints.filter(j => j.kind === "hinge").length,
    mainBig: r.parts[0].cells.length === Math.max(...r.parts.map(p => p.cells.length))} : null; })()`);
const pogo = await sr(POGO);
ok(pogo && pogo.n >= 4 && pogo.springs >= pogo.n - 1 && pogo.hinges === 0 && pogo.mainBig,
   "a box on a springy leg: the box, and the leg as a chain of springy segments, welded softly: " + J(pogo));
const neck = await sr(NECK);
ok(neck && neck.n >= 4 && neck.springs >= 3, "a head on a springy neck stays its own part, held on by the spring: " + J(neck));
eq(await sr(BODY), null, "no springy ink and no hinges: one body");
eq(await g.ev(`(() => { const r = rigParts(analyse(${J(NECK)}), [], ${J(NECK)}); const p0 = r.parts[0];
  return p0.cy > 400; })()`), true, "the main part is the body, not the head");
const bounce = await g.ev(`(() => { for(const c of chars.slice()) removeChar(c);
  const c = spawn(${J(POGO)}); c.held = true; placeChar(c, 500, 500, 0);
  let bend = 0, maxSeg = 0;
  for(let i = 0; i < 120; i++){ tick(STEP);
    for(const b of c.parts.slice(1)) bend = Math.max(bend, Math.abs(normAngle(b.getAngle() - c.body.getAngle()))); }
  let welds = 0; for(let j = world.getJointList(); j; j = j.getNext()) if(j.getType() === "weld-joint") welds++;
  return {bend, welds, parts: c.parts.length}; })()`);
ok(bounce.welds >= bounce.parts - 1 && bounce.bend > .03, "dropped on its springy leg, the leg bends as it lands: " + J({...bounce, bend: +bounce.bend.toFixed(3)}));
const pogoLife = await g.ev(`(() => { const c = chars[0]; c.held = false;
  for(let i = 0; i < 60 * 10; i++) tick(STEP);
  let gap = 0; for(let j = world.getJointList(); j; j = j.getNext()){ const a = j.getAnchorA(), b = j.getAnchorB(); gap = Math.max(gap, toU(Math.hypot(a.x - b.x, a.y - b.y))); }
  return {inWorld: c.parts.every(b => { const p = b.getPosition(); return isFinite(p.x) && toU(p.y) < H && toU(p.x) > 0 && toU(p.x) < W; }), gap}; })()`);
ok(pogoLife.inWorld && pogoLife.gap < 25, "after 10 s it's still in one piece, springs and all: worst stretch " + pogoLife.gap.toFixed(1) + " units");

/* the Tinker tools */
await g.ev(`(() => { for(const c of chars.slice()) removeChar(c); openCard(); strokes = ${J(D.stick)}; syncCard(); })()`);
await g.click("#tinkerBtn");
eq(await g.ev("[tinkerTool, [...document.querySelectorAll('[data-tt]')].map(b => b.textContent)]"), ["hinge", ["Hinge", "Muscle", "Springy ink"]],
   "Tinker offers Hinge, Muscle and Springy ink; Hinge to start with");
await g.ev("document.querySelector('[data-tt=muscle]').click()");
await g.ev(tap(1, 465, 720));
eq(await g.ev("[hinges, tinkerRig.ok[0]]"), [[[465, 720, 1]], true], "with Muscle picked, a tap pins a muscle hinge");
await g.ev("document.querySelector('[data-tt=hinge]').click()");
await g.ev(tap(2, 535, 720));
eq(await g.ev("hinges"), [[465, 720, 1], [535, 720]], "with Hinge picked, a plain one");
await g.ev("document.querySelector('[data-tt=muscle]').click()");
await g.ev(tap(3, 535, 720));
eq(await g.ev("hinges"), [[465, 720, 1], [535, 720, 1]], "Muscle on a plain hinge gives it a muscle");
await g.ev(tap(4, 535, 720));
eq(await g.ev("hinges"), [[465, 720, 1]], "and on a muscle takes it out");
await g.click("#undo");
eq(await g.ev("hinges"), [[465, 720, 1], [535, 720, 1]], "Undo puts it back");
await g.ev("document.querySelector('[data-tt=spring]').click()");
await g.ev(drag(5, "pen", [[500, 250], [600, 200], [700, 180]]));
eq(await g.ev("[strokes.length, strokes[strokes.length - 1].c === SPRING_INK, hinges.length]"), [7, true, 2], "Springy ink draws a springy line, and pins nothing");
eq(await g.ev("[...document.querySelectorAll('#swatches .sw, #palGrid .sw')].some(b => +b.dataset.i === SPRING_INK)"), false, "springy ink is only in Tinker, never a plain pen");
await g.click("#undo");
await g.ev("document.querySelector('[data-tt=hinge]').click()");
await g.ev("startWiggle()");
const flexed = await g.ev(`(() => { const sp = []; for(let i = 0; i < 40; i++){ wiggleStep(STEP); if(i === 2) sp.push(...wiggle.c.muscles.map(m => m.joint.getMotorSpeed())); }
  return sp; })()`);
ok(flexed.length === 2 && flexed[0] * flexed[1] < 0, "in the wiggle, the two muscles flex, pulling opposite ways: " + J(flexed));
await g.ev("stopWiggle(); document.getElementById('nameIn').value = 'Walker'");
await g.click("#done");
const walker = await g.ev(`(() => { const c = chars[chars.length - 1];
  return {muscles: c.muscles.map(m => m.sign), speeds: c.muscles.map(m => m.joint.getMotorSpeed())}; })()`);
eq(walker, {muscles: [1, -1], speeds: [0, 0]}, "in Romp, two muscles that take turns, resting until a hop");
const hop = await g.ev(`(() => { const c = chars[chars.length - 1]; placeChar(c, 400, 760, 0);
  for(let i = 0; i < 30; i++) tick(STEP);
  jump(c, 3, 0); const a = c.muscles.map(m => m.joint.getMotorSpeed());
  jump(c, 3, 0); const b = c.muscles.map(m => m.joint.getMotorSpeed());
  for(let i = 0; i < 40; i++){ c.hopT = 9; tick(STEP); }
  const rest = c.muscles.map(m => m.joint.getMotorSpeed());
  return {a, b, rest}; })()`);
ok(hop.a[0] * hop.a[1] < 0 && hop.a[0] === -hop.b[0] && hop.rest.every(v => v === 0),
   "every hop flexes them, each the other way from last time, then they relax: " + J(hop));
const strides = await g.ev(`(() => { const c = chars[chars.length - 1]; let lo = 9, hi = -9;
  for(let i = 0; i < 60 * 6; i++){ c.mood = {kind: "wander", t: 9}; tick(STEP);
    const r = normAngle(c.parts[1].getAngle() - c.body.getAngle()); lo = Math.min(lo, r); hi = Math.max(hi, r); }
  return hi - lo; })()`);
ok(strides > .8, "walking about, a leg swings through " + strides.toFixed(2) + " rad");
await g.ev("save()");
const walkBook = await g.ev("localStorage.getItem(BOOK_KEY)"), walkWorld = await g.ev("localStorage.getItem(KEY)");
eq([JSON.parse(walkBook).v, JSON.parse(walkBook).doodles[0].hinges, JSON.parse(walkWorld).v], [await g.ev("BOOK_V"), [[465, 720, 1], [535, 720, 1]], await g.ev("DATA_V")],
   "muscles are saved with their hinges, at the book's and the world's current versions");
g.close();
g = await boot(FILE, {storage: {[BOOK_KEY]: walkBook, [KEY]: walkWorld}});
eq(quiet(g.errors), [], "boots with muscles and springs without error");
eq(await g.ev("[book[0].hinges, chars.find(c => c.muscles && c.muscles.length).muscles.length]"), [[[465, 720, 1], [535, 720, 1]], 2], "and they come back after a restart");
g.close();
const v3book = JSON.stringify({v: 3, doodles: [{id: "dh", name: "Hinged", strokes: D.stick, hinges: [[500, 620]], stars: 0, made: 1}]});
g = await boot(FILE, {storage: {[BOOK_KEY]: v3book}});
eq(await g.ev("[bookReadOnly, book[0].hinges]"), [false, [[500, 620]]], "a book from before muscles loads, its hinges plain");
/* ---- The drawing card fits a short screen, Tinker or not ---- */
g = await boot(FILE);
if(await g.ev("(paused = true, openCard(), document.querySelector('#card .sheet').offsetHeight > 0)")){
  // only where there's real layout (a browser): a short card, as on a laptop or an iPad mini on its side
  await g.ev(`(() => { document.getElementById("card").style.height = "640px"; strokes = ${J(D.stick)}; sizePad(); syncCard(); })()`);
  const fit = async () => g.ev(`(() => { const card = document.getElementById("card"), cs = getComputedStyle(card), sh = card.querySelector(".sheet");
    return {w: sh.offsetWidth, over: sh.offsetHeight - (card.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)), pad: padPx}; })()`);
  const before = await fit();
  ok(before.over <= 1 && before.w > before.pad, "on a short screen the card fits, the pad shrinking inside a card that keeps its width: " + J(before));
  await g.click("#tinkerBtn");
  const during = await fit();
  ok(during.over <= 1 && Math.abs(during.w - before.w) <= 1, "Tinker on: still fits, same width: " + J(during));
  await g.ev("sizePad(); sizePad()");
  await g.click("#tinkerBtn");
  const after = await fit();
  ok(after.over <= 1 && Math.abs(after.w - before.w) <= 1 && Math.abs(after.pad - before.pad) <= 1,
     "Tinker off again: back to just how it was, not narrower and taller: " + J(after));
}
g.close();

/* ---- Squiggle: making squiggles ---- */
g = await boot(FILE);
await g.ev("paused = true");
eq(await g.ev("JSON.stringify(makeSquiggle(4242).strokes) === JSON.stringify(makeSquiggle(4242).strokes)"), true, "same seed, same squiggle");
eq(await g.ev("JSON.stringify(makeSquiggle(1).strokes) !== JSON.stringify(makeSquiggle(2).strokes)"), true, "different seeds, different squiggles");
const sweep = await g.ev(`(() => { let bad = [], shape = 0, ink = 0;
  for(let i = 1; i <= 300; i++){
    const seed = i * 104729, r = sqRng(seed);
    const q = makeSquiggle(seed);
    if(!validStrokes(q.strokes)) shape++;
    if(!q.strokes.every(s => s.c === SQ_INK && s.p.every((v, k) => k % 3 === 2 || (v >= 0 && v <= 1000)))) ink++;
    if(q.tries >= 40) bad.push(seed);
  } return {bad: bad.length, shape, ink}; })()`);
eq(sweep, {bad: 0, shape: 0, ink: 0}, "300 squiggles: every one passes the rules, in graphite, on the page");
eq(await g.ev("[2, 3].includes(makeSquiggle(77).strokes.length)"), true, "a squiggle is two or three pieces");

/* ---- Squiggle: a turn ---- */
await g.click("#sqBtn");
eq(await g.ev("[sqOpen, cardOpen, !document.getElementById('sq').hidden]"), [true, false, true],
   "the Squiggle door opens the gallery, with both ways to play");
await g.click("#sqDraw");
eq(await g.ev("[cardOpen, sqMode, sqBase.length > 1, document.getElementById('card').classList.contains('sq')]"), [true, true, true, true],
   "'New squiggle' opens the drawing card with a squiggle on it");
eq(await g.ev("[document.getElementById('done').textContent, document.getElementById('cancel').textContent, document.getElementById('done').disabled]"),
   ["I'm done!", "My squiggles", true], "nothing drawn yet: 'I'm done!' waits");
const firstBase = await g.ev("JSON.stringify(sqBase)");
await g.ev(drag(11, "pen", [[100, 100], [300, 300], [600, 650]]));
eq(await g.ev("[strokes.length, document.getElementById('done').disabled]"), [1, false], "the player's lines go on top");
await g.ev("setEraser(true)");
await g.ev(drag(12, "pen", [[0, 0], [250, 250], [500, 500], [750, 750], [1000, 1000], [0, 1000], [1000, 0]]));
await g.ev("setEraser(false)");
eq(await g.ev("JSON.stringify(sqBase)"), firstBase, "the eraser can't touch the squiggle");
await g.ev("document.getElementById('wipe').click()");
eq(await g.ev("[strokes.length, JSON.stringify(sqBase) === " + J(firstBase) + "]"), [0, true], "and neither can Start over");
await g.ev(drag(13, "pen", [[200, 200], [400, 260], [500, 500]]));
await g.ev("document.getElementById('cancel').click()");
eq(await g.ev("[cardOpen, sqOpen, !document.getElementById('sq').hidden]"), [false, true, true], "'My squiggles' goes to the gallery");
eq(await g.ev("document.getElementById('sqDraw').textContent"), "Keep drawing", "with the squiggle in progress waiting");
const midway = JSON.parse(await g.ev("localStorage.getItem(SQ_KEY)"));
eq([midway.v, midway.current && midway.current.strokes.length, J(midway.current.base) === firstBase], [3, 1, true],
   "a squiggle in progress is saved, lines and all");
await g.click("#sqDraw");
eq(await g.ev("[sqMode, strokes.length, JSON.stringify(sqBase) === " + J(firstBase) + "]"), [true, 1, true], "and comes back as it was left");
await g.click("#sqNew");
eq(await g.ev("JSON.stringify(sqBase) === " + J(firstBase)), true, "'New squiggle' asks twice when something's drawn");
await g.click("#sqNew");
eq(await g.ev("[JSON.stringify(sqBase) !== " + J(firstBase) + ", strokes.length]"), [true, 0], "the second tap swaps in a fresh one");
await g.ev(drag(14, "pen", [[150, 150], [500, 200], [850, 820]]));
await g.ev("document.getElementById('nameIn').value = 'Spiky Dino'");
await g.click("#done");
eq(await g.ev("[cardOpen, sqData.drawings.length, sqData.drawings[0].name, sqCurrent, sqOpen, sqViewId === sqData.drawings[0].id]"),
   [false, 1, "Spiky Dino", null, true, true], "'I'm done!' keeps it, named, and shows it");
eq(await g.ev("sqViewMode"), "before", "first as the squiggle it started from");
await new Promise(r => setTimeout(r, 1300));
eq(await g.ev("sqViewMode"), "after", "then as what it became");
eq(await g.ev("[...document.querySelectorAll('#sqShelf .dname')].map(n => n.textContent)"), ["Spiky Dino"], "the gallery shows it by name");
await g.ev("closeSqView(); openSquiggle()");
await g.ev(drag(15, "pen", [[300, 300], [700, 700]]));
await g.click("#done");
eq(await g.ev("sqData.drawings[1].name"), "Squiggle 2", "one with no name gets a number");
const saved2 = JSON.parse(await g.ev("localStorage.getItem(SQ_KEY)"));
eq([saved2.v, saved2.drawings.length, saved2.drawings.every(d => d.base.length && d.strokes.length && d.seed), saved2.current],
   [3, 2, true, null], "the gallery is saved under its own key, each with its squiggle and seed");
eq(await g.ev("localStorage.getItem(BOOK_KEY)"), null, "nothing goes to the doodle book by itself");

/* ---- Squiggle: sending one to Romp ---- */
await g.ev("openSqView(sqData.drawings[0].id)");
eq(await g.ev("[document.getElementById('sqSend').textContent, document.getElementById('sqPlay').hidden]"), ["Send to Romp", true], "a drawing can be sent to Romp");
await g.click("#sqSend");
eq(await g.ev(`(() => { const d = sqData.drawings[0], p = bookEntry(d.book);
  return [book.length, p && p.name, p && p.strokes.length === d.base.length + d.strokes.length, p && p.strokes[0].c]; })()`),
   [1, "Spiky Dino", true, 6], "'Send to Romp' puts the whole drawing in the book, squiggle and all, in graphite");
eq(await g.ev("[document.getElementById('sqSend').textContent, document.getElementById('sqSend').disabled, document.getElementById('sqPlay').hidden]"),
   ["In Romp ✓", true, false], "the button says it's there, and offers to play with it");
await g.ev("document.getElementById('sqName').value = 'Dino'; document.getElementById('sqName').dispatchEvent(new Event('input'))");
eq(await g.ev("[sqData.drawings[0].name, book[0].name]"), ["Dino", "Dino"], "renaming it renames its page in the book too");
await g.ev("closeSqView()");
eq(await g.ev("document.querySelector('#sqShelf .dcard[data-id=\"' + sqData.drawings[0].id + '\"] .dbadge').textContent"), "In Romp ✓", "its card in the gallery says so");
await g.ev("openSqView(sqData.drawings[0].id)");
await g.click("#sqPlay");
eq(await g.ev("[sqOpen, chars.length, chars[0].bookId === book[0].id]"), [false, 1, true], "'Play with it' drops it into the place");
await g.ev("removeFromBook(book[0].id); openSqShelf(); openSqView(sqData.drawings[0].id)");
eq(await g.ev("document.getElementById('sqSend').textContent"), "Send to Romp", "taken out of the book, it can be sent again");
await g.ev("openSquiggle(); closeCard(); openSqShelf(); onWorldDown({pointerId: 1, clientX: 600, clientY: 600})");
eq(await g.ev("grab"), null, "the world can't be grabbed through the gallery");
await g.ev("openSqView(sqData.drawings[1].id)");
await g.click("#sqRemove");
eq(await g.ev("sqData.drawings.length"), 2, "removing a drawing asks twice");
await g.click("#sqRemove");
eq(await g.ev("[sqData.drawings.length, document.getElementById('sqView').hidden]"), [1, true], "and the second tap removes it");
const keptSq = await g.ev("localStorage.getItem(SQ_KEY)");
g.close();

g = await boot(FILE, {storage: {[SQ_KEY]: keptSq}});
eq(quiet(g.errors), [], "boots with squiggles without error");
eq(await g.ev("[sqData.drawings.length, sqData.drawings[0].name, sqData.count]"), [1, "Dino", 2], "the gallery survives a restart");
g.close();

const newerSq = JSON.stringify({...JSON.parse(keptSq), v: 4, future: true});
g = await boot(FILE, {storage: {[SQ_KEY]: newerSq}});
await g.ev("paused = true; openSquiggle()");
await g.ev(drag(16, "pen", [[300, 300], [700, 700]]));
await g.click("#done");
eq([await g.ev("sqReadOnly"), await g.ev("localStorage.getItem(SQ_KEY)")], [true, newerSq], "squiggles from a newer build are looked at, never saved over");
g.close();

g = await boot(FILE, {storage: {[SQ_KEY]: "{not json"}});
eq([quiet(g.errors).length, await g.ev("sqData.drawings.length")], [0, 0], "unreadable squiggles just mean an empty gallery");
g.close();

/* ---- Pencil only: a lock instead of guessing ---- */
g = await boot(FILE);
await g.ev("paused = true; openCard()");
eq(await g.ev("[penLock, document.getElementById('penLock').getAttribute('aria-pressed')]"), [false, "false"], "a new iPad starts unlocked: fingers draw");
await g.ev(drag(1, "touch", [[100, 100], [300, 300]]));
eq(await g.ev("strokes.length"), 1, "a finger draws while unlocked");
await g.ev(drag(2, "pen", [[400, 400], [600, 500]]));
eq(await g.ev("[penLock, JSON.parse(localStorage.getItem('romp:prefs:v1')).penLock]"), [true, true],
   "the first Pencil ever turns the lock on by itself, and the iPad remembers");
await g.ev(drag(3, "touch", [[100, 600], [300, 800]]));
eq(await g.ev("[strokes.length, document.getElementById('penLock').classList.contains('nudge')]"), [2, true],
   "locked: a finger leaves no mark, and the lock button shakes to say why");
await g.ev("swallowUntil = 0; penLiftedAt = -1e9");
await g.click("#penLock");
eq(await g.ev("[penLock, JSON.parse(localStorage.getItem('romp:prefs:v1')).penLock]"), [false, false], "a tap on the button unlocks it");
await g.ev(drag(4, "pen", [[500, 100], [700, 200]]));
eq(await g.ev("penLock"), false, "once someone has chosen, the Pencil doesn't lock it again");
await g.ev(drag(5, "touch", [[100, 900], [300, 950]]));
eq(await g.ev("strokes.length"), 4, "unlocked: fingers and the Pencil both draw");
await g.click("#penLock");
const prefs = await g.ev("localStorage.getItem('romp:prefs:v1')");
g.close();
g = await boot(FILE, {storage: {"romp:prefs:v1": prefs}});
await g.ev("paused = true; openCard()");
eq(await g.ev("[penLock, document.getElementById('penLock').getAttribute('aria-pressed')]"), [true, "true"], "the lock survives a restart");
await g.ev(drag(1, "touch", [[100, 100], [300, 300]]));
eq(await g.ev("strokes.length"), 0, "and still keeps fingers off the pad");
g.close();

/* ---- Squiggle for two: one makes it, the other finishes it ---- */
g = await boot(FILE);
await g.ev("paused = true; openSqShelf()");
await g.click("#sqMake");
eq(await g.ev("[cardOpen, sqMake, sqMode, document.getElementById('done').textContent, colorIdx]"), [true, true, false, "Pass it on", 6],
   "'Make one for a friend' opens an empty pad that draws in graphite");
await g.ev(drag(1, "pen", [[200, 300], [400, 200], [500, 400]]));
await g.ev(drag(2, "pen", [[500, 400], [700, 600]]));
await g.ev(drag(3, "pen", [[300, 700], [350, 800]]));
await g.ev(drag(4, "pen", [[600, 800], [800, 850]]));
eq(await g.ev("[strokes.length, strokes.every(s => s.c === 6)]"), [3, true], "three lines at most, so it stays a squiggle");
await g.ev("document.getElementById('undo').click()");
await g.ev(drag(5, "pen", [[100, 100], [900, 100], [900, 900], [100, 900], [100, 150], [850, 150], [850, 850], [150, 850]]));
eq(await g.ev("inkOf(strokes) <= SQ_MAKE_INK + 40"), true, "and a little ink: a long line just stops");
await g.ev("document.getElementById('nameIn').value = 'Ana'");
await g.click("#done");
eq(await g.ev("[cardOpen, !document.getElementById('sqPass').hidden, document.getElementById('sqPassWho').textContent.includes('Ana')]"),
   [false, true, true], "'Pass it on' hides the pad and asks for the other player");
eq(await g.ev("onWorldDown({pointerId: 1, clientX: 600, clientY: 600}); grab"), null, "nothing behind the hand-off can be grabbed");
await g.click("#sqReady");
eq(await g.ev("[sqMode, sqBase.length, strokes.length, sqCurrent.by, colorIdx]"), [true, 3, 0, "Ana", 0],
   "'I'm ready' gives the other player Ana's squiggle to finish, in their own colours");
eq(await g.ev("document.getElementById('cardTitle').textContent.startsWith('Ana made you a squiggle')"), true, "the card says who made it");
await g.ev(drag(6, "pen", [[450, 450], [520, 520]]));
await g.click("#done");
eq(await g.ev("[sqData.drawings[0].by, sqData.drawings[0].seed, sqData.drawings[0].base.length]"), ["Ana", 0, 3], "kept in the gallery with Ana's squiggle");
eq(await g.ev("document.querySelector('#sqShelf .dby').textContent"), "squiggle by Ana", "its card says whose squiggle it was");
await g.ev("closeSqView()");
await g.click("#sqMake");
await g.ev(drag(7, "pen", [[300, 300], [600, 600]]));
await g.click("#cancel");
eq(await g.ev("[cardOpen, sqMake, sqOpen, colorIdx, sqCurrent]"), [false, false, true, 0, null], "'Never mind' goes back to the gallery and forgets it");
await g.ev("openSquiggle()");
await g.ev(drag(8, "pen", [[300, 300], [600, 600]]));
await g.ev("closeCard(); openSqShelf()");
await g.click("#sqMake");
eq(await g.ev("sqMake"), false, "with a drawing in progress, 'Make one for a friend' asks twice");
await g.click("#sqMake");
eq(await g.ev("sqMake"), true, "and the second tap goes ahead");
g.close();

const v1sq = JSON.stringify({v: 1, count: 1, current: null, drawings: [{id: "s1", name: "Old", seed: 5,
  base: [{c: 6, p: [100, 100, 120, 300, 300, 120]}], strokes: [{c: 1, p: [200, 200, 80, 400, 400, 80]}], made: 1, book: null}]});
g = await boot(FILE, {storage: {[SQ_KEY]: v1sq}});
eq(await g.ev("[sqReadOnly, sqData.drawings[0].by, sqData.drawings[0].name]"), [false, null, "Old"], "a v1 gallery loads, every squiggle the game's");
g.close();

/* ---- tracing a photo: the spike for Comics ---- */
g = await boot(FILE);
await g.ev("paused = true");
ok(await g.ev("!!document.getElementById('photoBtn') && !!document.getElementById('photoIn') && document.getElementById('photoIn').accept === 'image/*'"),
   "the drawing card has a Photo button, which asks for a picture");
/* the clean-up, on made-up pixels: paper lit unevenly (dim on the left, bright
   on the right), a dark ring, a yellow crayon square, and a speck */
eq(await g.ev(`(() => {
  const W = 400, H = 300, d = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, r, g, b) => { const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; };
  for(let y = 0; y < H; y++) for(let x = 0; x < W; x++){ const L = Math.round(140 + 100 * x / W); put(x, y, L, L, L - 6); }
  for(let y = 0; y < H; y++) for(let x = 0; x < W; x++){
    const r = Math.hypot(x - 300, y - 100); if(r > 27 && r < 31) put(x, y, 40, 40, 45);
    if(x >= 60 && x < 100 && y >= 180 && y < 220) put(x, y, 255, 220, 0);
  }
  put(200, 290, 30, 30, 30);
  const {ink, box} = inkOfPhoto(d, W, H);
  const at = (x, y) => ink[y * W + x];
  let paper = 0;
  for(let y = 0; y < H; y += 5) for(let x = 0; x < W; x += 5){
    const r = Math.hypot(x - 300, y - 100), sq = x >= 56 && x < 104 && y >= 176 && y < 224, speck = Math.abs(x - 200) < 3 && Math.abs(y - 290) < 3;
    if((r < 25 || r > 33) && !sq && !speck) paper = Math.max(paper, ink[y * W + x]);
  }
  const blank = inkOfPhoto(new Uint8ClampedArray(W * H * 4).fill(200), W, H);
  return {paper, ring: [at(271, 100), at(329, 100), at(300, 71)], dimSide: at(272, 100) > 200, crayon: at(80, 200),
          box: !!box && [60, 69, 332, 220].every((v, i) => Math.abs(box[i] - v) <= 2),
          blank: blank.box, blankInk: Math.max(...blank.ink)};
})()`), {paper: 0, ring: [255, 255, 255], dimSide: true, crayon: 255, box: true, blank: null, blankInk: 0},
   "a photo is cleaned: paper goes clear in dim light and bright, ink and crayon stay, and the box round the drawing skips a speck");

/* the photo itself needs a canvas: the browser rig has one, jsdom doesn't */
if (await g.ev(`(() => { try{ return !!document.createElement("canvas").getContext("2d"); }catch(e){ return false; } })()`)) {
  eq(await g.ev(`(() => { const c = document.createElement("canvas"); c.width = 80; c.height = 60; return setPhoto(c, 80, 60); })()`), false,
     "no photo goes anywhere while the card is shut");
  await g.ev("openCard()");
  // a phone photo of a small figure on a big page: 1200 x 900, a ring 160 across at (900, 300)
  eq(await g.ev(`(() => {
    const c = document.createElement("canvas"); c.width = 1200; c.height = 900;
    const x = c.getContext("2d"), gr = x.createLinearGradient(0, 0, 1200, 0);
    gr.addColorStop(0, "#9a9a94"); gr.addColorStop(1, "#f2f2ec"); x.fillStyle = gr; x.fillRect(0, 0, 1200, 900);
    x.strokeStyle = "#222"; x.lineWidth = 10; x.beginPath(); x.arc(900, 300, 75, 0, Math.PI * 2); x.stroke();
    return setPhoto(c, 1200, 900);
  })()`), true, "a picture goes under the pad");
  const fit = await g.ev(`(() => { const t = traceAt, k = 1200 / tracePic.width;   // the cleaned copy can be smaller
    const cx = t.x + 900 / k * t.s, cy = t.y + 300 / k * t.s, size = 160 / k * t.s;
    return [Math.round(cx), Math.round(cy), Math.round(size), photoMode, !document.getElementById("photoBar").hidden,
            document.getElementById("padHint").style.display, tracePic.width <= 1600]; })()`);
  ok(Math.abs(fit[0] - 500) < 15 && Math.abs(fit[1] - 500) < 15 && Math.abs(fit[2] - 800) < 30,
     "the pad zooms onto the drawing, not the page: ring centred at " + fit[0] + "," + fit[1] + ", " + fit[2] + " across");
  eq(fit.slice(3), [true, true, "none", true], "the photo opens ready to move, with its bar up and the 'Draw someone!' hint gone");
  // one finger drags it; two pinch it about their middle; neither draws
  const moved = await g.ev(`(() => { const r = pad.getBoundingClientRect(), w = r.width || padPx, h = r.height || padPx;
    const at = (id, x, y) => ({pointerId: id, pointerType: "touch", clientX: r.left + x / PAD * w, clientY: r.top + y / PAD * h, preventDefault(){}});
    const t0 = {...traceAt};
    padDown(at(1, 400, 400)); padMove(at(1, 500, 450)); padUp(at(1, 500, 450));
    const dragged = [Math.round(traceAt.x - t0.x), Math.round(traceAt.y - t0.y)];
    const t1 = {...traceAt};
    padDown(at(2, 400, 500)); padDown(at(3, 600, 500));
    padMove(at(2, 300, 500)); padMove(at(3, 700, 500));
    padUp(at(2, 300, 500)); padUp(at(3, 700, 500));
    // the middle of the pad stays put while the photo doubles round it
    const mid = [(500 - t1.x) / t1.s, (500 - t1.y) / t1.s];
    return {dragged, grew: +(traceAt.s / t1.s).toFixed(2), still: [Math.round(traceAt.x + mid[0] * traceAt.s), Math.round(traceAt.y + mid[1] * traceAt.s)],
            lines: strokes.length, left: photoPts.size}; })()`);
  eq(moved, {dragged: [100, 50], grew: 2, still: [500, 500], lines: 0, left: 0}, "one finger drags the photo, two pinch it, and neither leaves a line");
  await g.click("#photoDone");
  eq(await g.ev(`[photoMode, !!tracePic, document.getElementById("photoBar").hidden, document.getElementById("photoBtn").getAttribute("aria-pressed")]`),
     [false, true, true, "true"], "'Trace it!' puts the bar away and leaves the photo faint under the pad");
  await g.ev(drag(5, "touch", ring(500, 500, 300)));
  eq(await g.ev("strokes.length"), 1, "then the pad draws over it as usual");
  await g.click("#photoBtn");
  ok(await g.ev("photoMode"), "Photo again: back to moving it");
  await g.click("#fillBtn");
  eq(await g.ev("[photoMode, filling, !!tracePic]"), [false, true, true], "picking Fill (or the eraser, or a colour) goes back to drawing");
  await g.ev("setFill(false); setTinker(true)");
  const hidden = await g.ev(`getComputedStyle(document.getElementById("photoBtn")).display`);
  if (await g.ev(`document.documentElement.getBoundingClientRect().width > 0`)) eq(hidden, "none", "Tinker has no Photo button");
  await g.ev("setTinker(false)");
  await g.ev(`(() => { document.getElementById("nameIn").value = "Traced"; letItGo(); })()`);
  const page = await g.ev(`(() => { const p = book.find(b => b.name === "Traced"); return p && {keys: Object.keys(p).sort(), lines: p.strokes.length}; })()`);
  ok(page && page.lines === 1 && !page.keys.some(k => /photo|pic|image/i.test(k)), "the traced doodle is kept as lines alone: " + (page && page.keys.join(",")));
  ok(!(await g.ev(`JSON.stringify(localStorage).includes("data:image")`)), "and no picture is saved anywhere");
  eq(await g.ev("[tracePic, photoMode]"), [null, false], "the photo is gone once the card closes");
  await g.ev("openCard()");
  eq(await g.ev(`[tracePic, document.getElementById("padHint").style.display]`), [null, ""], "a new drawing starts without it");
  await g.ev("closeCard()");
}
g.close();

/* ---- Comics, made by hand ---- */
const COMICS = "romp:comics:v1";
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann"); return true; })()`);
await g.click("#comicsBtn");
ok(await g.ev("comicsOpen && !document.getElementById('comics').hidden && !document.getElementById('cShelf').hidden"), "Comics opens on its shelf");
await g.click("#cNew");
eq(await g.ev("[comics.length, !document.getElementById('cPage').hidden, !document.getElementById('cLayouts').hidden]"), [1, true, true],
   "New comic: one empty page, asking how many panels");
await g.click('[data-panels="3"]');
eq(await g.ev("cComic.pages[0].panels.map(p => [p.x, p.y, p.w, p.h].every(v => v >= 0 && v <= 1) && p.seed > 0)"), [true, true, true],
   "a three-panel page, each panel on the page with its own seed");
await g.ev("openScene(0)");
await g.click("#cAdd");
ok(await g.ev("bookOpen && document.getElementById('book').classList.contains('picking')"), "+ From my book opens the book to pick from");
await g.click('#shelf .dcard[data-id="' + await g.ev("__bob.id") + '"] .thumb');
eq(await g.ev("[bookOpen, chars.length, curPanel().cast.length, curPanel().cast[0].doodle === __bob.id, cSel]"), [false, 0, 1, true, 0],
   "picking Bob puts him in the panel (not in the world), chosen");
await g.ev("addCast(__ann)");
const two = await g.ev("curPanel().cast.map(m => [m.x, m.y, m.size, m.facing])");
ok(two[1][0] > two[0][0], "the next one stands to the right of the last");
await g.ev("cSel = 1"); await g.click("#cFlip"); await g.click("#cBigger");
eq(await g.ev("[curPanel().cast[1].facing, curPanel().cast[1].size]"), [-1, 1.25], "Flip and Bigger change the chosen one");
// Draw someone: the drawing card, kept in the book and put in the panel
await g.click("#cDraw");
eq(await g.ev("[cardOpen, document.getElementById('done').textContent]"), [true, "Put it in"], "+ Draw someone opens the drawing card");
eq(await g.ev("[guideShows(), document.getElementById('card').classList.contains('set')]"), [false, false], "drawing someone for a comic: no place guide, Tinker still there");
await g.ev(`(() => { strokes = ${J(D.mouse)}; syncCard(); letItGo(); })()`);
eq(await g.ev("[cardOpen, book.length, chars.length, curPanel().cast.length, curPanel().cast[2].doodle === book[2].id]"), [false, 3, 0, 3, true],
   "a doodle drawn for a comic goes in the book and the panel, and not into the world");
const cSaved = await g.ev(`JSON.parse(localStorage.getItem("${COMICS}"))`);
eq([cSaved.v, cSaved.comics.length, cSaved.comics[0].pages[0].panels[0].cast.length], [await g.ev("COMICS_V"), 1, 3], "the comic is saved under its own key, versioned");
// mirroring: twice is no change; fills stay on the grid
eq(await g.ev(`(() => { const f = {c: 2, f: [10, 3, 40, 11, 0, 249]}, s = ${J(D.stick)}.concat([f]), h = [[300, 400], [600, 500, 1]];
  const a = mirrorDoodle(s, h), b = mirrorDoodle(a.strokes, a.hinges);
  return [JSON.stringify(b.strokes) === JSON.stringify(s), JSON.stringify(b.hinges) === JSON.stringify(h), a.strokes[a.strokes.length - 1].f, a.hinges[1]]; })()`),
   [true, true, [10, 209, 246, 11, 0, 249], [400, 500, 1]], "facing the other way mirrors lines, fills and hinges, and twice is no change");
// the book's Remove names the comic first
await g.ev(`document.getElementById("cName").value = "Bob's day"; document.getElementById("cName").dispatchEvent(new Event("input"))`);
await g.ev("openBook()");
await g.click('#shelf .dcard[data-id="' + await g.ev("__bob.id") + '"] .remove');
eq(await g.ev(`document.querySelector('#shelf .dcard[data-id="' + __bob.id + '"] .remove').textContent`), "In “Bob's day”. Tap again to remove",
   "removing a doodle that's in a comic names the comic first");
await g.ev("closeBook()");

/* a panel alive: Romp's world set aside and put back exactly */
await g.ev(`(() => { closeComics(); goTo("gap"); spawn(${J(D.ball)}); spawn(${J(D.worm)}); for(let i = 0; i < 30; i++) tick(STEP); return true; })()`);
await g.ev(`(() => { window.__w = world; window.__cs = chars.slice(); window.__rnd = Math.random;
  localStorage.setItem("${KEY}", "untouched"); return [layoutId, W, H, chars.length]; })()`);
await g.ev("openComics(); openComic(comics[0]); startPlay(playList(cComic), 0, 'page')");
const inScene = await g.ev(`(() => { save(); return [layoutId, W === scene.Ws, H, chars.length, world !== __w, Math.random !== __rnd,
  localStorage.getItem("${KEY}"), chars.map(c => c.home && true)]; })()`);
eq(inScene, ["panel", true, 720, 3, true, true, "untouched", [true, true, true]],
   "a playing panel is its own world with its cast at home, and Romp's world isn't saved over meanwhile");
// idle: they stay near their spots and inside the panel; the same seed plays the same way
const idle = `(() => { for(let i = 0; i < 60 * 8; i++) tick(STEP);
  return chars.map(c => { const p = c.body.getPosition(), x = toU(p.x), y = toU(p.y);
    return {near: Math.abs(x - c.home[0]) < Math.max(25, c.traits.w * .35) + 140, inside: x > 0 && x < W && y > 0 && y < H, x: Math.round(x), y: Math.round(y)}; }); })()`;
const run1 = await g.ev(idle);
eq(run1.map(r => r.near && r.inside), [true, true, true], "after 8 seconds everyone is still near their spot, inside the panel: " + J(run1.map(r => [r.x, r.y])));
await g.ev("showPlayPanel()");
const run2 = await g.ev(idle);
eq(run2.map(r => [r.x, r.y]), run1.map(r => [r.x, r.y]), "played again, the panel plays out the same (its seed)");
await g.click("#comicStage");
eq(await g.ev("[cPlay.i, scene.panel === cComic.pages[0].panels[1]]"), [1, true], "a tap moves on to the next panel");
await g.click("#cPrev");
eq(await g.ev("cPlay.i"), 0, "Back goes to the one before");
await g.ev("cPlay.i = cPlay.list.length - 1; showPlayPanel()");
await g.click("#comicStage");
ok(await g.ev("!document.getElementById('cEnd').hidden"), "after the last panel: The end");
await g.click("#cEndDone");
eq(await g.ev(`[scene, layoutId, W, H, world === __w, chars.length === __cs.length && chars.every((c, i) => c === __cs[i]), Math.random === __rnd, !document.getElementById("cPage").hidden]`),
   [null, "gap", 1600, 1000, true, true, true, true], "stopping puts Romp's world back exactly as it was, and returns to the page");
await g.ev("closeComics(); save()");
ok(await g.ev(`localStorage.getItem("${KEY}") !== "untouched"`), "and Romp saves again once the comic stops");
const kept = await g.ev(`localStorage.getItem("${COMICS}")`);
g.close();

g = await boot(FILE, {storage: {[COMICS]: kept, [BOOK_KEY]: JSON.stringify({v: 4, doodles: []})}});
eq(await g.ev("[comics.length, comics[0].name, comics[0].pages[0].panels.length, comics[0].pages[0].panels[0].cast.length]"), [1, "Bob's day", 3, 3],
   "a saved comic comes back after a restart");
eq(await g.ev("(() => { openComics(); openComic(comics[0]); openScene(0); return document.getElementById('cTry').disabled; })()"), true,
   "with its doodles gone from the book, a panel keeps their places but has no one to play");
g.close();
g = await boot(FILE, {storage: {[COMICS]: JSON.stringify({v: 99, comics: []})}});
eq(await g.ev("(() => { comicsReadOnly && openComics(); newComic(); return [comicsReadOnly, comics.length, localStorage.getItem('" + COMICS + "').includes('99')]; })()"),
   [true, 0, true], "comics saved by a newer build are left alone");
g.close();

/* ---- Comics: walking, talking, and the script ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann");
  openComics(); newComic(); setLayout(2); openScene(0); addCast(__bob); addCast(__ann); return true; })()`);
eq(await g.ev(`cleanPanel({x: .1, y: .1, w: .5, h: .5, cast: [{doodle: "a", x: .2, y: .7}], beats: [
  {who: 0, do: "walk", to: 3, when: "later"}, {who: 1, do: "say", text: "hi"}, {who: 0, do: "say", text: "  "}, {who: -1, do: "walk", to: .5},
  {who: 0, do: "dance"}, {who: 0, do: "say", text: "  hello  ", when: "tap"}]}).beats`),
   [{who: 0, do: "walk", to: 1, when: "after"}, {who: 0, do: "say", text: "hello", when: "tap"}],
   "a saved script is checked: unknown steps, empty words and missing people are dropped");
// making the script in the editor
await g.ev("cSel = 0; renderSceneView()");
await g.click("#cWalk");
ok(await g.ev("cAim && !document.getElementById('cAim').hidden && document.getElementById('cAim').textContent === 'Tap where Bob walks to'"), "Walk asks where to");
await g.ev(`(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect;
  sceneDown({currentTarget: cv, pointerId: 1, clientX: r.left + R.x + R.w * .8, clientY: r.top + R.y + R.h * .9}); return true; })()`);
eq(await g.ev("[cAim, curPanel().beats.length, curPanel().beats[0].do, Math.round(curPanel().beats[0].to * 10), curPanel().beats[0].when]"),
   [false, 1, "walk", 8, "open"], "a tap on the panel sets where; the first step starts as the panel opens");
await g.click("#cSay");
ok(await g.ev("!document.getElementById('cSayRow').hidden"), "Say asks for the words");
await g.ev(`document.getElementById("cSayIn").value = "Hi   Ann!"`);
await g.click("#cSayOk");
await g.ev("cSel = 1; renderSceneView()");
await g.click("#cSay");
await g.ev(`document.getElementById("cSayIn").value = "Not now"`);
await g.click("#cSayOk");
eq(await g.ev("curPanel().beats.map(b => [b.who, b.do, b.text || '', b.when])"),
   [[0, "walk", "", "open"], [0, "say", "Hi Ann!", "after"], [1, "say", "Not now", "after"]], "each new step comes after the one before");
eq(await g.ev("[...document.querySelectorAll('#cBeats .what')].map(e => e.textContent)"),
   ["1. Bob walks →", "2. Bob says “Hi Ann!”", "3. Ann says “Not now”"], "the script reads as a list");
await g.ev(`(() => { const sel = document.querySelectorAll("#cBeats select")[2]; sel.value = "with"; sel.dispatchEvent(new Event("change")); return true; })()`);
eq(await g.ev("curPanel().beats[2].when"), "with", "a step's timing is picked from its list");
await g.ev(`document.querySelectorAll("#cBeats [aria-label=Earlier]")[2].click()`);   // step 3's ↑
eq(await g.ev("curPanel().beats.map(b => b.who)"), [0, 1, 0], "↑ moves a step earlier");
await g.ev(`document.querySelectorAll("#cBeats [aria-label=Earlier]")[2].click()`);
eq(await g.ev("curPanel().beats.map(b => b.who)"), [0, 0, 1], "and back");
// changing a step in place: where a walk goes, what a bubble says
const edStep = i => `document.querySelectorAll("#cBeats li")[${i}].querySelector("[aria-label^=Change]").click()`;
const tapScene = f => `(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect;
  sceneDown({currentTarget: cv, pointerId: 1, clientX: r.left + R.x + R.w * ${f}, clientY: r.top + R.y + R.h * .9}); return true; })()`;
await g.ev(edStep(0));
ok(await g.ev("cAim && cRedo === 0 && document.getElementById('cAim').textContent === 'Tap where Bob walks to now' && document.querySelectorAll('#cBeats li')[0].classList.contains('on')"),
   "✎ on a walk asks where to now, and marks that step");
await g.ev(tapScene(.3));
eq(await g.ev("[cAim, cRedo, curPanel().beats.length, Math.round(curPanel().beats[0].to * 10), curPanel().beats[0].when]"), [false, -1, 3, 3, "open"],
   "a tap moves where that walk goes: nothing is added, and its timing stays");
await g.ev(edStep(0)); await g.ev(tapScene(.8));
eq(await g.ev("Math.round(curPanel().beats[0].to * 10)"), 8, "and back");
await g.ev(edStep(1));
eq(await g.ev("[document.getElementById('cSayRow').hidden, document.getElementById('cSayIn').value, document.getElementById('cSayOk').textContent, cSel]"),
   [false, "Hi Ann!", "Change", 0], "✎ on a bubble gives its words back to change, and picks who says them");
await g.ev(`document.getElementById("cSayIn").value = "Hello   Ann"`);
await g.click("#cSayOk");
eq(await g.ev("[curPanel().beats.map(b => b.text || ''), curPanel().beats[1].when, document.getElementById('cSayOk').textContent, cRedo]"),
   [["", "Hello Ann", "Not now"], "after", "Add", -1], "Change keeps the step in its place, with its timing");
await g.ev(edStep(1));
await g.ev(`document.getElementById("cSayIn").value = "   "`);
await g.click("#cSayOk");
eq(await g.ev("curPanel().beats[1].text"), "Hello Ann", "emptied words leave the old ones");
await g.ev(edStep(2));
await g.click("#cSayNo");
eq(await g.ev("[cRedo, document.getElementById('cSayOk').textContent, curPanel().beats[2].text]"), [-1, "Add", "Not now"], "Not now changes nothing");
await g.ev(edStep(0)); await g.ev(edStep(0));
eq(await g.ev("[cAim, cRedo]"), [false, -1], "✎ tapped twice: never mind");
await g.ev(edStep(1));
await g.ev(`document.getElementById("cSayIn").value = "Hi Ann!"`);
await g.click("#cSayOk");
eq(await g.ev("curPanel().beats.map(b => [b.who, b.do, b.text || '', b.when])"),
   [[0, "walk", "", "open"], [0, "say", "Hi Ann!", "after"], [1, "say", "Not now", "with"]], "the script is as it was");
// playing it out, in order
const steps = await g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); const at = [];
  for(let i = 0; i < 60 * 20; i++){ sceneTick(STEP); const st = scene.beats.map(s => s.state).join("");
    if(at[at.length - 1]?.[1] !== st) at.push([+scene.t.toFixed(2), st]); }
  return at; })()`);
eq(steps.map(q => q[1]), ["000", "100", "210", "211", "222"].filter(q => steps.some(r => r[1] === q)).length >= 4 ? steps.map(q => q[1]) : ["?"],
   "the steps start in order: " + J(steps));
ok(steps.some(q => q[1] === "211") && !steps.some(q => q[1] === "201" || q[1] === "001"), "Ann answers with Bob's line, not before it");
ok(steps[steps.length - 1][1] === "222", "and every step finishes");
const walk = await g.ev(`(() => { const c = scene.cast[0]; return [Math.round(toU(c.body.getPosition().x)), Math.round(scene.Ws * .8)]; })()`);
ok(Math.abs(walk[0] - walk[1]) < 120, "Bob walked over there: at " + walk[0] + " of " + walk[1]);
// a tap while the script runs moves the script on, not the page
await g.ev(`(() => { curPanel().beats[1].when = "tap"; return true; })()`);
const tapped = await g.ev(`(() => { startPlay([[0, 0], [0, 1]], 0, "scene"); for(let i = 0; i < 60 * 15; i++) sceneTick(STEP);
  const held = scene.beats.map(s => s.state).join("");
  document.getElementById("comicStage").click();
  const after = [cPlay.i, scene.beats.map(s => s.state).join(""), !!scene.cast[0].say];
  for(let i = 0; i < 60 * 15; i++) sceneTick(STEP);
  document.getElementById("comicStage").click();
  return [held, after, cPlay.i]; })()`);
eq(tapped, ["200", [0, "210", true], 1], "a step held for a tap waits for it; the tap starts it (still the same panel); once all is done, a tap goes on");
// taking someone out takes their steps too
await g.ev("stopPlay(); openScene(0); cSel = 0; renderSceneView()");
await g.click("#cOut");
eq(await g.ev("curPanel().beats.map(b => [b.who, b.text])"), [[0, "Not now"]], "taking Bob out takes his steps, and Ann's step follows her new place");
const seed0 = await g.ev("curPanel().seed");
await g.click("#cShake");
ok(await g.ev(`curPanel().seed !== ${seed0} && !!scene`), "Shake it up: a new seed, and it plays");
await g.ev("stopPlay()");
// bubbles keep out of each other's way (needs text measuring)
if (await g.ev(`(() => { try{ return !!document.createElement("canvas").getContext("2d").measureText; }catch(e){ return false; } })()`)) {
  eq(await g.ev(`(() => { openScene(0); addCast(__bob); curPanel().cast[0].x = .45; curPanel().cast[1].x = .55;
    startPlay([[0, 0]], 0, "scene");
    const g2 = document.createElement("canvas").getContext("2d"), placed = [];
    scene.cast.forEach((c, i) => c.say = {text: i ? "A much longer line, to take up some room" : "Hello there you", t0: -1});
    scene.t = 1;
    for(const c of chars) drawBubble(g2, c, placed);
    const [a, b] = placed;
    const apart = !(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y);
    stopPlay();
    return [placed.length, apart, placed.every(r => r.x >= 0 && r.x + r.w <= W && r.y >= 0)]; })()`), [2, true, true],
     "two bubbles at once don't cover each other, and stay in the panel");
}
g.close();

/* ---- Comics: a page from a photo (needs a canvas: browser rig only) ---- */
g = await boot(FILE);
await g.ev("paused = true");
if (await g.ev(`(() => { try{ return !!document.createElement("canvas").getContext("2d"); }catch(e){ return false; } })()`)) {
  // a made-up photo: a wooden table, a sheet lit unevenly, a wide panel over two side by side, three stick people
  await g.ev(`(() => { const c = document.createElement("canvas"); c.width = 1000; c.height = 1400; const x = c.getContext("2d");
    x.fillStyle = "#B0753E"; x.fillRect(0, 0, 1000, 1400);
    const gr = x.createLinearGradient(60, 0, 940, 0); gr.addColorStop(0, "#9d9d98"); gr.addColorStop(1, "#efeee8");
    x.fillStyle = gr; x.fillRect(60, 50, 880, 1300);
    x.strokeStyle = "#2a2a2a"; x.lineWidth = 6;
    x.strokeRect(100, 150, 800, 450); x.strokeRect(100, 650, 380, 600); x.strokeRect(520, 650, 380, 600);
    const person = (px, py, s) => { x.lineWidth = 5; x.beginPath(); x.arc(px, py, 26 * s, 0, 7); x.moveTo(px, py + 26 * s); x.lineTo(px, py + 130 * s);
      x.moveTo(px - 45 * s, py + 70 * s); x.lineTo(px + 45 * s, py + 70 * s); x.moveTo(px, py + 130 * s); x.lineTo(px - 35 * s, py + 210 * s);
      x.moveTo(px, py + 130 * s); x.lineTo(px + 35 * s, py + 210 * s); x.stroke(); };
    person(300, 330, 1); person(290, 880, 1.4); person(710, 980, 1);
    x.lineWidth = 4; x.beginPath(); x.ellipse(560, 300, 110, 50, 0, 0, 7); x.stroke();      // a speech balloon
    window.__photo = c; return true; })()`);
  await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann");
    openComics(); newComic(); startImport(__photo, 1000, 1400); return true; })()`);
  ok(await g.ev("!document.getElementById('cImport').hidden && !document.getElementById('cImpKind').hidden"), "From a photo first asks what the photo holds");
  await g.click("#cImpPage");
  const read = await g.ev(`(() => { const [x, y, w, h] = imp.read.crop; return {crop: [x, y, w, h].map(Math.round), panels: imp.panels.map(p => [p.x, p.y, p.w, p.h].map(v => +v.toFixed(2)))}; })()`);
  ok(Math.abs(read.crop[0] - 60) < 15 && Math.abs(read.crop[1] - 50) < 15 && Math.abs(read.crop[2] - 880) < 25 && Math.abs(read.crop[3] - 1300) < 25,
     "the sheet is found on the table: " + J(read.crop));
  const want = [[40, 100, 800, 450], [40, 600, 380, 600], [460, 600, 380, 600]].map(([x, y, w, h]) => [x / 880, y / 1300, w / 880, h / 1300]);
  ok(read.panels.length === 3 && read.panels.every((p, i) => p.every((v, j) => Math.abs(v - want[i][j]) < .035)),
     "the three panels are found, in reading order: " + J(read.panels));
  await g.click("#cImpNext");
  const spots = await g.ev("imp.spots.map(s => s.panel)");
  ok(spots.filter(i => i === 0).length >= 1 && spots.includes(1) && spots.includes(2), "a spot for someone in each panel: " + J(spots));
  // a box dragged round someone missed is a new spot; a tap picks the smallest spot under it
  const n0 = spots.length;
  await g.ev(`(() => { const r = document.getElementById("cImpCv").getBoundingClientRect(), R = impRect;
    const at = (fx, fy) => ({pointerId: 7, clientX: r.left + R.x + fx * R.w, clientY: r.top + R.y + fy * R.h});
    impDown(at(.12, .55)); impMove(at(.3, .75)); impUp(at(.3, .75)); return true; })()`);
  eq(await g.ev(`[imp.spots.length, imp.sel === imp.spots.length - 1, imp.spots[imp.spots.length - 1].panel]`), [n0 + 1, true, 1], "a box dragged round someone makes a spot, in its panel");
  // who's who: Bob from the book, the same Bob again, Ann, and words
  const pick = await g.ev(`(() => { const s = i => imp.spots.findIndex(q => q.panel === i);
    imp.sel = s(0); renderImport(); setSpot(imp.spots[s(0)], __bob);
    imp.sel = s(1); renderImport();
    const same = [...document.querySelectorAll("#cImpTools .tool")].map(b => b.textContent);
    [...document.querySelectorAll("#cImpTools .tool")].find(b => b.textContent === "= Bob").click();
    imp.sel = s(2); renderImport(); setSpot(imp.spots[s(2)], __ann);
    const extra = imp.spots.length - 1; imp.sel = extra; renderImport();
    [...document.querySelectorAll("#cImpTools .tool")].find(b => b.textContent === "💬 Words").click();
    const who = [...document.querySelectorAll("#cImpWho .tool")].map(b => b.textContent);
    document.getElementById("cImpText").value = "Hi  there"; document.getElementById("cImpSayOk").click();
    return {same, who, kinds: imp.spots.map(q => q.kind)}; })()`);
  ok(pick.same.includes("= Bob"), "once Bob is chosen, any other spot can be 'the same as Bob'");
  eq(pick.who, ["Bob"], "words are said by someone already in that panel");
  // Trace it: the drawing card, with that bit of the photo under the pad
  await g.ev(`(() => { const r = document.getElementById("cImpCv").getBoundingClientRect(), R = impRect;
    const at = (fx, fy) => ({pointerId: 8, clientX: r.left + R.x + fx * R.w, clientY: r.top + R.y + fy * R.h});
    impDown(at(.6, .55)); impMove(at(.75, .7)); impUp(at(.75, .7));
    traceSpot(imp.spots[imp.sel]); return true; })()`);
  eq(await g.ev("[cardOpen, !!tracePic, photoMode, document.getElementById('done').textContent]"), [true, true, true, "Put it in"],
     "Trace it opens the drawing card with that spot of the photo under the pad");
  await g.ev(`(() => { strokes = ${J(D.mouse)}; document.getElementById("nameIn").value = "Mo"; syncCard(); letItGo(); return true; })()`);
  eq(await g.ev("[cardOpen, tracePic, book.length, imp.spots.filter(q => q.kind === 'cast').length]"), [false, null, 3, 4],
     "the traced doodle goes in the book and fills the spot; the photo is dropped");
  await g.click("#cImpNext");
  const made = await g.ev(`(() => { const pg = cComic.pages[cPageI]; return {pages: cComic.pages.length, aspect: +pg.aspect.toFixed(2),
    cast: pg.panels.map(p => p.cast.map(m => bookEntry(m.doodle).name)), beats: pg.panels.map(p => p.beats),
    sizes: pg.panels[1].cast.map(m => m.size), view: !document.getElementById("cPage").hidden, imp}; })()`);
  eq([made.pages, made.aspect, made.view, made.imp], [1, .68, true, null], "Make the page: the comic's empty first page becomes the photo's page");
  ok(made.cast[0][0] === "Bob" && made.cast[1].includes("Bob") && made.cast[2].includes("Ann") && made.cast.flat().includes("Mo"),
     "everyone stands in the panel they were drawn in: " + J(made.cast));
  eq(made.beats[1], [{who: made.cast[1].indexOf("Bob"), do: "say", text: "Hi there", when: "open"}], "the words become a step, said by Bob");
  ok(made.sizes[made.cast[1].indexOf("Bob")] > 1, "someone drawn big on the page is big in the panel: " + J(made.sizes));
  // one panel: the whole photo is one scene
  await g.ev("startImport(__photo, 1000, 1400)");
  await g.click("#cImpOne");
  eq(await g.ev("[imp.step, imp.panels.length]"), ["spots", 1], "One panel: straight to who's who, with the photo as the panel");
  await g.click("#cImpBack");
  eq(await g.ev("[imp, !document.getElementById('cPage').hidden, cComic.pages.length]"), [null, true, 1], "Back leaves without changing the comic");
}
g.close();

/* ---- Comics: tilting someone, and twisting the photo straight ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob");
  openComics(); newComic(); setLayout(1); openScene(0); addCast(__bob); return true; })()`);
eq(await g.ev("curPanel().cast[0].tilt"), 0, "someone new in a panel stands straight");
await g.click("#cTiltR"); await g.click("#cTiltR");
eq(await g.ev("curPanel().cast[0].tilt"), 30, "↻ tilts the chosen one 15° at a time");
await g.click("#cFlip");
eq(await g.ev("[curPanel().cast[0].facing, curPanel().cast[0].tilt]"), [-1, -30], "flipped, it leans the other way too");
await g.ev("curPanel().cast[0].tilt = 165; renderSceneView()");
await g.click("#cTiltR");
eq(await g.ev("curPanel().cast[0].tilt"), 180, "upside down at 180°");
await g.click("#cTiltR");
eq(await g.ev("curPanel().cast[0].tilt"), -165, "and on round, back toward straight");
// lying down: Bob on his side stays on his side, on the floor, as he plays
await g.ev("curPanel().cast[0].tilt = 90; curPanel().cast[0].facing = 1; changeSel(m => {})");
const lying = await g.ev(`(() => { const m = curPanel().cast[0], low = restY(m); m.tilt = 0; const tall = restY(m); m.tilt = 90; m.y = low;
  startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 6; i++) sceneTick(STEP);
  const c = scene.cast[0], a = normAngle(c.body.getAngle() - c.rest), tilt = normAngle(c.rest);
  stopPlay(); return {lowerWhenLying: low > tall, tilt: +tilt.toFixed(2), off: +Math.abs(a).toFixed(2)}; })()`);
ok(lying.lowerWhenLying, "lying down, his middle is nearer the floor than standing");
ok(Math.abs(lying.tilt - Math.PI / 2) < .7 && lying.off < .5, "after 6 seconds playing he's still lying down: " + J(lying));
// hit-testing follows the tilt: a tap on the tilted figure still picks it
eq(await g.ev(`(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect, m = curPanel().cast[0];
  const cx = r.left + R.x + m.x * R.w, cy = r.top + R.y + m.y * R.h;
  cSel = -1; return castAt({currentTarget: cv, clientX: cx, clientY: cy}); })()`), 0, "a tap on him, lying down, still picks him");
const keptTilt = await g.ev(`JSON.parse(localStorage.getItem("romp:comics:v1")).comics[0].pages[0].panels[0].cast[0].tilt`);
eq(keptTilt, 90, "the tilt is saved with him");
eq(await g.ev(`cleanCast({doodle: "a", x: .5, y: .5}).tilt`), 0, "a comic saved before tilting existed stands everyone straight");
await g.ev("closeComics()");
// the photo: two fingers twist it about their middle; nearly straight snaps straight
if (await g.ev(`(() => { try{ return !!document.createElement("canvas").getContext("2d"); }catch(e){ return false; } })()`)) {
  await g.ev(`(() => { openCard(); const c = document.createElement("canvas"); c.width = 400; c.height = 300;
    const x = c.getContext("2d"); x.fillStyle = "#eee"; x.fillRect(0, 0, 400, 300); x.lineWidth = 8; x.strokeStyle = "#222"; x.strokeRect(100, 80, 200, 140);
    return setPhoto(c, 400, 300); })()`);
  const twist = await g.ev(`(() => { const r = pad.getBoundingClientRect(), w = r.width || padPx, h = r.height || padPx;
    const at = (id, x, y) => ({pointerId: id, pointerType: "touch", clientX: r.left + x / PAD * w, clientY: r.top + y / PAD * h, preventDefault(){}});
    const t0 = {...traceAt}, mid = [(500 - t0.x) / t0.s, (500 - t0.y) / t0.s];    // the photo's pixel under the pad's middle
    padDown(at(2, 400, 500)); padDown(at(3, 600, 500));
    padMove(at(2, 500, 400)); padMove(at(3, 500, 600));                              // a quarter turn, clockwise
    padUp(at(2, 500, 400)); padUp(at(3, 500, 600));
    const t = traceAt, c = Math.cos(t.r), sn = Math.sin(t.r);
    const still = [t.x + t.s * (c * mid[0] - sn * mid[1]), t.y + t.s * (sn * mid[0] + c * mid[1])].map(Math.round);
    const turned = +t.r.toFixed(3);
    padDown(at(4, 400, 500)); padDown(at(5, 600, 500));
    padMove(at(4, 400, 506)); padMove(at(5, 600, 494));                              // back a little, not quite straight
    padUp(at(4, 400, 506)); padUp(at(5, 600, 494));
    const back = +traceAt.r.toFixed(3);
    return {turned, still, scale: +(traceAt.s / t0.s).toFixed(2), back}; })()`);
  eq([twist.turned, twist.still, twist.scale], [+(Math.PI / 2).toFixed(3), [500, 500], 1],
     "two fingers twist the photo about their middle, without changing its size");
  ok(Math.abs(twist.back - (Math.PI / 2 - 0.06)) < .01, "a small twist turns it a little: " + twist.back);
  await g.ev(`(() => { traceAt.r = .03; const r = pad.getBoundingClientRect();
    const at = (id, x, y) => ({pointerId: id, pointerType: "touch", clientX: r.left + x / PAD * (r.width || padPx), clientY: r.top + y / PAD * (r.height || padPx), preventDefault(){}});
    padDown(at(6, 400, 500)); padDown(at(7, 600, 500)); padUp(at(6, 400, 500)); padUp(at(7, 600, 500)); return true; })()`);
  eq(await g.ev("traceAt.r"), 0, "let go nearly straight, it snaps straight");
  await g.ev("closeCard()");
}
g.close();

/* ---- Comics: play from a panel, Next, placing anywhere, no hearts, sets ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann");
  openComics(); newComic(); setLayout(3); for(let i = 0; i < 3; i++){ openScene(i); addCast(__bob); addCast(__ann); }
  showCView("cPage"); return true; })()`);
// a tap on the page chooses a panel; Play from here starts there; a tap on the chosen one opens it
const tapPanel = i => g.ev(`(() => { const cv = document.getElementById("cPageCv"), r = cv.getBoundingClientRect(), R = cPageRect, p = cComic.pages[0].panels[${i}];
  cv.dispatchEvent(new MouseEvent("click", {bubbles: true, clientX: r.left + R.x + (p.x + p.w / 2) * R.w, clientY: r.top + R.y + (p.y + p.h / 2) * R.h})); return true; })()`);
await tapPanel(2);
eq(await g.ev("[cPick, document.getElementById('cScene').hidden, !document.getElementById('cPickRow').hidden]"), [2, true, true],
   "a tap on a panel chooses it (and doesn't open it)");
await g.click("#cPlayHere");
eq(await g.ev("[cPlay.i, scene.panel === cComic.pages[0].panels[2]]"), [2, true], "Play from here starts at the chosen panel");
// Next always goes on, even with the script still going
await g.ev(`(() => { stopPlay(); const p = cComic.pages[0].panels[0]; p.beats = [{who: 0, do: "say", text: "a long line that takes its time", when: "open"}]; startPlay(playList(cComic), 0, "page");
  for(let i = 0; i < 60; i++) sceneTick(STEP); return true; })()`);
await g.click("#cNext");
eq(await g.ev("cPlay.i"), 1, "Next goes to the next panel at once, script or no script");
await g.ev("cPlay.i = 2; showPlayPanel()");
await g.click("#cNext");
ok(await g.ev("!document.getElementById('cEnd').hidden"), "and after the last: The end");
await g.ev("stopPlay()");
await tapPanel(2); await tapPanel(2);
ok(await g.ev("!document.getElementById('cScene').hidden && cPanelI === 2"), "a tap on the chosen panel opens it");
// placing: someone let go up in the air stays there, and drops when the panel starts
const air = await g.ev(`(() => { const p = curPanel(), cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect, m = p.cast[0];
  const cx = r.left + R.x + m.x * R.w, cy = r.top + R.y + m.y * R.h;
  sceneDown({currentTarget: cv, pointerId: 3, clientX: cx, clientY: cy});
  sceneMove({pointerId: 3, clientX: cx, clientY: r.top + R.y + .2 * R.h}); sceneUp({pointerId: 3});
  const placed = m.y;
  startPlay([[0, 2]], 0, "scene"); const c = scene.cast[0], y0 = toU(c.body.getPosition().y);
  for(let i = 0; i < 60 * 3; i++) sceneTick(STEP);
  const y1 = toU(c.body.getPosition().y); stopPlay();
  return {placed: +placed.toFixed(2), startsUp: y0 < PANEL_H * .35, lands: y1 > PANEL_H * .6}; })()`);
eq(air, {placed: .2, startsUp: true, lands: true}, "someone let go up in the air stays there, starts there and drops to the floor when it plays");
// no hearts in a comic
eq(await g.ev(`(() => { const p = curPanel(); p.cast[0].x = .45; p.cast[1].x = .55; p.cast[0].y = p.cast[1].y = .7;
  startPlay([[0, 2]], 0, "scene"); let hearts = 0;
  for(let i = 0; i < 60 * 12; i++){ sceneTick(STEP); for(const c of chars) if(c.heart > 0) hearts++; }
  stopPlay(); return hearts; })()`), 0, "two side by side in a panel for 12 seconds: no hearts");
// sets
await g.click("#cSetBtn");
eq(await g.ev("[...document.querySelectorAll('#cSetList .dname')].map(e => e.textContent)"), ["No set", "Hills", "A room", "The park", "+ Draw a set"],
   "the set shelf: none, three built in, and draw your own");
await g.ev(`[...document.querySelectorAll('#cSetList .dcard')][1].querySelector(".thumb").click()`);
eq(await g.ev("[curPanel().set, document.getElementById('cSetSheet').hidden]"), ["stock:hills", true], "picking Hills puts it behind the panel");
const onHill = await g.ev(`(() => { const p = curPanel(); p.cast.length = 1; p.beats = []; p.cast[0].x = .5; p.cast[0].y = .1;
  startPlay([[0, 2]], 0, "scene"); for(let i = 0; i < 60 * 4; i++) sceneTick(STEP);
  const c = scene.cast[0], y = toU(c.body.getPosition().y); stopPlay(); return Math.round(y); })()`);
ok(onHill < 720 * .75, "the set's lines are solid: someone dropped over the hill stands on it, well above the floor (" + onHill + " of " + 720 + ")");
await g.click("#cSetBtn");
await g.ev(`document.querySelector('#cNewSet .thumb').click()`);
eq(await g.ev("[cardOpen, document.getElementById('done').textContent]"), [true, "Use this set"], "+ Draw a set opens the drawing card");
eq(await g.ev("[guideShows(), document.getElementById('card').classList.contains('set'), getComputedStyle(document.getElementById('tinkerBtn')).display]"), [false, true, "none"],
   "a set's card: no place guide and no Tinker");
ok(await g.ev(`document.getElementById("padHint").textContent.startsWith("Draw the set!")`), "and its empty pad asks for a set, not someone");
await g.ev(`(() => { strokes = ${J(D.worm)}; document.getElementById("nameIn").value = "Castle"; syncCard(); letItGo(); return true; })()`);
const setSaved = await g.ev(`(() => { const d = JSON.parse(localStorage.getItem("romp:sets:v1")); return [d.v, d.sets.map(t => t.name), curPanel().set === d.sets[0].id, book.length]; })()`);
eq(setSaved, [1, ["Castle"], true, 2], "a drawn set is kept on the set shelf (not in the book) and used in the panel");
// changing a set after it's made, in place
await g.click("#cSetBtn");
eq(await g.ev(`[...document.querySelectorAll("#cSetList .dcard")].map(c => !!c.querySelector(".edit"))`), [false, false, false, false, true, false],
   "only your own sets have Change");
await g.ev(`document.querySelector("#cSetList .edit").click()`);
eq(await g.ev(`[cardOpen, document.getElementById("cSetSheet").hidden, document.getElementById("done").textContent, document.getElementById("nameIn").value, strokes.length,
  /^Changing Castle/.test(document.getElementById("cardTitle").textContent), document.getElementById("showBtn").hidden]`),
   [true, true, "Save the set", "Castle", 1, true, false], "Change opens the set on the drawing card, with its name, and Just for show");
const set0 = await g.ev("sets[0].id");
await g.ev(`(() => { strokes.push(${J(D.box[0])}); document.getElementById("nameIn").value = "Big castle"; syncCard(); letItGo(); return true; })()`);
eq(await g.ev(`(() => { const d = JSON.parse(localStorage.getItem("romp:sets:v1")); const t = d.sets[0];
  return [d.sets.length, t.id === "${set0}", t.name, t.strokes.length, t.edited > 0, curPanel().set === "${set0}", cardOpen, book.length]; })()`),
   [1, true, "Big castle", 2, true, true, false, 2], "Save the set changes it in place: the same set, so every panel with it changes; nothing goes in the book");
await g.click("#cSetBtn");
await g.ev(`(() => { const rm = document.querySelector("#cSetList .remove"); rm.click(); rm.click(); return true; })()`);
eq(await g.ev(`[sets.length, setById(curPanel().set), JSON.parse(localStorage.getItem("romp:sets:v1")).sets.length]`), [0, null, 0],
   "removing a set: panels that used it just have none");
await g.ev(`document.getElementById("cSetClose").click(); startPlay([[0, 2]], 0, "scene"); for(let i = 0; i < 30; i++) sceneTick(STEP); stopPlay()`);
ok(true, "and they still play");
// Just for show: a line that's only part of the picture
await g.ev("openCard()");
ok(await g.ev(`document.getElementById("showBtn").hidden && !document.getElementById("card").classList.contains("set") && guideShows()`),
   "Just for show isn't on a doodle's card; Tinker and the guide are back");
ok(await g.ev(`document.getElementById("padHint").textContent.startsWith("Draw someone!")`), "and the pad asks for someone again");
await g.ev("closeCard()");
await g.click("#cSetBtn");
await g.ev(`document.querySelector('#cNewSet .thumb').click()`);
ok(await g.ev(`!document.getElementById("showBtn").hidden`), "it is on a set's card");
await g.ev(`(() => { strokes = [${J(stroke(line(0, 800, 1000, 800, 40)))}]; history = []; syncCard(); redrawPad(); return true; })()`);
await g.click("#showBtn");
ok(await g.ev("marking && document.getElementById('showBtn').getAttribute('aria-pressed') === 'true'"), "Just for show is on");
await g.ev(drag(30, "pen", [[500, 800], [520, 800]]));
eq(await g.ev("[strokes.length, strokes[0].deco, history.length]"), [1, 1, 1], "a swipe over a line makes it just for show, as one step");
await g.ev(drag(31, "pen", [[500, 300], [520, 300]]));
eq(await g.ev("history.length"), 1, "a swipe that touches no line isn't a step");
await g.ev(drag(32, "pen", line(150, 800, 850, 800, 20)));
eq(await g.ev("[strokes[0].deco, history.length]"), [undefined, 2], "a second swipe switches it back, once, however long the swipe");
await g.click("#undo");
eq(await g.ev("strokes[0].deco"), 1, "Undo brings it back");
await g.click("#eraser");
ok(await g.ev("erasing && !marking && document.getElementById('showBtn').getAttribute('aria-pressed') === 'false'"), "the eraser and Just for show take turns");
await g.ev(drag(33, "pen", line(150, 700, 150, 900, 10)));
eq(await g.ev("[strokes.length, strokes.every(s => s.deco === 1)]"), [2, true], "rubbing through it leaves two pieces, still just for show");
await g.ev(`(() => { document.getElementById("nameIn").value = "Splash"; letItGo(); return true; })()`);
eq(await g.ev(`JSON.parse(localStorage.getItem("romp:sets:v1")).sets[0].strokes.map(s => s.deco)`), [1, 1], "kept with the set");
const dropIn = `(() => { const p = curPanel(); p.cast.length = 1; p.beats = []; p.cast[0].x = .5; p.cast[0].y = .1;
  startPlay([[0, 2]], 0, "scene"); for(let i = 0; i < 60 * 4; i++) sceneTick(STEP);
  const y = toU(scene.cast[0].body.getPosition().y); stopPlay(); return Math.round(y); })()`;
const through = await g.ev(dropIn);
await g.ev(`(() => { for(const s of sets[0].strokes) delete s.deco; saveSets(); return true; })()`);
const held = await g.ev(dropIn);
ok(through > held + 60 && through > 720 * .8, "someone dropped falls through a line just for show to the floor (" + through + "); the same line solid holds them (" + held + ")");
g.close();
g = await boot(FILE, {storage: {"romp:sets:v1": JSON.stringify({v: 7, sets: []})}});
eq(await g.ev("setsReadOnly"), true, "sets saved by a newer build are left alone");
g.close();

/* ---- Use the drawing: a photo's own lines made into strokes ---- */
g = await boot(FILE);
await g.ev("paused = true");
// on made-up ink (no canvas needed): a pencil ring, a dot, a red crayon line, and a line running off the edge
const lifted = await g.ev(`(() => {
  const N = 200, d = new Uint8ClampedArray(N * N * 4);
  const ink = (x, y, r, g, b) => { if(x < 0 || y < 0 || x >= N || y >= N) return; const i = (y * N + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; };
  for(let y = 0; y < N; y++) for(let x = 0; x < N; x++){
    const r = Math.hypot(x - 100, y - 90);
    if(r > 47.5 && r < 52.5) ink(x, y, 90, 90, 95);                    // the ring, 5 cells wide
    if(Math.hypot(x - 30, y - 30) < 3) ink(x, y, 60, 60, 60);           // an eye
    if(x >= 40 && x <= 160 && Math.abs(y - 170) < 2.5) ink(x, y, 215, 40, 40);   // red crayon
    if(x <= 60 && Math.abs(y - 15) < 2) ink(x, y, 90, 90, 95);          // runs off the left edge
  }
  const out = inkToStrokes(d, N, 5, 0);
  const box = s => { const xs = [], ys = []; for(let i = 0; i < s.p.length; i += 3){ xs.push(s.p[i]); ys.push(s.p[i + 1]); }
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const dots = out.filter(s => s.p.length === 3), lines = out.filter(s => s.p.length > 3);
  const ring = lines.find(s => box(s)[3] < 800), red = lines.find(s => box(s)[1] > 800);
  return {n: out.length, valid: validStrokes(out), dots: dots.map(s => [s.p[0], s.p[1]]),
    ring: ring && {box: box(ring), w: ring.p[2], c: ring.c}, red: red && {box: box(red), c: COLORS[red.c]},
    edge: lines.some(s => box(s)[1] < 120)};
})()`);
ok(lifted.valid && lifted.n <= 5, "made-up ink lifts to a handful of valid strokes: " + lifted.n);
ok(lifted.dots.length === 1 && Math.abs(lifted.dots[0][0] - 152) < 12 && Math.abs(lifted.dots[0][1] - 152) < 12, "a small blob is a dot, where it was: " + J(lifted.dots));
ok(lifted.ring && lifted.ring.box.every((v, i) => Math.abs(v - [252, 202, 752, 702][i]) < 25), "the ring is a line round where the ring was: " + J(lifted.ring && lifted.ring.box));
ok(lifted.ring && lifted.ring.w > 120 && lifted.ring.w < 260 && lifted.ring.c === 0, "a pencil line keeps its weight, in the pen's colour: " + (lifted.ring && lifted.ring.w));
ok(lifted.red && /^#(D7263D|9E1B32|FF6FA8)$/i.test(lifted.red.c), "a red crayon line stays red: " + (lifted.red && lifted.red.c));
ok(!lifted.edge, "a line running off the pad is left out");
// the whole way: Photo, then Use the drawing
if (await g.ev(`(() => { try{ return !!document.createElement("canvas").getContext("2d"); }catch(e){ return false; } })()`)) {
  await g.ev(`(() => { openCard(); const c = document.createElement("canvas"); c.width = 900; c.height = 700; const x = c.getContext("2d");
    const gr = x.createLinearGradient(0, 0, 900, 0); gr.addColorStop(0, "#a3a39c"); gr.addColorStop(1, "#efeee6"); x.fillStyle = gr; x.fillRect(0, 0, 900, 700);
    x.strokeStyle = "#3a3a40"; x.lineWidth = 7; x.lineCap = "round"; x.beginPath();
    x.arc(450, 200, 60, 0, 7); x.moveTo(450, 260); x.lineTo(450, 420); x.moveTo(370, 320); x.lineTo(530, 320);
    x.moveTo(450, 420); x.lineTo(390, 560); x.moveTo(450, 420); x.lineTo(510, 560); x.stroke();
    x.fillStyle = "#3a3a40"; x.beginPath(); x.arc(428, 190, 7, 0, 7); x.arc(472, 190, 7, 0, 7); x.fill();
    return setPhoto(c, 900, 700); })()`);
  ok(await g.ev(`!document.getElementById("photoBar").hidden && !!document.getElementById("photoLift")`), "the photo's bar offers Use the drawing");
  const t0 = Date.now();
  await g.click("#photoLift");
  const ms = Date.now() - t0;
  const got = await g.ev(`({n: strokes.length, valid: validStrokes(strokes), photo: !!tracePic, bar: document.getElementById("photoBar").hidden,
    dots: strokes.filter(s => s.p.length === 3).length, undo: !document.getElementById("undo").disabled})`);
  ok(got.n >= 5 && got.n <= 20 && got.valid, "a photo of a stick figure becomes its own lines: " + got.n + " strokes");
  eq([got.photo, got.bar, got.dots, got.undo], [false, true, 2, true], "the photo goes, the bar goes, both eyes are dots, and Undo is ready");
  ok(ms < 3000, "and it takes a moment, not an age: " + ms + " ms");
  await g.click("#undo");
  eq(await g.ev("[strokes.length, !!tracePic]"), [0, true], "one Undo takes it all back, photo and all");
  await g.click("#photoBtn"); await g.click("#photoLift");
  await g.ev(`(() => { document.getElementById("nameIn").value = "Lifted"; letItGo(); return true; })()`);
  const kept = await g.ev(`(() => { const p = book.find(b => b.name === "Lifted"); return p && {valid: validStrokes(p.strokes), keys: Object.keys(p)}; })()`);
  ok(kept && kept.valid && !kept.keys.some(k => /photo|pic|image/i.test(k)), "kept in the book as an ordinary doodle, lines only");
  ok(!(await g.ev(`JSON.stringify(localStorage).includes("data:image")`)), "and no picture is saved");
}
g.close();

/* ---- zoom lock and rotation ---- */
g = await boot(FILE);
await checkZoomLock(g, DIR, {ok, eq});
eq(await g.ev(`(() => { const fire = (el, type, touches) => { const e = new Event(type, {bubbles:true, cancelable:true});
    Object.defineProperty(e, "touches", {value: touches.map(t => ({touchType: t}))}); Object.defineProperty(e, "scale", {value: 1.3});
    el.dispatchEvent(e); return e.defaultPrevented; };
  openCard();
  const pad = document.getElementById("pad"), name = document.getElementById("nameIn");
  return {padFinger: fire(pad, "touchstart", ["direct"]), padPencil: fire(pad, "touchmove", ["stylus"]),
          namePencil: fire(name, "touchmove", ["stylus"]), namePencilAndHand: fire(name, "touchmove", ["stylus", "direct"]),
          nameTwoFingers: fire(name, "touchmove", ["direct", "direct"])}; })()`),
   {padFinger: true, padPencil: true, namePencil: false, namePencilAndHand: false, nameTwoFingers: true},
   "the pad still keeps every touch from Scribble; the name field leaves the Pencil to Scribble, hand or no hand, and only a two-finger pinch is stopped");
/* turn the iPad with a doodle on the card: the pad re-fits, the doodle is kept.
   The new size is faked through innerWidth/innerHeight, which is all resize()
   reads; in a browser the layout underneath doesn't turn, so no sizes are compared. */
await g.ev(`(() => { strokes = ${J(D.stick)}; history = []; redrawPad(); syncCard(); return true; })()`);
const turn = (w, h) => g.ev(`(() => { Object.defineProperty(window, "innerWidth", {value: ${w}, configurable: true});
  Object.defineProperty(window, "innerHeight", {value: ${h}, configurable: true});
  window.dispatchEvent(new Event("resize")); return [padPx, pad.width === Math.round(padPx * dpr), strokes.length, cardOpen]; })()`);
const tall = await turn(820, 1180), wide = await turn(1180, 820);
eq([tall[1], tall[2], tall[3], wide[1], wide[2], wide[3]], [true, 6, true, true, 6, true], "turning the iPad with the card open re-sizes the pad and keeps the doodle");
await g.ev(`(() => { delete window.innerWidth; delete window.innerHeight; window.dispatchEvent(new Event("resize")); return true; })()`);
/* Tinker adds two rows to the card; on a short screen (an iPad mini on its side
   has 724px of room) the pad has to shrink to fit them. Needs layout. */
if (await g.ev(`document.documentElement.getBoundingClientRect().width > 0`)) {
  const fits = `(() => { const c = document.getElementById("card"), s = c.querySelector(".sheet").getBoundingClientRect(), r = c.getBoundingClientRect();
    return s.top >= r.top + 47 && s.bottom <= r.bottom - 47; })()`;
  await g.ev(`(() => { const c = document.getElementById("card"); c.style.padding = "48px 12px"; sizePad(); return true; })()`);
  ok(await g.ev(fits), "the card fits a short screen");
  await g.ev("setTinker(true)");
  ok(await g.ev(fits), "...and still fits once Tinker is open");
  await g.ev("setTinker(false)");
  ok(await g.ev(fits), "...and after it closes");
}
g.close();

/* ---- Comics: coming and going (Draw in, Pop in, Rub out, Vanish) ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann");
  openComics(); newComic(); setLayout(1); openScene(0); addCast(__bob); addCast(__ann); return true; })()`);
eq(await g.ev(`cleanPanel({x: .1, y: .1, w: .5, h: .5, cast: [{doodle: "a", x: .2, y: .7}], beats: [
  {who: 0, do: "drawin", when: "open"}, {who: 0, do: "popin", extra: 1}, {who: 0, do: "rubout"}, {who: 0, do: "vanish", when: "with"}, {who: 0, do: "dance"}]}).beats.map(b => b.do + " " + b.when)`),
   ["drawin open", "popin after", "rubout after", "vanish with"], "coming and going are steps a saved script keeps");
// the editor: More ▾, then one of them
await g.ev("cSel = 1; renderSceneView()");
eq(await g.ev(`[document.getElementById("cMore").textContent, document.getElementById("cMore").classList.contains("go")]`), ["More ▾", false],
   "More ▾ reads as a menu that opens, not as an action");
await g.click("#cMore");
eq(await g.ev(`document.getElementById("cMore").textContent`), "More ▴", "open, it shows it can close");
eq(await g.ev(`[document.getElementById("cMoreRow").hidden, document.getElementById("cMore").getAttribute("aria-expanded"), document.getElementById("cSayRow").hidden,
  [...document.querySelectorAll("#cMoreRow [data-step]")].map(b => b.dataset.step)]`),
   [false, "true", true, ["drawin", "popin", "rubout", "vanish", "fly", "letgo", "throw", "closeup", "follow", "zoomout"]], "More steps opens a row of other steps");
await g.ev(`document.querySelector('#cMoreRow [data-step=drawin]').click()`);
eq(await g.ev(`[curPanel().beats.map(b => [b.who, b.do, b.when]), document.getElementById("cMoreRow").hidden,
  document.querySelector("#cBeats li .what").textContent, document.querySelector("#cBeats li [aria-label='Nothing to change']").disabled]`),
   [[[1, "drawin", "open"]], true, "1. Ann is drawn in", true], "Draw in is added for whoever is picked; its ✎ has nothing to change");
await g.click("#cMore"); await g.click("#cSay");
ok(await g.ev(`document.getElementById("cMoreRow").hidden && !document.getElementById("cSayRow").hidden`), "Say closes the row of steps");
await g.click("#cSayNo");
eq(await g.ev("[startsOff(curPanel(), 1), startsOff(curPanel(), 0)]"), [true, false], "someone whose first coming-or-going step brings them in starts offstage");
// playing it: offstage, drawn in stroke by stroke, then a body
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 1, do: "drawin", when: "open"}, {who: 0, do: "vanish", when: "after"},
  {who: 1, do: "rubout", when: "after"}, {who: 0, do: "popin", when: "after"}, {who: 1, do: "rubout", when: "with"}]; saveComics(); return true; })()`);
const play = `(() => { startPlay([[0, 0]], 0, "scene"); return true; })()`;
const run = sec => `(() => { for(let i = 0; i < Math.round(${sec} * 60); i++) sceneTick(STEP); return true; })()`;
const now = `(() => { const b = scene.beats.map(s => s.state).join(""), on = scene.cast.map(c => !!c.body);
  return {b, on, chars: chars.length, ghosts: scene.ghosts.map(gh => gh.kind)}; })()`;
await g.ev(play);
eq(await g.ev(now), {b: "00000", on: [true, false], chars: 1, ghosts: []}, "Ann starts offstage: no body, not in the physics");
await g.ev(run(.7));
eq(await g.ev(now), {b: "10000", on: [true, false], chars: 1, ghosts: ["in"]}, "the panel settles, then Draw in starts: still no body while she's being drawn");
const durIn = await g.ev("scene.beats[0].dur");
ok(durIn >= .8 && durIn <= 2.2, "drawing in takes a moment, longer for longer drawings (" + durIn.toFixed(2) + " s)");
await g.ev(run(durIn));
eq(await g.ev(now), {b: "21000", on: [false, true], chars: 1, ghosts: ["shrink"]}, "drawn, she joins the physics; then Bob vanishes: out of the physics at once");
eq(await g.ev("[scene.cast[1].born < clock - .5, Math.abs(toU(scene.cast[1].body.getPosition().x) - scene.cast[1].place[0]) < 3]"), [true, true],
   "she comes in where she was put, without a pop");
await g.ev(run(.4));
eq(await g.ev(now), {b: "22100", on: [false, false], chars: 0, ghosts: ["out"]}, "gone, Bob leaves no trace; Ann is being rubbed out, out of the physics already");
for (let i = 0; i < 300 && !(await g.ev("scene.beats[3].state >= 1")); i++) await g.ev("sceneTick(STEP)");
eq(await g.ev("[Math.abs(toU(scene.cast[0].body.getPosition().x) - scene.cast[0].place[0]) < 3, scene.cast[0].born > clock - .1]"), [true, true],
   "he pops in where he was first put");
await g.ev(run(2));
eq(await g.ev(now), {b: "22222", on: [true, false], chars: 1, ghosts: []}, "Bob is back; Ann, already gone, can't be rubbed out twice: that step is skipped");
ok(await g.ev("scriptDone() && scene.ghosts.length === 0"), "the script ends with nothing left half drawn");
await g.ev("stopPlay()");
// a tap finishes everything at once, and bodies end up where the script says
await g.ev(play); await g.ev(run(.7));
for (let i = 0; i < 8; i++) await g.ev("scriptTap()");
eq(await g.ev(now), {b: "22222", on: [true, false], chars: 1, ghosts: []}, "tapping through: the same ending, at once");
await g.ev("stopPlay()");
// the same each time: seeded
const endAt = () => g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 6; i++) sceneTick(STEP);
  const p = scene.cast[0].body.getPosition(); const r = [Math.round(toU(p.x)), Math.round(toU(p.y))]; stopPlay(); return r; })()`);
eq(await endAt(), await endAt(), "plays out the same way every time");
const kept2 = await g.ev(`JSON.parse(localStorage.getItem("${COMICS}"))`);
eq([kept2.v, kept2.comics[0].pages[0].panels[0].beats.map(b => b.do)], [await g.ev("COMICS_V"), ["drawin", "vanish", "rubout", "popin", "rubout"]], "saved as the current comics version, steps and all");
g.close();
g = await boot(FILE, {storage: {[COMICS]: JSON.stringify({v: 1, comics: [{id: "c1", name: "Old", pages: [{panels: [{x: .1, y: .1, w: .8, h: .8,
  cast: [{doodle: "x", x: .5, y: .5}], beats: [{who: 0, do: "say", text: "hi", when: "open"}]}]}]}]})}});
eq(await g.ev("[comicsReadOnly, comics[0].pages[0].panels[0].beats.length]"), [false, 1], "a comic saved before (v1) loads as it was, and can still be changed");
g.close();

/* ---- Comics: Fly ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann");
  openComics(); newComic(); setLayout(1); openScene(0); addCast(__bob); addCast(__ann); return true; })()`);
eq(await g.ev(`cleanPanel({x: .1, y: .1, w: .5, h: .5, cast: [{doodle: "a", x: .2, y: .7}], beats: [
  {who: 0, do: "fly", x: 1.4, y: .3}, {who: 0, do: "fly", x: .5}, {who: 0, do: "fly", x: .5, y: "up"}]}).beats`),
   [{who: 0, do: "fly", x: 1, y: .3, when: "after"}], "a flight keeps its spot inside the panel; one without a spot is dropped");
const tapAt = (fx, fy) => `(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect;
  sceneDown({currentTarget: cv, pointerId: 1, clientX: r.left + R.x + R.w * ${fx}, clientY: r.top + R.y + R.h * ${fy}}); return true; })()`;
await g.ev("cSel = 1; renderSceneView()");
await g.click("#cMore");
await g.ev(`document.querySelector('#cMoreRow [data-step=fly]').click()`);
eq(await g.ev("[cAim, cAimKind, document.getElementById('cAim').textContent, document.getElementById('cMoreRow').hidden, curPanel().beats.length]"),
   [true, "fly", "Tap where Ann flies to", true, 0], "Fly asks where to: anywhere in the panel, air included");
await g.ev(tapAt(.8, .25));
eq(await g.ev("curPanel().beats.map(b => [b.who, b.do, Math.round(b.x * 10), Math.round(b.y * 100), b.when])"), [[1, "fly", 8, 25, "open"]], "a tap sets where, across and up");
eq(await g.ev(`[document.querySelector("#cBeats li .what").textContent, document.querySelector("#cBeats li [aria-label='Change where they fly']").disabled]`),
   ["1. Ann flies →", false], "listed as a flight, and ✎ can change where");
await g.ev(`document.querySelector("#cBeats li [aria-label='Change where they fly']").click()`);
ok(await g.ev("cAim && cAimKind === 'fly' && document.getElementById('cAim').textContent === 'Tap where Ann flies to now'"), "✎ asks where it flies to now");
await g.ev(tapAt(.6, .2));
eq(await g.ev("curPanel().beats.map(b => [Math.round(b.x * 10), Math.round(b.y * 10)])"), [[6, 2]], "and moves the same step");
await g.click("#cWalk");
eq(await g.ev("[cAim, cAimKind, document.getElementById('cAim').textContent]"), [true, "walk", "Tap where Ann walks to"], "Walk after Fly asks about walking again");
await g.click("#cWalk");
// playing it: an arc through the air, gravity off, then the physics at the spot
await g.ev(`(() => { const p = curPanel(); p.cast[0].x = .2; p.beats = [{who: 0, do: "fly", x: .75, y: .3, when: "open"}]; saveComics(); return true; })()`);
const fstate = `(() => { const c = scene.cast[0], s = scene.beats[0], p = c.body.getPosition();
  return {x: Math.round(toU(p.x)), y: Math.round(toU(p.y)), state: s.state, flying: !!c.flying, g: c.body.getGravityScale(), T: s.flyT, dest: s.dest, from: s.from, arc: s.arc}; })()`;
const frun = sec => `(() => { for(let i = 0; i < Math.round(${sec} * 60); i++) sceneTick(STEP); return true; })()`;
await g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); return true; })()`);
await g.ev(frun(.62));
const f0 = await g.ev(fstate);
eq([f0.state, f0.flying, f0.g], [1, true, 0], "the flight starts as the panel settles: gravity off, the brain resting");
ok(f0.T >= .45 && f0.T <= 2, "a flight takes a moment, longer for longer ways (" + f0.T.toFixed(2) + " s)");
await g.ev(frun(f0.T / 2));
const fmid = await g.ev(fstate);
const midLine = (f0.from[1] + f0.dest[1]) / 2;
ok(fmid.y < midLine - f0.arc * .7 && Math.abs(fmid.x - (f0.from[0] + f0.dest[0]) / 2) < 40,
   "half way, it's on an arc well above the straight line (" + fmid.y + " vs " + Math.round(midLine) + ", arc " + Math.round(f0.arc) + ")");
await g.ev(frun(f0.T / 2 + .05));
const fend = await g.ev(fstate);
ok(Math.hypot(fend.x - fend.dest[0], fend.y - fend.dest[1]) < 40 && fend.state === 2 && !fend.flying && fend.g === 1,
   "it gets to the spot, and the physics takes over (" + fend.x + "," + fend.y + " vs " + fend.dest.map(Math.round) + ")");
await g.ev(frun(3));
const fland = await g.ev(fstate);
ok(fland.y > 720 - 200 && Math.abs(fland.x - fend.dest[0]) < 120, "a spot in the air means a drop from there: it lands below it (" + fland.x + "," + fland.y + ")");
await g.ev("stopPlay()");
const fEnd = () => g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 4; i++) sceneTick(STEP);
  const p = scene.cast[0].body.getPosition(); const r = [Math.round(toU(p.x)), Math.round(toU(p.y))]; stopPlay(); return r; })()`);
eq(await fEnd(), await fEnd(), "a flight plays out the same way every time");
await g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 50; i++) sceneTick(STEP); return true; })()`);
await g.ev(frun(.3)); await g.ev("scriptTap()");
const ftap = await g.ev(fstate);
ok(ftap.state === 2 && !ftap.flying && ftap.g === 1 && Math.hypot(ftap.x - ftap.dest[0], ftap.y - ftap.dest[1]) < 5, "a tap mid-flight puts it at the spot at once");
await g.ev("stopPlay()");
// someone offstage doesn't fly; someone gone stays gone
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 0, do: "vanish", when: "open"}, {who: 0, do: "fly", x: .5, y: .2, when: "after"}]; saveComics();
  startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 2; i++) sceneTick(STEP); return true; })()`);
eq(await g.ev("[scene.beats.map(s => s.state).join(''), !!scene.cast[0].body, !!scene.cast[0].flying]"), ["22", false, false], "a flight for someone who's gone is skipped");
await g.ev("stopPlay()");
ok(await g.ev(`JSON.parse(localStorage.getItem("${COMICS}")).v >= 3`), "saved as comics v3 or later");
g.close();

/* ---- Comics: Holding, Let go, Throw ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann"); window.__cat = keepInBook(${J(D.mouse)}, "Cat");
  openComics(); newComic(); setLayout(1); openScene(0); addCast(__bob); addCast(__ann); return true; })()`);
eq(await g.ev(`cleanPanel({x: .1, y: .1, w: .5, h: .5, cast: [{doodle: "a", x: .2, y: .7, heldBy: 1}, {doodle: "b", x: .4, y: .7, heldBy: 0},
  {doodle: "c", x: .6, y: .7, heldBy: 2}, {doodle: "d", x: .8, y: .7, heldBy: 9}, {doodle: "e", x: .9, y: .7, heldBy: 0}],
  beats: [{who: 4, do: "letgo"}, {who: 4, do: "throw", x: .5, y: 2}, {who: 4, do: "throw", x: .5}]}).cast.map(m => m.heldBy === undefined ? -1 : m.heldBy)`),
   [-1, 0, -1, -1, 0], "held by someone else in the panel only: not by themselves or someone missing, and a circle is broken (one link dropped)");
eq(await g.ev(`cleanPanel({x: .1, y: .1, w: .5, h: .5, cast: [{doodle: "a", x: .2, y: .7}],
  beats: [{who: 0, do: "letgo"}, {who: 0, do: "throw", x: .5, y: 2}, {who: 0, do: "throw", x: .5}]}).beats`),
   [{who: 0, do: "letgo", when: "after"}, {who: 0, do: "throw", x: .5, y: 1, when: "after"}], "Let go and Throw are kept; a throw needs a spot");
// the editor: Ann held by Bob
const tapXY = (fx, fy) => `(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect;
  sceneDown({currentTarget: cv, pointerId: 1, clientX: r.left + R.x + R.w * fx(${fx}), clientY: r.top + R.y + R.h * ${fy}}); return true; })()`.replace("fx(", "(");
await g.ev(`(() => { const p = curPanel(); p.cast[0].x = .3; p.cast[1].x = .42; p.cast[1].y = p.cast[0].y - .08; saveComics(); cSel = 1; renderSceneView(); return true; })()`);
await g.click("#cMore");
eq(await g.ev(`[document.getElementById("cHeldBy").textContent, document.querySelector("#cMoreRow [data-step=letgo]").disabled, document.querySelector("#cMoreRow [data-step=throw]").disabled]`),
   ["🤲 Held by…", true, true], "Let go and Throw wait until someone is held");
await g.click("#cHeldBy");
eq(await g.ev("[cAim, cAimKind, document.getElementById('cAim').textContent]"), [true, "holder", "Tap who holds Ann"], "Held by… asks who holds them");
const bobAt = await g.ev("[curPanel().cast[0].x, curPanel().cast[0].y]");
await g.ev(tapXY(bobAt[0], bobAt[1]));
eq(await g.ev("[curPanel().cast[1].heldBy, cAim]"), [0, false], "a tap on Bob: Ann is held by Bob");
await g.click("#cMore");
eq(await g.ev(`[document.getElementById("cHeldBy").textContent, document.querySelector("#cMoreRow [data-step=letgo]").disabled]`), ["🤲 Not held", false], "now Let go and Throw are there");
await g.ev(`document.querySelector('#cMoreRow [data-step=letgo]').click()`);
eq(await g.ev(`[curPanel().beats.map(b => b.do), document.querySelector("#cBeats li .what").textContent]`), [["letgo"], "1. Bob lets go of Ann"], "Let go, said the holder's way");
await g.ev("cSel = 0; renderSceneView()");
await g.click("#cMore");
await g.click("#cHeldBy");
const annAt = await g.ev("[curPanel().cast[1].x, curPanel().cast[1].y]");
await g.ev(tapXY(annAt[0], annAt[1]));
eq(await g.ev("curPanel().cast[0].heldBy"), undefined, "Bob can't be held by Ann while she's held by him");
// playing: carried along as Bob walks, then let go
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 0, do: "walk", to: .7, when: "open"}, {who: 1, do: "letgo", when: "after"}]; saveComics(); return true; })()`);
const hrun = sec => `(() => { for(let i = 0; i < Math.round(${sec} * 60); i++) sceneTick(STEP); return true; })()`;
const gap = `(() => { const a = scene.cast[0].body.getPosition(), b = scene.cast[1].body.getPosition(); return Math.round(toU(Math.hypot(a.x - b.x, a.y - b.y))); })()`;
await g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); return true; })()`);
await g.ev(hrun(.3));
const g0 = await g.ev(gap);
eq(await g.ev("[!!scene.cast[1].holdJoint, scene.cast[1].carried === scene.cast[0], scene.cast[0].holding === scene.cast[1]]"), [true, true, true], "playing, Ann is welded to Bob");
await g.ev(hrun(1.5));
const moved = await g.ev("Math.round(toU(scene.cast[0].body.getPosition().x)) - Math.round(scene.cast[0].place[0])");
ok(moved > 60 && Math.abs((await g.ev(gap)) - g0) < 8, "Bob walks and carries her the same distance from him (moved " + moved + ", gap " + g0 + ")");
for (let i = 0; i < 15 && !(await g.ev("scene.beats[1].state === 2")); i++) await g.ev(hrun(1));
eq(await g.ev("[scene.beats.map(s => s.state).join(''), !!scene.cast[1].holdJoint, !!scene.cast[1].carried, scene.cast[0].holding]"), ["22", false, false, null], "Let go: she's free");
await g.ev(hrun(4));
ok(await g.ev("scene.unpair.length === 0 && scene.cast[1].body.getFixtureList().getFilterGroupIndex() === 0"), "once apart, they bump into each other again");
await g.ev("stopPlay()");
// a throw: on the arc that lands on the spot
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 1, do: "throw", x: .85, y: .45, when: "open"}]; saveComics(); return true; })()`);
await g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); return true; })()`);
await g.ev(hrun(.62));
const th = await g.ev("[scene.beats[0].state, scene.beats[0].flyT, scene.beats[0].dest, !!scene.cast[1].holdJoint, !!scene.cast[1].flying]");
eq([th[0], th[3], th[4]], [1, false, true], "Throw lets go and sends her off, her brain resting while she flies");
await g.ev(hrun(th[1] + .02));
const tl = await g.ev(`(() => { const p = scene.cast[1].body.getPosition(); return [Math.round(toU(p.x)), Math.round(toU(p.y)), scene.beats[0].state, !!scene.cast[1].flying]; })()`);
ok(Math.hypot(tl[0] - th[2][0], tl[1] - th[2][1]) < 70 && tl[2] === 2 && !tl[3],
   "she comes down on the spot (" + tl.slice(0, 2) + " vs " + th[2].map(Math.round) + ")");
await g.ev("stopPlay()");
const thEnd = () => g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 3; i++) sceneTick(STEP);
  const p = scene.cast[1].body.getPosition(); const r = [Math.round(toU(p.x)), Math.round(toU(p.y))]; stopPlay(); return r; })()`);
eq(await thEnd(), await thEnd(), "a throw plays out the same way every time");
// flying takes along what's held; vanishing lets go
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 0, do: "fly", x: .6, y: .3, when: "open"}]; saveComics(); startPlay([[0, 0]], 0, "scene"); return true; })()`);
await g.ev(hrun(.3)); const hg0 = await g.ev(gap);
await g.ev(hrun(1.2));
ok(await g.ev("scene.cast[1].body.getGravityScale() === 0 || scene.beats[0].state === 2") && Math.abs((await g.ev(gap)) - hg0) < 10, "Bob flies and takes her with him");
await g.ev(hrun(2));
ok(await g.ev("scene.beats[0].state === 2 && scene.cast[1].body.getGravityScale() === 1 && scene.cast[0].body.getGravityScale() === 1"), "and both land with gravity back");
await g.ev("stopPlay()");
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 0, do: "vanish", when: "open"}, {who: 1, do: "letgo", when: "after"}, {who: 1, do: "throw", x: .5, y: .5, when: "after"}]; saveComics();
  startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 2; i++) sceneTick(STEP); return true; })()`);
eq(await g.ev("[scene.beats.map(s => s.state).join(''), !!scene.cast[0].body, !!scene.cast[1].body, !!scene.cast[1].holdJoint]"), ["222", false, true, false],
   "Bob vanishes: Ann drops free, and Let go or Throw after that are skipped");
await g.ev("stopPlay()");
// taking someone out keeps the holds pointing at the right people
await g.ev(`(() => { addCast(__cat); const p = curPanel(); p.cast[2].heldBy = 1; delete p.cast[1].heldBy; p.cast[1].heldBy = 0; saveComics(); return true; })()`);
await g.ev("cSel = 0; renderSceneView()"); await g.click("#cOut");
eq(await g.ev("curPanel().cast.map(m => m.heldBy === undefined ? -1 : m.heldBy)"), [-1, 0], "Take out: who they held is free, and the rest still point at the right holder");
ok(await g.ev(`JSON.parse(localStorage.getItem("${COMICS}")).v >= 4`), "saved as comics v4 or later");
g.close();

/* ---- Comics: camera steps ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob"); window.__ann = keepInBook(${J(D.ball)}, "Ann");
  openComics(); newComic(); setLayout(1); openScene(0); addCast(__bob); addCast(__ann); return true; })()`);
eq(await g.ev(`cleanPanel({x: .1, y: .1, w: .5, h: .5, cast: [{doodle: "a", x: .2, y: .7}], beats: [
  {who: 0, do: "closeup", when: "open"}, {who: 0, do: "follow"}, {who: 0, do: "zoomout", when: "with"}, {who: 0, do: "pan"}]}).beats.map(b => b.do + " " + b.when)`),
   ["closeup open", "follow after", "zoomout with"], "camera steps are kept in a saved script");
await g.ev("cSel = 0; renderSceneView()");
await g.click("#cMore");
await g.ev(`document.querySelector('#cMoreRow [data-step=closeup]').click()`);
await g.click("#cMore");
await g.ev(`document.querySelector('#cMoreRow [data-step=zoomout]').click()`);
eq(await g.ev(`[...document.querySelectorAll("#cBeats li .what")].map(e => e.textContent)`), ["1. 🎥 Close-up on Bob", "2. 🎥 The camera zooms out"], "listed as camera steps");
ok(await g.ev(`[...document.querySelectorAll("#cBeats li [aria-label='Nothing to change']")].every(b => b.disabled)`), "nothing to change on them but when");
const crun = sec => `(() => { for(let i = 0; i < Math.round(${sec} * 60); i++) sceneTick(STEP); return true; })()`;
const cam = `(() => { const c = scene.cam, b = scene.cast[0].body.getPosition(), hw = scene.Ws / (2 * c.z), hh = PANEL_H / (2 * c.z);
  return {z: +c.z.toFixed(2), x: Math.round(c.x), y: Math.round(c.y), bx: Math.round(toU(b.x)), by: Math.round(toU(b.y)), Ws: scene.Ws,
    inside: c.x - hw >= -.5 && c.x + hw <= scene.Ws + .5 && c.y - hh >= -.5 && c.y + hh <= PANEL_H + .5, states: scene.beats.map(s => s.state).join("")}; })()`;
await g.ev(`(() => { curPanel().beats[1].when = "tap"; saveComics(); startPlay([[0, 0]], 0, "scene"); return true; })()`);
const c0 = await g.ev(cam);
eq([c0.z, c0.x, c0.y], [1, Math.round(c0.Ws / 2), 360], "the camera starts on the whole panel");
await g.ev(crun(.6 + .75));
const c1 = await g.ev(cam);
ok(c1.z > 1.35 && c1.inside && Math.abs(c1.x - c1.bx) < c1.Ws / (2 * c1.z) && c1.states === "20",
   "Close-up: zoomed in (" + c1.z + "x) on Bob, never past the panel's edges, done once eased");
await g.ev(crun(1));
ok(Math.abs((await g.ev(cam)).z - c1.z) < .05, "and it holds the shot");
await g.ev("scriptTap()");
await g.ev(crun(2));
const c2 = await g.ev(cam);
ok(Math.abs(c2.z - 1) < .03 && Math.abs(c2.x - c2.Ws / 2) < 6 && c2.states === "22", "Zoom out: the whole panel again (" + c2.z + "x)");
await g.ev("stopPlay()");
// Follow: the camera keeps a walker in view
await g.ev(`(() => { const p = curPanel(); p.cast[0].x = .2; p.beats = [{who: 0, do: "follow", when: "open"}, {who: 0, do: "walk", to: .85, when: "with"}]; saveComics(); return true; })()`);
await g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); return true; })()`);
await g.ev(crun(1.2));
const f1 = await g.ev(cam);
let seen = true, onHim = true, last = f1;
for (let i = 0; i < 8; i++) {
  await g.ev(crun(.5)); const f = last = await g.ev(cam), hw = f.Ws / (2 * f.z);
  seen = seen && Math.abs(f.x - f.bx) < hw && f.inside;
  onHim = onHim && Math.abs(f.x - clamp(f.bx, hw, f.Ws - hw)) < 45;       // where Bob is, as far as the edges allow
}
ok(f1.z >= 1.55 && seen && onHim && last.bx > f1.bx + 40 && last.x > f1.x + 25,
   "Follow: Bob stays in view as he walks, and the camera goes with him (" + f1.x + " → " + last.x + ", Bob " + f1.bx + " → " + last.bx + ")");
await g.ev("stopPlay()");
// a close-up on someone who isn't there is skipped; a tap goes straight to the shot
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 0, do: "vanish", when: "open"}, {who: 0, do: "closeup", when: "after"}]; saveComics();
  startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 2; i++) sceneTick(STEP); return [scene.beats.map(s => s.state).join(""), +scene.cam.z.toFixed(2)]; })()`);
eq(await g.ev("[scene.beats.map(s => s.state).join(''), +scene.cam.z.toFixed(2)]"), ["22", 1], "a close-up on someone gone is skipped");
await g.ev("stopPlay()");
await g.ev(`(() => { const p = curPanel(); p.beats = [{who: 0, do: "closeup", when: "open"}]; saveComics();
  startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 40; i++) sceneTick(STEP); sceneTick(STEP); return true; })()`);
await g.ev("scriptTap()");
ok(await g.ev("scene.beats[0].state === 2 && Math.abs(scene.cam.z - scene.camTo.z) < .01"), "a tap goes straight to the shot");
ok(await g.ev("(() => { try{ drawStage(); return true; }catch(e){ return false; } })()"), "the stage draws through the camera");
await g.ev("stopPlay()");
const camEnd = () => g.ev(`(() => { const p = curPanel(); p.beats = [{who: 0, do: "follow", when: "open"}, {who: 0, do: "walk", to: .85, when: "with"}]; saveComics();
  startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 60 * 4; i++) sceneTick(STEP); const r = [Math.round(scene.cam.x), +scene.cam.z.toFixed(3)]; stopPlay(); return r; })()`);
eq(await camEnd(), await camEnd(), "the camera plays out the same way every time");
ok(await g.ev(`JSON.parse(localStorage.getItem("${COMICS}")).v >= 5`), "saved as comics v5 or later");
g.close();

/* ---- Comics: Just a thing, and stock props ---- */
g = await boot(FILE);
await g.ev("paused = true");
await g.ev(`(() => { book = []; window.__bob = keepInBook(${J(D.stick)}, "Bob");
  openComics(); newComic(); setLayout(1); openScene(0); addCast(__bob); return true; })()`);
eq(await g.ev("STOCK_PROPS.map(p => [p.id, p.name, !!castLook({doodle: p.id, x: .5, y: .5, size: 1, facing: 1, tilt: 0})])"),
   [["prop:ball", "Ball", true], ["prop:box", "Box", true], ["prop:drum", "Drum", true]], "three stock props, each drawn ready to place");
eq(await g.ev(`[{doodle: "a", x: .5, y: .5, thing: true}, {doodle: "a", x: .5, y: .5, thing: "yes"}, {doodle: "a", x: .5, y: .5, thing: false}].map(m => "thing" in cleanCast(m))`),
   [true, false, false], "Just a thing is saved as true, or not at all");
eq(await g.ev(`(() => { const h = () => document.getElementById("cSceneCv").getBoundingClientRect().height;
  cSel = -1; renderSceneView(); const a = h(); cSel = 0; renderSceneView(); const b = h(); cSel = -1; renderSceneView(); return a === b; })()`), true,
   "picking someone never changes the panel's size: their buttons keep their room");
await g.click("#cProp");
eq(await g.ev(`[document.getElementById("cPropSheet").hidden, [...document.querySelectorAll("#cPropList .dname")].map(e => e.textContent)]`),
   [false, ["Ball", "Box", "Drum"]], "+ Prop opens a shelf of props");
const bookBefore = await g.ev("book.length");
await g.ev(`document.querySelector('#cPropList [data-prop="prop:ball"]').click()`);
eq(await g.ev(`(() => { const p = curPanel(), m = p.cast[p.cast.length - 1]; return [document.getElementById("cPropSheet").hidden, m.doodle, m.thing, castName(m), cSel, book.length]; })()`),
   [true, "prop:ball", true, "Ball", 1, bookBefore], "a tap puts the ball in the panel, as a thing; props never go in the book");
await g.click("#cMore");
eq(await g.ev(`[document.getElementById("cThing").getAttribute("aria-pressed"), document.getElementById("cWalk").disabled]`), ["true", true], "the ball shows Just a thing; it can't Walk");
await g.click("#cThing");
eq(await g.ev(`["thing" in curPanel().cast[1], document.getElementById("cThing").getAttribute("aria-pressed"), document.getElementById("cWalk").disabled]`), [false, "false", false],
   "Just a thing again turns it back into someone");
await g.click("#cThing");
ok(await g.ev("curPanel().cast[1].thing === true"), "and back");
// any doodle can be a thing; a walk for it is listed as one it can't do, and skipped
await g.ev(`(() => { const p = curPanel(); p.cast[0].thing = true; p.beats = [{who: 0, do: "walk", to: .8, when: "open"}]; saveComics(); cSel = -1; renderSceneView(); return true; })()`);
eq(await g.ev(`document.querySelector("#cBeats li .what").textContent`), "1. Bob walks → (a thing can't walk)", "a walk for a thing says it can't");
await g.ev(`(() => { startPlay([[0, 0]], 0, "scene"); for(let i = 0; i < 50; i++) sceneTick(STEP); return true; })()`);
eq(await g.ev("[scene.beats[0].state, scene.cast[0].thing, scene.cast[1].thing]"), [2, true, true], "playing, it's skipped; both are things");
// a thing never moves by itself: on the floor, it stays put
await g.ev(crun(1.5));
const still0 = await g.ev("scene.cast.map(c => { const p = c.body.getPosition(); return [toU(p.x), toU(p.y)]; })");
let still = true;
for (let i = 0; i < 6; i++) {
  await g.ev(crun(.5));
  const now = await g.ev("scene.cast.map(c => { const p = c.body.getPosition(); return [toU(p.x), toU(p.y)]; })");
  still = still && now.every((p, k) => Math.hypot(p[0] - still0[k][0], p[1] - still0[k][1]) < 4);
}
ok(still, "settled, a thing stays put: no hops, no wandering home");
await g.ev("stopPlay()");
// held and thrown, a thing goes where it's thrown and stays down
await g.ev(`(() => { const p = curPanel(); delete p.cast[0].thing; p.cast[0].x = .3; p.cast[1].x = .42; p.cast[1].y = p.cast[0].y - .08; p.cast[1].heldBy = 0;
  p.beats = [{who: 1, do: "throw", x: .8, y: .5, when: "open"}]; saveComics(); startPlay([[0, 0]], 0, "scene"); return true; })()`);
await g.ev(crun(.62));
const tt = await g.ev("[scene.beats[0].flyT, scene.beats[0].dest]");
await g.ev(crun(tt[0] + .02));
const land = await g.ev(`(() => { const p = scene.cast[1].body.getPosition(); return [toU(p.x), toU(p.y)]; })()`);
ok(Math.hypot(land[0] - tt[1][0], land[1] - tt[1][1]) < 70, "a held thing can be thrown to a spot");
await g.ev("stopPlay()");
eq(await g.ev(`(() => { const d = JSON.parse(localStorage.getItem("${COMICS}")); return [d.v, d.comics[0].pages[0].panels[0].cast.map(m => [m.doodle.startsWith("prop:"), !!m.thing])]; })()`),
   [await g.ev("COMICS_V"), [[false, false], [true, true]]], "saved at the current comics version, prop and thing and all");
g.close();

/* ---- Just a thing in Romp's world ---- */
g = await boot(FILE);
await g.ev("paused = true; goTo('ledges'); true");
await g.ev("openCard()");
eq(await g.ev(`[getComputedStyle(document.getElementById("thingBtn")).display !== "none", document.getElementById("thingBtn").getAttribute("aria-pressed")]`), [true, "false"],
   "the drawing card has Just a thing, off to start");
await g.click("#thingBtn");
await g.ev(`(() => { strokes = ${J(D.box)}; syncCard(); document.getElementById("nameIn").value = "Block"; letItGo(); return true; })()`);
const wb = await g.ev(`(() => { const c = chars[chars.length - 1], page = bookEntry(c.bookId); return [c.thing, page && page.thing, page && page.name]; })()`);
eq(wb, [true, true, "Block"], "put in the world as a thing, and kept in the book as one");
await g.ev("for(let i = 0; i < 180; i++) tick(STEP)");
const wp0 = await g.ev("(() => { const p = chars[chars.length - 1].body.getPosition(); return [toU(p.x), toU(p.y)]; })()");
let wstill = true;
for (let i = 0; i < 6; i++) {
  await g.ev("for(let i = 0; i < 30; i++) tick(STEP)");
  const p = await g.ev("(() => { const p = chars[chars.length - 1].body.getPosition(); return [toU(p.x), toU(p.y)]; })()");
  wstill = wstill && Math.hypot(p[0] - wp0[0], p[1] - wp0[1]) < 4;
}
ok(wstill, "settled in the world, a thing stays put: no hops, no wandering");
// kept: in the world's save and the book's
await g.ev("save()");
eq(await g.ev(`(() => { const w = JSON.parse(localStorage.getItem("romp:world:v1")), b = JSON.parse(localStorage.getItem("romp:book:v1"));
  return [w.v, w.chars[w.chars.length - 1].thing, b.v, b.doodles.find(d => d.name === "Block").thing]; })()`), [6, true, 5, true], "saved as a thing (world v6, book v5)");
// the book drops it in as a thing; Change keeps the toggle
await g.ev(`(() => { const page = book.find(d => d.name === "Block"); spawn(clone(page.strokes), {bookId: page.id, hinges: page.hinges, thing: page.thing}); return true; })()`);
ok(await g.ev("chars[chars.length - 1].thing === true"), "a thing from the book comes out as a thing");
await g.ev(`(() => { const page = book.find(d => d.name === "Block"); openCard({strokes: page.strokes, hinges: page.hinges, name: page.name, bookId: page.id, thing: page.thing}); return true; })()`);
eq(await g.ev(`document.getElementById("thingBtn").getAttribute("aria-pressed")`), "true", "Change drawing shows it's a thing");
await g.click("#thingBtn");
await g.ev("letItGo()");
eq(await g.ev(`[book.find(d => d.name === "Block").thing, chars[chars.length - 1].thing]`), [undefined, false], "turned off there, the page and the new one are someone again");
// press and hold: the character's sheet has it too, and the page follows
await g.ev(`(() => { openWho(chars[chars.length - 1]); return true; })()`);
eq(await g.ev(`document.getElementById("whoThing").getAttribute("aria-pressed")`), "false", "the character's sheet shows Just a thing");
await g.click("#whoThing");
eq(await g.ev(`[chars[chars.length - 1].thing, book.find(d => d.name === "Block").thing, document.getElementById("whoThing").getAttribute("aria-pressed")]`), [true, true, "true"],
   "a tap makes it a thing, and its page in the book too");
await g.click("#whoThing");
eq(await g.ev(`[chars[chars.length - 1].thing, book.find(d => d.name === "Block").thing]`), [false, undefined], "and back");
await g.ev("closeWho()");
// not on a set's card; a thing from the book comes into a comic as a thing
await g.ev(`(() => { const pg = book.find(d => d.name === "Block"); pg.thing = true; saveBook(); openComics(); newComic(); setLayout(1); openScene(0); addCast(pg); return true; })()`);
ok(await g.ev("curPanel().cast[0].thing === true"), "a thing from the book comes into a comic as a thing");
await g.ev(`(() => { openSets(); document.querySelector("#cNewSet .thumb").click(); return true; })()`);
eq(await g.ev(`getComputedStyle(document.getElementById("thingBtn")).display`), "none", "a set's card has no Just a thing");
await g.ev("closeCard()");
await g.click("#cDraw");
await g.click("#thingBtn");
await g.ev(`(() => { strokes = ${J(D.box)}; syncCard(); document.getElementById("nameIn").value = "Crate"; letItGo(); return true; })()`);
eq(await g.ev("[curPanel().cast[1].thing, book.find(d => d.name === 'Crate').thing]"), [true, true], "drawn as a thing for a comic: a thing there and in the book");
g.close();
// older saves load as they were; a page's thing is only ever true
g = await boot(FILE, {storage: {"romp:book:v1": JSON.stringify({v: 4, doodles: [{id: "a", name: "A", strokes: D.ball, stars: 0, made: 1, thing: "yes"}, {id: "b", name: "B", strokes: D.ball, stars: 0, made: 1, thing: true}]})}});
eq(await g.ev("[bookReadOnly, book.map(d => d.thing)]"), [false, [undefined, true]], "a v4 book loads; Just a thing is true or not there");
g.close();

/* ---- Comics: Show me how (the lesson) ---- */
g = await boot(FILE);
await g.ev("paused = true; openComics(); true");
await g.click("#cHow");
const coach = `[lesson ? lesson.i : -1, document.getElementById("cCoach").hidden, document.getElementById("cCoachSay").textContent, [...document.querySelectorAll(".coachme")].map(e => e.id || e.dataset.step)]`;
const tickL = "lessonTick()";
eq(await g.ev(`[comics.length, cComic.id, cComic.name, lp().cast.map(m => [castName(m), !!m.thing]), book.length, !!castLook(lp().cast[0])]`),
   [1, "guide-pip", "Pip and the ball", [["Pip", false], ["Ball", true]], 0, true], "Show me how makes Pip's comic and opens it; Pip isn't in the book");
eq(await g.ev(coach), [0, false, "This is Pip’s comic. Tap the panel!", ["cPageCv"]], "the coach says what to tap, and it glows");
await g.ev("cPick = 0; renderPageView(); " + tickL);
eq((await g.ev(coach)).slice(0, 4).filter((v, i) => i !== 2), [1, false, ["cEditPanel"]], "done, it moves on: Change this panel glows");
await g.click("#cEditPanel"); await g.ev(tickL);
eq((await g.ev(coach))[0], 2, "in the panel: pick Pip");
await g.ev("cSel = 0; renderSceneView(); " + tickL);
eq((await g.ev(coach))[3], ["cSay"], "Say glows");
await g.click("#cSay"); await g.ev(tickL);
eq((await g.ev(coach))[3], ["cSayIn", "cSayOk"], "then the words and Add");
await g.ev(`document.getElementById("cSayIn").value = "Catch!"`); await g.click("#cSayOk"); await g.ev(tickL);
eq((await g.ev(coach))[3], ["cWalk"], "a bubble is in the script: on to Walk");
await g.click("#cWalk"); await g.ev(tickL);
eq((await g.ev(coach))[3], ["cSceneCv"], "then the panel, for where");
await g.ev(`(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect;
  sceneDown({currentTarget: cv, pointerId: 1, clientX: r.left + R.x + R.w * .6, clientY: r.top + R.y + R.h * .9}); lessonTick(); return true; })()`);
eq((await g.ev(coach))[3], ["cTry"], "a walk is in: Try it glows");
await g.click("#cTry"); await g.ev(tickL);
eq((await g.ev(coach)).slice(0, 2).concat([(await g.ev(coach))[3]]), [6, false, ["cStop"]], "playing, the coach stays on top and points at ✕");
await g.ev("for(let i = 0; i < 60 * 8; i++) sceneTick(STEP)");
const pipAt = await g.ev("[scriptDone(), +(toU(scene.cast[0].body.getPosition().x) / scene.Ws).toFixed(2)]");
ok(pipAt[0] && Math.abs(pipAt[1] - .6) < .12, "Pip really says it and walks there (" + pipAt + ")");
await g.click("#cStop"); await g.ev(tickL);
eq((await g.ev(coach))[0], 7, "back: now the ball");
await g.ev("cSel = 1; renderSceneView(); " + tickL);
eq((await g.ev(coach))[3], ["cMore"], "the ball picked: More ▾ glows");
await g.click("#cMore"); await g.ev(tickL);
eq((await g.ev(coach))[3], ["cHeldBy"], "then Held by…");
await g.click("#cHeldBy");
await g.ev(`(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect, m = curPanel().cast[0];
  sceneDown({currentTarget: cv, pointerId: 1, clientX: r.left + R.x + R.w * m.x, clientY: r.top + R.y + R.h * m.y}); lessonTick(); return true; })()`);
eq([await g.ev("lp().cast[1].heldBy"), (await g.ev(coach))[0]], [0, 9], "Pip holds the ball: on to Throw");
await g.ev("cSel = 1; renderSceneView()"); await g.click("#cMore"); await g.ev(tickL);
eq((await g.ev(coach))[3], ["throw"], "Throw glows in the row");
await g.ev(`document.querySelector("#cMoreRow [data-step=throw]").click()`);
await g.ev(`(() => { const cv = document.getElementById("cSceneCv"), r = cv.getBoundingClientRect(), R = cSceneRect;
  sceneDown({currentTarget: cv, pointerId: 1, clientX: r.left + R.x + R.w * .9, clientY: r.top + R.y + R.h * .5}); lessonTick(); return true; })()`);
eq((await g.ev(coach))[0], 10, "a throw is in: Try it again");
await g.click("#cTry"); await g.ev(tickL); await g.ev("for(let i = 0; i < 60 * 8; i++) sceneTick(STEP)");
ok(await g.ev("scriptDone() && !scene.cast[1].holdJoint && toU(scene.cast[1].body.getPosition().x) > toU(scene.cast[0].body.getPosition().x) + 60"),
   "Pip carries the ball along, then throws it on ahead");
await g.click("#cStop"); await g.ev(tickL);
eq([(await g.ev(coach))[0], await g.ev(`[document.getElementById("cCoachStop").textContent, document.getElementById("cCoachN").textContent]`)], [12, ["Done", "★"]], "the end: You did it!");
await g.click("#cCoachStop");
eq(await g.ev(`[lesson, document.getElementById("cCoach").hidden, document.querySelectorAll(".coachme").length, comics.length]`), [null, true, 0, 1], "Done puts the coach away; the comic stays");
// again: one guide comic only, made afresh; leaving it ends the lesson
await g.ev("showCView('cShelf')"); await g.click("#cHow");
eq(await g.ev("[comics.length, lp().beats.length, lesson.i]"), [1, 0, 0], "Show me how again starts over with a fresh copy, still only one");
await g.ev("showCView('cShelf'); lessonTick()");
eq(await g.ev(`[lesson, document.getElementById("cCoach").hidden]`), [null, true], "leaving Pip's comic ends the lesson");
await g.click("#cHow"); await g.ev("closeComics(); lessonTick()");
eq(await g.ev("lesson"), null, "so does leaving Comics");
g.close();

process.exit(report("romp") ? 0 : 1);
