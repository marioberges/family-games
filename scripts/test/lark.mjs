import { boot, ok, eq, report } from "./harness.mjs";
import { checkZoomLock, checkFieldSizes } from "./zoomlock.mjs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
const GAMES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "games");
const DIR = path.join(GAMES, "lark");
const FILE = path.join(DIR, "index.html");
const KEY = "lark:prefs:v1";

/* No microphone here, so the ear is tested with made-up voices: a synthesizer
   that hums like a person does, with harmonics stronger than the fundamental,
   vibrato, slides between notes, a dip in volume between repeated notes,
   breath noise, and the odd octave slip. It runs inside the page, through the
   same detect() and splitNotes() the iPad runs. Every call is awaited so this
   suite also runs under a browser-backed rig. */
const SYNTH = `
window.__rng = (() => { let s = 12345; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; })();
window.__hum = function(notes, o = {}){
  const sr = o.sr || 48000, harm = o.harm || [0.6, 1, 0.5, 0.3, 0.15];
  const vib = o.vib === undefined ? 0.25 : o.vib, glide = o.glide === undefined ? 0.06 : o.glide;
  const dips = o.dips !== false, noise = o.noise === undefined ? 0.01 : o.noise;
  const lead = 0.3, tail = 0.4;
  const total = lead + notes.reduce((a, n) => a + n[1], 0) + tail;
  const out = new Float32Array(Math.ceil(total * sr));
  let ph = 0, t0 = lead, prev = notes[0][0];
  const starts = notes.map(n => { const s = t0; t0 += n[1]; return s; });
  for(let i = 0; i < out.length; i++){
    const t = i / sr;
    let k = -1;
    for(let q = 0; q < notes.length; q++) if(t >= starts[q] && t < starts[q] + notes[q][1]) k = q;
    let amp = 0, m = prev;
    if(k >= 0){
      const [mm, len] = notes[k], st = starts[k], into = t - st;
      const from = k > 0 ? notes[k - 1][0] : mm;
      m = into < glide ? from + (mm - from) * into / glide : mm;
      if(o.drift && into > 0) m += o.drift * into / len;
      m += vib * Math.min(1, into / 0.2) * Math.sin(2 * Math.PI * 5.5 * t);
      amp = Math.min(1, into / 0.04);
      const next = notes[k + 1];
      const dipHere = dips && next && (Math.abs(next[0] - mm) < 0.5 || o.dipAll);
      if(dipHere && len - into < 0.07) amp *= 0.12;
      if(!next && len - into < 0.06) amp *= (len - into) / 0.06;
      prev = m;
    }
    ph += 2 * Math.PI * 440 * Math.pow(2, (m - 69) / 12) / sr;
    let v = 0;
    for(let h = 0; h < harm.length; h++) v += harm[h] * Math.sin((h + 1) * ph);
    out[i] = 0.12 * amp * v + noise * (window.__rng() * 2 - 1);
  }
  return out;
};
window.__frames = function(sig, sr = 48000, slip){
  const N = 2048, hop = 800, fr = [];
  for(let s = 0; s + N <= sig.length; s += hop){
    const f = detect(sig.subarray(s, s + N), sr);
    f.t = (s + N) / sr;
    fr.push(f);
  }
  if(slip) for(const i of slip) if(fr[i] && fr[i].hz > 0) fr[i] = {...fr[i], hz: fr[i].hz * 2};
  return fr;
};
window.__tone = function(hz, secs = 0.1, sr = 48000, harm = [1]){
  const out = new Float32Array(Math.ceil(secs * sr));
  for(let i = 0; i < out.length; i++){ let v = 0; for(let h = 0; h < harm.length; h++) v += harm[h] * Math.sin(2 * Math.PI * hz * (h + 1) * i / sr); out[i] = 0.2 * v; }
  return out;
};
window.__notes = (notes, o = {}, k) => splitNotes(__frames(__hum(notes, o), o.sr || 48000, o.slip), k || state.knobs).map(n => Math.round(n.midi * 100) / 100);
true;`;

/* ---- boot ---- */
const html0 = fs.readFileSync(FILE, "utf8");
let g = await boot(FILE);
const quiet = errs => errs.filter(e => !/getContext|Not implemented: HTMLCanvasElement/i.test(e));
ok(quiet(g.errors).length === 0, "boots without error: " + quiet(g.errors).join(" | "));
eq(await g.ev(`["#micBtn","#freeBtn","#playBtn","#againBtn","#trace","#diag","#copyBtn"].every(s => !!document.querySelector(s))`), true, "mic, listen, play, trace, diagnostics and copy are on the page");
eq(await g.ev(`document.querySelectorAll("#tunes .chip").length`), 5, "five tunes to try");
eq(await g.ev(`document.querySelectorAll("#knobList input[type=range]").length`), 6, "six tuning knobs");
eq(await g.ev(`[mic.on, mode, mic.turnOns]`), [false, "idle", 0], "the mic is not asked for until a tap");
eq(await g.ev(`document.querySelector("#tunes [aria-pressed=true]").dataset.tune`), "rain", "Rain, rain is picked to start");
ok(/Home-screen app/.test(await g.ev(`document.querySelector("#diag").textContent`)), "diagnostics rendered");
await g.ev(SYNTH);

/* ---- tunes ---- */
eq(await g.ev(`TUNES.every(t => t.notes.length >= 4 && t.notes.every(([m, b]) => m >= 55 && m <= 79 && b > 0))`), true, "every tune is a short phrase in a child's range");
eq(await g.ev(`TUNES.find(t => t.id === "rain").notes.map(n => n[0])`), [67, 67, 64, 69, 67, 64], "Rain, rain is sol sol mi la sol mi");
eq(await g.ev(`new Set(TUNES.map(t => t.id)).size`), 5, "tune ids are unique");

/* ---- pitch per frame ---- */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
let r = await g.ev(`detect(__tone(220, 0.0427), 48000)`);
ok(cents(r.hz, 220) < 5 && r.c > 0.95, `a 220 Hz tone reads 220 Hz, clearly (got ${r.hz.toFixed(1)}, ${r.c.toFixed(2)})`);
r = await g.ev(`detect(__tone(110, 0.0427, 48000, [0.6, 1, 0.5, 0.3]), 48000)`);
ok(cents(r.hz, 110) < 10, `a hum whose second harmonic is louder than its fundamental still reads 110 Hz, not 220 (got ${r.hz.toFixed(1)})`);
r = await g.ev(`detect(__tone(82, 0.0427, 48000, [0.5, 1, 0.6]), 48000)`);
ok(cents(r.hz, 82) < 10, `a low adult hum at 82 Hz (got ${r.hz.toFixed(1)})`);
r = await g.ev(`detect(__tone(1760, 0.0427), 48000)`);
ok(cents(r.hz, 1760) < 10, `a whistle at 1760 Hz (got ${r.hz.toFixed(1)})`);
r = await g.ev(`detect(__tone(330, 0.0465, 44100).subarray(0, 2048), 44100)`);
ok(cents(r.hz, 330) < 5, `the same at 44.1 kHz (got ${r.hz.toFixed(1)})`);
r = await g.ev(`(() => { const a = new Float32Array(2048); for(let i = 0; i < a.length; i++) a[i] = 0.2 * (__rng() * 2 - 1); return detect(a, 48000); })()`);
ok(r.c < 0.6, `breath noise is not clear (clarity ${r.c.toFixed(2)})`);
eq(await g.ev(`detect(new Float32Array(2048), 48000).hz`), 0, "silence has no pitch");
ok(await g.ev(`Math.abs(midiOf(440) - 69) < 1e-9 && Math.abs(hzOf(60) - 261.6256) < 1e-3`), "A4 is 69, middle C is 261.6 Hz");
eq(await g.ev(`[nameOf(60), nameOf(69), nameOf(70), nameOf(66.4), nameOf(48)]`), ["C4", "A4", "B♭4", "F♯4", "C3"], "note names");

/* ---- notes from a hum ---- */
const near = (got, want, tol = 0.3) => got.length === want.length && got.every((v, i) => Math.abs(v - want[i]) <= tol);
const RAIN = [[67,.5],[67,.5],[64,1],[69,.5],[67,.5],[64,1]];
const down = (ns, d) => ns.map(([m, s]) => [m + d, s]);
let got = await g.ev(`__notes(${JSON.stringify(down(RAIN, -7))})`);
ok(near(got, [60, 60, 57, 62, 60, 57]), `Rain, rain hummed low, with vibrato and slides: six notes, the repeated ones apart (got ${got})`);
got = await g.ev(`__notes(${JSON.stringify(down(RAIN, 12))}, {harm:[1, 0.05], vib:0.1})`);
ok(near(got, [79, 79, 76, 81, 79, 76]), `the same whistled an octave up (got ${got})`);
got = await g.ev(`__notes(${JSON.stringify(RAIN)}, {sr:44100})`);
ok(near(got, [67, 67, 64, 69, 67, 64]), `the same at 44.1 kHz (got ${got})`);
got = await g.ev(`__notes([[62,.6],[64,.6],[62,.6]], {glide:0.15})`);
ok(near(got, [62, 64, 62]), `slow 150 ms slides between notes don't become notes (got ${got})`);
got = await g.ev(`__notes([[60,1.2]], {drift:0.6})`);
ok(near(got, [60.3], 0.35), `a long note that drifts 60 cents flat-to-sharp is still one note (got ${got})`);
got = await g.ev(`__notes([[64,.5],[62,.5],[60,1]], {slip:[20, 21, 45]})`);
ok(near(got, [64, 62, 60]), `octave slips in the detector don't add notes (got ${got})`);
got = await g.ev(`__notes([[60,.5],[60,.5]], {dips:false})`);
eq(got.length, 1, "two same notes sung with no break between them are one note (a known limit: hum a new 'mm')");
got = await g.ev(`__notes([[60,.5],[61,.5],[60,.5]])`);
ok(near(got, [60, 61, 60]), `a semitone step is two notes (got ${got})`);
got = await g.ev(`__notes([[64,.5],[62,.5],[60,1]], {noise:0.05})`);
ok(near(got, [64, 62, 60]), `a noisy room (got ${got})`);
got = await g.ev(`__notes([[60, .06], [64, .5]])`);
ok(near(got, [64]), `a 60 ms blip is too short to be a note (got ${got})`);
eq(await g.ev(`splitNotes([], state.knobs).length`), 0, "no frames, no notes");

/* ---- matching ---- */
let m = await g.ev(`match([67,67,64,69,67,64], [60,60,57,62,60,57], 60)`);
eq([m.right, m.extras, Math.round(m.offset), m.intervalsRight], [6, 0, -7, 5], "the right tune, seven semitones down: all right, in any key");
m = await g.ev(`match([67,67,64,69,67,64], [60,60,57,64,60,57], 60)`);
eq(m.notes.map(x => x.status), ["ok","ok","ok","off","ok","ok"], "one note too high is that note, not the whole tune");
ok(m.notes[3].err > 1.5, "and it is marked high");
eq(m.intervalsRight, 3, "the two steps around it are wrong, the other three right");
m = await g.ev(`match([67,67,64,69,67,64], [60,60,57,60,57], 60)`);
eq([m.notes.filter(x => x.status === "missed").length, m.right, m.extras], [1, 5, 0], "a missed note is one missed, five right");
m = await g.ev(`match([64,62,60], [64,63,62,60], 60)`);
eq([m.right, m.extras], [3, 1], "an extra note in a slide is an extra, the tune still right");
m = await g.ev(`match([60,60,67,67,69,69,67], [72.2,72.1,79.3,79,81.4,80.9,79.2], 60)`);
eq([m.right, Math.round(m.offset)], [7, 12], "Twinkle whistled an octave up, a little sharp, is all right");
m = await g.ev(`match([64,62,60], [], 60)`);
eq(m.notes.map(x => x.status), ["missed","missed","missed"], "nothing heard: all missed");
m = await g.ev(`match([64,62,60], [60,62,64], 60)`);
ok(m.right < 3, "the tune upside down is not the tune");
m = await g.ev(`match([64,62,60], [64.9,63,61], 60)`);
eq(m.notes.map(x => x.status), ["ok","ok","ok"], "a hum that is 0.9 off in key throughout is right: only the shape counts");
m = await g.ev(`match([64,62,60], [64,62.9,60], 60)`);
eq(m.notes[1].status, "close", "a note 90 cents out is close at a 60-cent tolerance");

/* ---- the whole ear, end to end ---- */
const TWINKLE = [[60,.45],[60,.45],[67,.45],[67,.45],[69,.45],[69,.45],[67,.9]];
m = await g.ev(`(() => { const s = __notes(${JSON.stringify(down(TWINKLE, 5).map(([a, b], i) => [i === 4 ? a - 0.3 : a, b]))}); return match(TUNES.find(t => t.id === "twinkle").notes.map(n => n[0]), s, state.knobs.tolCents); })()`);
eq([m.right, m.extras, m.notes.filter(x => x.status === "missed").length], [7, 0, 0], "Twinkle hummed five semitones up, one note 30 cents flat: seven of seven");
const MARY = [[64,.6],[62,.2],[60,.4],[62,.4],[64,.4],[64,.4],[64,.8]];
m = await g.ev(`(() => { const s = __notes(${JSON.stringify(down(MARY, -12))}); return match([64,62,60,62,64,64,64], s, state.knobs.tolCents); })()`);
eq([m.right, m.extras], [7, 0], "Mary hummed an octave down, with its short second note and three repeats");

/* ---- a take, as the screen shows it ---- */
await g.ev(`(() => {
  const sig = __hum(${JSON.stringify(down(RAIN, -3))});
  lastTake = {kind:"tune", tune:"rain", frames:__frames(sig), t0:0};
  analyseTake(lastTake); renderTakeOut(lastTake); return true; })()`);
let txt = await g.ev(`document.querySelector("#tuneOut").textContent`);
ok(/6 of 6/.test(txt) && /3 semitones lower/.test(txt) && /any key counts/.test(txt), "the verdict says 6 of 6 and that a lower key is fine: " + txt.slice(0, 160));
eq(await g.ev(`document.querySelectorAll("#tuneOut svg circle").length`), 12, "rings for the tune, dots for the hum");
let js = JSON.parse(await g.ev(`takeJson(lastTake)`));
ok(js.app === "lark-mic-check" && js.frames.length > 100 && js.frames[0].length === 4 && js.notes.length === 6 && js.result.right === 6,
   "Copy the last take gives frames, notes and the score, as numbers");
ok(!/data:audio|base64/.test(JSON.stringify(js)), "the copied take holds no sound");
await g.ev(`(() => { lastTake = {kind:"free", frames:__frames(__hum([[60,.5],[64,.5],[67,.8]])), t0:0}; analyseTake(lastTake); renderTakeOut(lastTake); return true; })()`);
eq(await g.ev(`[...document.querySelectorAll("#freeOut .note")].map(n => n.firstChild.textContent)`), ["C4", "E4", "G4"], "Hum anything lists the notes by name");
await g.ev(`(() => { lastTake = {kind:"tune", tune:"buns", frames:__frames(__hum([[76,.5],[74,.5],[72,1]], {harm:[1,.05]})), t0:0}; analyseTake(lastTake); renderTakeOut(lastTake); return true; })()`);
ok(/1 octave higher/.test(await g.ev(`document.querySelector("#tuneOut").textContent`)), "an octave up is called an octave");

/* ---- knobs re-score the last take ---- */
await g.ev(`(() => { lastTake = {kind:"free", frames:__frames(__hum([[64,.6],[62,.2],[60,.6]])), t0:0}; analyseTake(lastTake); renderTakeOut(lastTake); return true; })()`);
eq(await g.ev(`lastTake.notes.length`), 3, "a take with a 0.2 s note in it: three notes");
await g.ev(`(() => { const el = document.querySelector("#k_minNoteMs"); el.value = 300; el.dispatchEvent(new Event("input", {bubbles:true})); el.dispatchEvent(new Event("change", {bubbles:true})); return true; })()`);
eq(await g.ev(`state.knobs.minNoteMs`), 300, "a knob changes its setting");
eq(await g.ev(`lastTake.notes.length`), 2, "and the last take is split again with it: the 0.2 s note is now too short");
eq(JSON.parse(await g.ev(`localStorage.getItem("${KEY}")`)).knobs.minNoteMs, 300, "knobs are saved");
await g.click("#resetKnobs");
eq(await g.ev(`state.knobs.minNoteMs`), 110, "Put them back restores the defaults");
await g.ev(`(() => { document.querySelector('[data-tune="mary"]').dispatchEvent(new MouseEvent("click", {bubbles:true})); return true; })()`);
eq(await g.ev(`[state.tune, document.querySelector("#tunes [aria-pressed=true]").dataset.tune]`), ["mary", "mary"], "picking a tune");
g.close();


/* ====================================================================== Studio
   Pure-logic checks run anywhere; the ones that need real Web Audio
   (OfflineAudioContext, AudioContext) or IndexedDB run only where they exist,
   which is the browser-backed rig, not jsdom. */
const SKEY = "lark:studio:v1";
const LANE_STR = "60,62,64,67,69,72,74,76,79,81";
g = await boot(FILE);
await g.ev(SYNTH);
const AUDIO = await g.ev(`typeof OfflineAudioContext !== "undefined" && typeof AudioContext !== "undefined" && typeof indexedDB !== "undefined"`);
eq(await g.ev(`[document.querySelector("#viewStudio").hidden, document.querySelector("#viewMic").hidden, studio.tab]`), [false, true, "studio"], "Lark opens on the Studio; the mic check is a tab away");
eq(await g.ev(`[beat().name, beat().tempo, part().drums.kick.join("")]`), ["My first beat", 90, "1000001000100000"], "the first beat is a starter (boom bap), never an empty grid");
eq(await g.ev(`[document.querySelectorAll("#drumGrid .cell").length, document.querySelectorAll("#laneGrid .cell").length]`), [96, 160], "six drum rows and ten melody rows, sixteen steps each");
eq(await g.ev(`[document.querySelectorAll("#kbd .key.w").length, document.querySelectorAll("#kbd .key.b").length, document.querySelectorAll("#kbd .key .dot").length]`), [14, 10, 10], "a two-octave keyboard, its lane notes marked");
eq(await g.ev(`LANE.map(m => NAMES[m % 12]).join(" ")`), "C D E G A C D E G A", "the melody lane is a pentatonic scale over two octaves");
eq(await g.ev(`STARTERS.flatMap(s => s.parts || [s]).every(s => Object.keys(s.drums).every(k => DRUMS.some(d => d.id === k) && s.drums[k].length === 16) && s.melody.length === 16 && s.melody.every(c => c.every(r => r >= 0 && r < LANE.length)))`), true, "every starter (and every part of the starter song) is 16 steps with real drums and lane notes");

/* editing, muting, undo, saving */
await g.click('#drumGrid .cell[data-drum="clap"][data-s="4"]');
eq(await g.ev(`part().drums.clap[4]`), 1, "tapping a cell turns it on");
eq(await g.ev(`document.querySelector('#drumGrid .cell[data-drum="clap"][data-s="4"]').classList.contains("on")`), true, "and shows it");
await g.ev(`sSave(true), true`);
eq(JSON.parse(await g.ev(`localStorage.getItem("${SKEY}")`)).beats[0].parts[0].drums.clap[4], 1, "the beat is kept on the iPad");
await g.click('#laneGrid .cell[data-row="81"][data-s="15"]');
eq(await g.ev(`part().melody[15]`), [81], "tapping a melody cell adds that note");
await g.click('#drumGrid [data-mute="hat"]');
eq(await g.ev(`[beat().mutes.hat, document.querySelector('#drumGrid [data-mute="hat"]').classList.contains("muted")]`), [true, true], "tapping a row's name mutes it");
await g.click("#stUndo"); await g.click("#stUndo");
eq(await g.ev(`[!!beat().mutes.hat, part().melody[15].length, part().drums.clap[4]]`), [false, 0, 1], "Undo takes changes back one at a time");
await g.click("#stClearMel");
eq(await g.ev(`part().melody.every(c => !c.length)`), true, "Clear empties the melody");
await g.click("#stUndo");
eq(await g.ev(`part().melody.some(c => c.length)`), true, "and Undo brings it back");

/* the clock */
let plan = await g.ev(`planSteps({tempo:120, swing:0}, 10, 0, 10.5)`);
eq(plan.events.map(e => e.t), [10, 10.125, 10.25, 10.375], "at 120 bpm a step is a sixteenth note, 0.125 s");
plan = await g.ev(`planSteps({tempo:120, swing:0.5}, 10, 0, 10.5)`);
eq(plan.events.map(e => +(e.t - 10).toFixed(4)), [0, 0.1875, 0.25, 0.4375], "swing delays every second step");
eq([plan.k, plan.gridT], [4, 10.5], "and the grid itself keeps time, so tempo changes stay smooth");

/* hum to melody */
const laneOf = cells => cells.map((c, s) => c.length ? [s, c[0]] : null).filter(Boolean);
let cells = await g.ev(`humToLane([[63,0],[63,.3],[60,.6],[65,.9],[63,1.2],[60,1.5]].map(([m,t]) => ({midi:m, t0:t, t1:t+.2})), 0.15, null)`);
let got2 = laneOf(cells);
eq(got2.map(x => x[0]), [0, 2, 4, 6, 8, 10], "a hummed tune lands on steps by its timing");
const vals = got2.map(x => x[1]);
eq(vals.map(v => v - vals[0]), [0, 0, -3, 2, 0, -3], "and keeps its shape: sol sol mi la sol mi, whatever key it was hummed in");
cells = await g.ev(`humToLane(Array.from({length:10}, (_, i) => ({midi:60 + (i % 3) * 2, t0:i * 0.6, t1:i * 0.6 + .3})), 0.15, null)`);
got2 = laneOf(cells);
ok(got2.length === 10 && got2[got2.length - 1][0] <= 15, "a long hum is squeezed into one bar, every note kept: " + JSON.stringify(got2.map(x => x[0])));
cells = await g.ev(`humToLane([{midi:62, t0:0.05, t1:.3}, {midi:64, t0:0.35, t1:.6}], 0.15, 2.4 - 0.05)`);
eq(laneOf(cells).map(x => x[0]), [0, 2], "hummed along with the beat, notes land on the beat's own steps (here bar 2)");
eq(await g.ev(`[snapRow(61), snapRow(66), snapRow(40), snapRow(99)]`), [0, 3, 0, 9], "notes off the lane go to the nearest lane note, edges included");

/* pads */
let r2 = await g.ev(`(() => { const sr = 48000, a = new Float32Array(sr * 1.5); for(let i = sr * .5; i < sr; i++) a[i] = 0.2 * Math.sin(2 * Math.PI * 220 * i / sr); const t = trimSample(a, sr); let pk = 0; for(const x of t) pk = Math.max(pk, Math.abs(x)); return [t.length / sr, pk, sampleRoot(t, sr)]; })()`);
ok(r2[0] > 0.5 && r2[0] < 0.62 && Math.abs(r2[1] - 0.9) < 0.01, `a pad recording is trimmed to its sound and made loud (${r2[0].toFixed(2)} s, peak ${r2[1].toFixed(2)})`);
eq(r2[2], 57, "a hummed pad knows its note (A3), so the keyboard plays it in tune");
eq(await g.ev(`(() => { const a = new Float32Array(48000); for(let i = 0; i < 20000; i++) a[i] = (__rng() * 2 - 1) * 0.5; return sampleRoot(trimSample(a, 48000), 48000); })()`), null, "a noise (a clap) has no note");
eq(await g.ev(`trimSample(new Float32Array(48000), 48000)`), null, "silence makes no pad");

/* cleaning what comes back from storage */
eq(await g.ev(`(() => { const b = cleanBeat({tempo:999, swing:-1, name:"x".repeat(50), parts:[{id:"p", drums:{kick:[1,"a",0], fake:[1]}, melody:[[60, 61, 1.5, 999, 60]]}], synth:{shape:"weird", vol:7}, mutes:{hat:true, x:"yes"}}); const p = b.parts[0]; return [b.tempo, b.swing, b.name.length, p.drums.kick.slice(0, 3), "fake" in p.drums, p.melody[0], b.synth.shape, b.synth.vol, b.mutes, b.order, b.edit]; })()`),
   [180, 0, 28, [1, 1, 0], false, [60], "soft", 1, {hat:true}, ["p"], "p"], "a broken saved beat is clamped into a playable one");

/* My beats */
await g.click("#stBeatsBtn");
eq(await g.ev(`[document.querySelector("#sheet").hidden, document.querySelectorAll("#starterChips .chip").length, document.querySelectorAll("#beatList .beatrow").length]`), [false, 6, 1], "My beats lists the starters and the kept beats");
await g.click('[data-starter="dembow"]');
eq(await g.ev(`[beat().name, beat().tempo, part().drums.snare.join(""), studio.beats.length]`), ["Dembow", 96, "0001001000010010", 2], "a starter opens as a new beat of its own");
await g.click("#stBeatsBtn"); await g.click('[data-starter="dembow"]');
eq(await g.ev(`beat().name`), "Dembow 2", "a second copy gets its own name");
await g.click("#stBeatsBtn"); await g.click("#stNew");
eq(await g.ev(`[beat().name, isEmpty(beat()), studio.beats.length]`), ["My beat", true, 4], "New beat starts empty");
const firstId = await g.ev(`studio.beats.find(b => b.name === "My first beat").id`);
await g.click("#stBeatsBtn"); await g.click(`[data-open="${firstId}"]`);
eq(await g.ev(`[beat().name, studio.beats.length, studio.beats.some(b => b.name === "My beat")]`), ["My first beat", 3, false], "leaving an untouched new beat doesn't keep it");
const d2 = await g.ev(`studio.beats.find(b => b.name === "Dembow 2").id`);
await g.click("#stBeatsBtn"); await g.click(`[data-del="${d2}"]`);
eq(await g.ev(`[studio.beats.length, document.querySelector('[data-del="${d2}"]').textContent]`), [3, "Sure?"], "Delete asks once more");
await g.click(`[data-del="${d2}"]`);
eq(await g.ev(`studio.beats.map(b => b.name).sort()`), ["Dembow", "My first beat"], "and then deletes");
await g.click("#sheetClose");
await g.ev(`(() => { const el = document.querySelector("#stName"); el.value = "Rainy Tuesday"; el.dispatchEvent(new Event("input", {bubbles:true})); sSave(true); return true; })()`);
await checkFieldSizes(g, "lark: the beat's name", {eq});
eq(JSON.parse(await g.ev(`localStorage.getItem("${SKEY}")`)).beats.find(b => b.id === firstId).name, "Rainy Tuesday", "renaming a beat keeps the new name");

/* tabs */
await g.click('.tabs [data-tab="mic"]');
eq(await g.ev(`[document.querySelector("#viewStudio").hidden, document.querySelector("#viewMic").hidden, studio.tab]`), [true, false, "mic"], "the Mic check tab shows the mic check");
await g.click('.tabs [data-tab="studio"]');

if(AUDIO){
  /* a sound file: rendered with the same code that plays live */
  const wav = await g.ev(`(async () => {
    const b = newBeat(); b.tempo = 120; b.parts[0].drums.kick = [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0];
    const buf = await renderBeat(b, 4, 22050);
    const d = buf.getChannelData(0), sr = buf.sampleRate, win = t => { let e = 0; for(let i = Math.round(t * sr); i < Math.round((t + 0.05) * sr); i++) e += d[i] * d[i]; return Math.sqrt(e / (0.05 * sr)); };
    let pk = 0; for(const x of d) pk = Math.max(pk, Math.abs(x));
    const blob = wavOf(buf), head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    return {dur:buf.duration, pk, loops:[0, 2, 4, 6].map(t => win(t + 0.02)), gaps:[1, 3, 5].map(t => win(t + 0.1)),
            head:String.fromCharCode(...head.slice(0, 4)) + String.fromCharCode(...head.slice(8, 12)), size:blob.size, n:d.length};
  })()`);
  ok(Math.abs(wav.dur - (0.02 + 8 + 1.2)) < 0.01, `four bars at 120 bpm make an 8 s file plus a tail (${wav.dur.toFixed(2)} s)`);
  ok(wav.loops.every(v => v > 0.05) && wav.gaps.every(v => v < 0.01), "a kick on step 1 sounds at the start of every bar and nowhere between");
  ok(wav.pk <= 1 && wav.pk > 0.2, `loud but not clipped (peak ${wav.pk.toFixed(2)})`);
  eq([wav.head, wav.size], ["RIFFWAVE", 44 + wav.n * 2], "the file is a 16-bit WAV");
  const full = await g.ev(`(async () => { const buf = await renderBeat(starterBeat(STARTERS[1]), 1, 22050); let pk = 0; for(const x of buf.getChannelData(0)) pk = Math.max(pk, Math.abs(x)); return pk; })()`);
  ok(full > 0.2 && full <= 1, `a busy starter with melody renders without clipping (peak ${full.toFixed(2)})`);

  /* a recorded pad, as if the mic had heard a hum: kept in IndexedDB, a new
     drum row, a keyboard instrument */
  await g.ev(`(async () => {
    ensureCtx();
    const sr = ctx.sampleRate, a = new Float32Array(Math.round(sr * 1.2));
    for(let i = Math.round(sr * .2); i < Math.round(sr * .9); i++) a[i] = 0.25 * Math.sin(2 * Math.PI * 220 * i / sr);
    srec = {kind:"pad", pad:1, heard:5, firstLoud:0, lastLoud:0, t0:1, offset:null};
    cap.chunks = [a];
    await finishStudioRec();
    return true; })()`);
  eq(await g.ev(`[studio.pads[1] && studio.pads[1].name, !!padBufs[1], document.querySelectorAll("#drumGrid .lab").length, document.querySelectorAll("#kbdChips .chip").length]`),
     ["Hum A3", true, 7, 2], "a hummed pad is named for its note, gets a drum row, and becomes a keyboard instrument");
  eq(await g.ev(`[document.querySelector("#stHum").disabled, [...document.querySelectorAll("[data-padrec]")].some(b => b.disabled)]`), [false, false], "after a pad is recorded, every record button works again");
  ok(await g.ev(`(async () => { const r = await idbGet(studio.pads[1].id); return !!(r && r.data && r.data.length > 1000); })()`), "the pad's sound is kept in IndexedDB");
  eq(await g.ev(`(async () => { padBufs = Array(PADS).fill(null); await loadPads(); return !!padBufs[1]; })()`), true, "and loads back from it");
  await g.click('#drumGrid .cell[data-drum="pad1"][data-s="2"]');
  eq(await g.ev(`part().pads[1][2]`), 1, "a pad row takes steps like any drum");
  await g.ev(`(async () => { const id = studio.pads[1].id; await clearPad(1); return id; })()`);
  eq(await g.ev(`[studio.pads[1], document.querySelectorAll("#drumGrid .lab").length]`), [null, 6], "clearing a pad takes its row away");

  /* playing in: keys pressed while the beat plays land in the melody */
  await g.ev(`(() => { snapshot(); part().melody = Array.from({length:16}, () => []); tpStart(); recInto = true; return true; })()`);
  await new Promise(r => setTimeout(r, 400));
  await g.ev(`(noteOn(7, 64), noteOff(7), noteOn(8, 66), noteOff(8), true)`);
  const played = await g.ev(`part().melody.flat()`);
  ok(played.includes(64) && played.every(m => [64, 67].includes(m)), "notes played on the keyboard while the beat plays land in the melody (E, and F♯ snapped to a lane note): " + JSON.stringify(played));
  eq(await g.ev(`(tpStop(), [tp.playing, recInto])`), [false, false], "Stop stops, and playing-in with it");

  /* hummed melody from a real (synthetic) hum, through the recorder path */
  await g.ev(`(async () => {
    ensureCtx();
    const sig = __hum([[64,.3],[64,.3],[61,.3],[66,.3],[64,.3],[61,.6]], {sr:ctx.sampleRate});
    srec = {kind:"hum", pad:null, heard:20, firstLoud:0, lastLoud:0, t0:1, offset:null};
    cap.chunks = [sig];
    await finishStudioRec();
    return true; })()`);
  const lane2 = laneOf(await g.ev(`part().melody`));
  const v2 = lane2.map(x => x[1]);
  eq(v2.map(v => v - v2[0]), [0, 0, -3, 2, 0, -3], "Hum a melody: Rain, rain hummed in C♯ minor-ish lands in the lane with its shape");
} else console.log("  (Studio audio checks skipped: no Web Audio or IndexedDB in this rig)");
g.close();


/* ====================================================================== scale switch */
g = await boot(FILE);
await g.ev(SYNTH);
eq(await g.ev(`[laneNotes(5).join(), laneNotes(7).map(m => NAMES[m % 12]).join(" "), laneNotes(12).length]`),
   [LANE_STR, "C D E F G A B C D E F G A B", 24], "the lane holds 5, 7 or 12 notes over two octaves");
eq(await g.ev(`document.querySelectorAll("#scaleChips .chip").length`), 3, "three lane sizes to pick from");
const before = await g.ev(`JSON.stringify(part().melody)`);
await g.click('#scaleChips [data-scale="7"]');
eq(await g.ev(`[beat().scale, document.querySelectorAll("#laneGrid .cell").length, JSON.stringify(part().melody) === ${JSON.stringify(before)}]`), [7, 224, true], "7 notes: a taller lane, and every pentatonic note stays where it was");
await g.click('#scaleChips [data-scale="12"]');
eq(await g.ev(`[beat().scale, document.querySelectorAll("#laneGrid .cell").length, document.querySelectorAll("#laneGrid .cell.blk").length, document.querySelectorAll("#kbd .key .dot").length]`), [12, 384, 160, 24], "12 notes: the black-key rows are shaded, and every key is marked");
await g.ev(`(part().melody[1] = [61], true)`);
await g.click('#scaleChips [data-scale="5"]');
eq(await g.ev(`[beat().scale, part().melody[1]]`), [5, [60]], "back to 5 notes, a note not in the lane moves to its nearest neighbour");
ok(/moved/.test(await g.ev(`document.querySelector("#stToast").textContent`)), "and says so");
await g.click("#stUndo");
eq(await g.ev(`[beat().scale, part().melody[1]]`), [12, [61]], "Undo brings back the lane and the note");
cells = await g.ev(`humToLane([[60,0],[61,.3],[63,.6],[66,.9]].map(([m,t]) => ({midi:m + 5, t0:t, t1:t+.2})), 0.15, null, 12)`);
let v12 = laneOf(cells).map(x => x[1]);
eq(v12.map(v => v - v12[0]), [0, 1, 3, 6], "with 12 notes, a hummed melody keeps every note exactly");
cells = await g.ev(`humToLane([[62,0],[64,.3],[66,.6],[62,.9],[66,1.2],[67,1.5],[69,1.8]].map(([m,t]) => ({midi:m, t0:t, t1:t+.2})), 0.15, null, 7)`);
v12 = laneOf(cells).map(x => x[1]);
eq(v12.map(v => v - v12[0]), [0, 2, 4, 0, 4, 5, 7], "with 7 notes, Frère Jacques hummed in D keeps its fa");
g.close();
/* ====================================================================== Studio: songs
   A beat is a song of parts, one bar each, played in an order with repeats
   (Mario, 9 Dec 2026). */
g = await boot(FILE);
const songs = [];
eq(await g.ev(`[document.querySelectorAll("#partStrip .pchip[data-slot]").length, !!document.querySelector("#partStrip [data-add]"), document.querySelector("#stSong").hidden, document.querySelector("#ptRemove").disabled, document.querySelector("#ptLetter").textContent]`),
   [1, true, true, true, "A"], "a one-part beat: one chip and a +, no Play song, nothing to remove");
eq(await g.ev(`(() => { const b = newBeat(); const A = b.parts[0], B = newPart(); b.parts.push(B); b.order = [A.id, A.id, B.id];
  const at = (f, k) => { const r = songAt(b, f, k); return r && [r.slot, r.part.id === A.id ? "A" : "B", r.s]; };
  return [at(0, 0), at(0, 15), at(0, 16), at(0, 33), at(0, 48), at(1, 16), at(2, 16), at(0, -1)]; })()`),
   [[0, "A", 0], [0, "A", 15], [1, "A", 0], [2, "B", 1], null, [2, "B", 0], null, null], "songAt: step k of the song names the place in the order, the part and its step; null after the end");
/* + : a new part, a copy of this one */
await g.click('#partStrip [data-add]');
eq(await g.ev(`(() => { const b = beat(); return [b.parts.length, b.order.length, selSlot, b.edit === b.order[1], b.order[0] !== b.order[1], JSON.stringify(b.parts[1].drums) === JSON.stringify(b.parts[0].drums), document.querySelector("#ptLetter").textContent, document.querySelector("#stToast").textContent]; })()`),
   [2, 2, 1, true, true, true, "B", "Part B starts as a copy of A. Change it however you like."], "+ adds part B as a copy of A, right after it, and opens it");
eq(await g.ev(`[document.querySelector("#stSong").hidden, document.querySelector("#stSong").textContent]`), [false, "▶ Song from here"], "with two bars there's a Play song, from the bar picked");
await g.click('#drumGrid .cell[data-drum="tom"][data-s="3"]');
eq(await g.ev(`[beat().parts[1].drums.tom[3], beat().parts[0].drums.tom[3]]`), [1, 0], "changing B leaves A alone");
await g.click("#ptAgain");
eq(await g.ev(`[beat().order.map(id => letterOf(beat(), id)).join(""), selSlot, document.querySelector("#ptNote").textContent]`),
   ["ABB", 2, "B plays 2 times: a change here changes every B."], "Same again plays this part once more, and says a change changes both");
await g.click("#ptEmpty");
eq(await g.ev(`[beat().order.map(id => letterOf(beat(), id)).join(""), isEmpty({parts:[part()]}), selSlot]`), ["ABBC", true, 3], "+ Empty part adds an empty one");
eq(await g.ev(`(moveSlot(3, 2), [beat().order.map(id => letterOf(beat(), id)).join(""), selSlot, letterOf(beat(), beat().edit)])`), ["ABCB", 2, "C"], "moving a bar puts it where it was dropped, and picks it");
await g.click("#ptRemove");
eq(await g.ev(`[beat().order.map(id => letterOf(beat(), id)).join(""), beat().parts.length, selSlot]`), ["ABB", 2, 2], "Remove takes the bar out, and a part no bar plays any more goes too");
await g.click("#stUndo");
eq(await g.ev(`[beat().order.map(id => letterOf(beat(), id)).join(""), beat().parts.length, letterOf(beat(), beat().edit)]`), ["ABCB", 3, "C"], "Undo brings the bar and its part back");
await g.click("#stUndo"); await g.click("#stUndo"); await g.click("#stUndo");
eq(await g.ev(`[beat().order.length, beat().parts[1] && beat().parts[1].drums.tom[3]]`), [2, 1], "Undo steps back through every change to the song");
await g.click('#partStrip [data-slot="0"]');
eq(await g.ev(`[selSlot, letterOf(beat(), beat().edit), document.querySelector('#partStrip [data-slot="0"]').getAttribute("aria-pressed"), document.querySelector("#stSong").textContent]`),
   [0, "A", "true", "▶ Play song"], "tapping a chip opens that part");
await g.ev(`(() => { const i = document.querySelector("#ptName"); i.value = "Verse"; i.dispatchEvent(new Event("input", {bubbles:true})); return true; })()`);
eq(await g.ev(`[part().name, document.querySelector('#partStrip [data-slot="0"] span').textContent]`), ["Verse", "Verse"], "a part can be named, and the strip shows it");
await g.ev(`(sSave(true), true)`);
const saved = await g.ev(`localStorage.getItem("${SKEY}")`);
const sb = JSON.parse(saved).beats.find(b => b.id === JSON.parse(saved).cur);
eq([JSON.parse(saved).v, sb.parts.length, sb.order.length, sb.parts[0].name], [3, 2, 2, "Verse"], "the song is kept: v3, its parts and its order");
/* where a played note lands, at the end of a bar of the song */
eq(await g.ev(`(() => { ensureCtx(); const b = beat(); b.tempo = 120;
  Object.assign(tp, {playing:true, mode:"song", slot:0, now:15, nowT:ctx.currentTime - 0.1, nowPid:b.order[0]});
  const r = nearestSpot(); const late = [r.pt.id === b.order[1], r.s];
  tp.nowT = ctx.currentTime - 0.02; const r2 = nearestSpot(); const early = [r2.pt.id === b.order[0], r2.s];
  Object.assign(tp, {playing:false, slot:-1, now:-1, nowPid:null, mode:"part"});
  return [late, early]; })()`),
   [[true, 0], [true, 15]], "playing in at the end of a bar: late lands on the next part's first step, on time stays put");
/* limits */
eq(await g.ev(`(() => { const b = beat(); while(b.order.length < MAX_SLOTS) b.order.push(b.order[0]); selSlot = 0; addPart("again"); return [b.order.length, document.querySelector("#stToast").textContent]; })()`),
   [80, "A song can be 80 bars long. Remove one to add another."], "a song stops at 80 bars (about 2.7 minutes at 120 bpm)");
eq(await g.ev(`(() => { const b = beat(); b.order = b.order.slice(0, 2); while(b.parts.length < MAX_PARTS){ const p = newPart(); b.parts.push(p); b.order.push(p.id); } addPart("copy"); return [b.parts.length, document.querySelector("#stToast").textContent.startsWith("A song can have 24 different parts")]; })()`),
   [24, true], "and at 24 different parts");
g.close();
/* the saved song comes back as it was, the part being edited included */
g = await boot(FILE, {storage: {[SKEY]: saved}});
eq(await g.ev(`[beat().order.length, part().name, selSlot, document.querySelectorAll("#partStrip .pchip[data-slot]").length]`), [2, "Verse", 0, 2], "reopened, the song and its strip are back");
eq(await g.ev(`(() => { const b = starterBeat(STARTERS.find(s => s.id === "song")); return [b.order.map(id => letterOf(b, id)).join(""), b.parts.map(p => p.name).join(" ")]; })()`),
   ["ABBCBCA", "Intro Verse Chorus"], "the starter song has an intro, a verse and a chorus");
await g.click("#stBeatsBtn");
eq(await g.ev(`document.querySelectorAll("#starterChips .chip").length`), 6, "and is one of the starters");
await g.click('[data-starter="song"]');
eq(await g.ev(`[beat().name, beat().order.length, document.querySelector("#beatList") && true]`), ["A little song", 7, true], "opening it makes a seven-bar song");
if(AUDIO){
  /* a sound file of the whole song, once through */
  const r = await g.ev(`(async () => {
    const b = newBeat(); b.tempo = 120; const A = b.parts[0], B = newPart(); b.parts.push(B); b.order = [A.id, B.id, A.id];
    B.drums.kick[0] = 1;
    const buf = await renderBeat(b, "song", 22050);
    const d = buf.getChannelData(0), sr = buf.sampleRate, win = t => { let e = 0; for(let i = Math.round(t * sr); i < Math.round((t + 0.05) * sr); i++) e += d[i] * d[i]; return Math.sqrt(e / (0.05 * sr)); };
    return {dur:buf.duration, a:win(0.02), b:win(2.02), c:win(4.02)};
  })()`);
  ok(Math.abs(r.dur - (0.02 + 6 + 1.2)) < 0.01, `three bars at 120 bpm make a 6 s song plus a tail (${r.dur.toFixed(2)} s)`);
  ok(r.b > 0.05 && r.a < 0.01 && r.c < 0.01, "the kick in part B sounds in bar 2 only");
  /* playing the song: it runs through once, the screen following it, then stops */
  const run = await g.ev(`(async () => {
    const b = beat(); b.tempo = 180; b.order = b.order.slice(0, 3); selSlot = 0; b.edit = b.order[0]; renderStudio();
    document.querySelector("#stSong").click();
    const started = [tp.playing, tp.mode, document.querySelector("#stSong").textContent];
    const seen = new Set();
    for(let i = 0; i < 160 && tp.playing; i++){ await new Promise(r => setTimeout(r, 50)); seen.add(selSlot); }
    return {started, seen:[...seen].sort(), playing:tp.playing, at:selSlot, edit:b.edit === b.order[2]};
  })()`);
  eq(run.started, [true, "song", "■ Stop"], "Play song plays the song");
  eq([run.seen, run.playing, run.at, run.edit], [[0, 1, 2], false, 2, true], "the screen follows it bar by bar, and it stops at the end");
} else console.log("  (song audio checks skipped: no Web Audio here)");
g.close();

/* ====================================================================== Studio: dragging bars
   Hold a bar to lift it, slide it along the strip, or pull it off to remove
   it (Mario, 9 Dec 2026). Needs layout and pointer events: skipped where
   nothing is laid out. */
g = await boot(FILE);
const LAYOUT = await g.ev(`typeof PointerEvent !== "undefined" && document.querySelector("#partStrip .pchip").offsetWidth > 0`);
eq(await g.ev(`[!!document.querySelector("#ptLeft"), !!document.querySelector("#ptRight"), !!document.querySelector("#ptRemove")]`), [false, false, true], "no ◀ ▶ buttons any more; Remove stays");
if(LAYOUT){
  await g.ev(`(() => {
    window.__c = i => { const r = document.querySelector('#partStrip [data-slot="' + i + '"]').getBoundingClientRect(); return {x:r.left + r.width / 2, y:r.top + r.height / 2, l:r.left, r:r.right, t:r.top, b:r.bottom}; };
    window.__p = (type, x, y, kind) => { const el = (type === "pointerdown" && document.elementFromPoint(x, y)) || document;
      const e = new PointerEvent(type, {bubbles:true, cancelable:true, pointerId:kind === "mouse" ? 1 : 9, pointerType:kind, clientX:x, clientY:y, button:0, isPrimary:true});
      el.dispatchEvent(e); return e.defaultPrevented; };
    window.__wait = ms => new Promise(r => setTimeout(r, ms));
    window.__order = () => beat().order.map(id => letterOf(beat(), id)).join("");
    window.__abcd = () => { const b = beat(); b.parts = b.parts.slice(0, 1); while(b.parts.length < 4) b.parts.push(newPart()); b.order = b.parts.map(p => p.id);
      selSlot = 0; b.edit = b.order[0]; undoStack = []; renderStudio(); return __order(); };
    return true; })()`);
  eq(await g.ev(`__abcd()`), "ABCD", "a four-bar song to drag around");
  /* a finger: hold, then slide */
  eq(await g.ev(`(async () => { const a = __c(0), c = __c(2), d = __c(3), x = (c.r + d.l) / 2;
    __p("pointerdown", a.x, a.y, "touch"); await __wait(120);
    const early = !!document.querySelector(".pchip.ghost");
    await __wait(HOLD_MS);
    const lifted = !!document.querySelector(".pchip.ghost") && !!document.querySelector("#partStrip .pchip.hole");
    const held = __p("pointermove", a.x + 20, a.y, "touch");
    __p("pointermove", x, a.y + 4, "touch");
    const gap = [...document.querySelectorAll("#partStrip .pchip[data-slot]")].map(c => c.classList.contains("hole") ? "_" : c.querySelector("b").textContent).join("");
    __p("pointerup", x, a.y + 4, "touch");
    return [early, lifted, held, gap, __order(), selSlot, letterOf(beat(), beat().edit), !!document.querySelector(".pchip.ghost, #partStrip .hole")]; })()`),
     [false, true, true, "BC_D", "BCAD", 2, "A", false], "held for a moment a bar lifts; slid along, the others part to show the gap; let go, it lands there and is picked");
  eq(await g.ev(`(async () => { const b = __c(1); __p("pointerdown", b.x, b.y, "touch"); await __wait(100); __p("pointerup", b.x, b.y, "touch");
    await __wait(HOLD_MS); return [__order(), !!document.querySelector(".pchip.ghost")]; })()`), ["BCAD", false], "a quick tap doesn't lift anything (the click picks the bar, as before)");
  eq(await g.ev(`(async () => { const b = __c(1); __p("pointerdown", b.x, b.y, "touch"); await __wait(60); const sw = __p("pointermove", b.x - 40, b.y, "touch");
    await __wait(HOLD_MS + 60); const ghost = !!document.querySelector(".pchip.ghost"); __p("pointerup", b.x - 40, b.y, "touch");
    return [sw, ghost, __order(), drag]; })()`), [false, false, "BCAD", null], "a quick swipe is left to scroll the strip: nothing lifts");
  /* a mouse: just drag */
  eq(await g.ev(`(() => { const a = __c(0), d = __c(3);
    __p("pointerdown", d.x, d.y, "mouse"); __p("pointermove", d.x - 8, d.y, "mouse"); const lifted = !!document.querySelector(".pchip.ghost");
    __p("pointermove", a.l - 4, d.y, "mouse"); __p("pointerup", a.l - 4, d.y, "mouse");
    return [lifted, __order(), selSlot]; })()`), [true, "DBCA", 0], "a mouse lifts a bar by dragging it, no hold");
  await g.ev(`(document.querySelector('#partStrip [data-add]').click(), true)`);
  eq(await g.ev(`__order()`), "DBCA", "the click at the end of a drag doesn't count as a tap");
  await g.ev(`__wait(450)`);
  await g.click("#stUndo");
  eq(await g.ev(`__order()`), "BCAD", "Undo puts a dragged bar back");
  await g.click("#stUndo");
  eq(await g.ev(`__order()`), "ABCD", "and the one before");
  /* pulled off the strip, it goes */
  eq(await g.ev(`(async () => { const b = __c(1), st = document.querySelector("#partStrip").getBoundingClientRect(), ids = beat().order.slice();
    __p("pointerdown", b.x, b.y, "touch"); await __wait(HOLD_MS + 60);
    __p("pointermove", b.x, st.bottom + 80, "touch");
    const out = [document.querySelector(".pchip.ghost").classList.contains("out"), document.querySelector("#partStrip .hole").classList.contains("gone")];
    __p("pointermove", b.x, st.bottom + 10, "touch");
    const back = document.querySelector(".pchip.ghost").classList.contains("out");
    __p("pointermove", b.x, st.top - 80, "touch");
    __p("pointerup", b.x, st.top - 80, "touch");
    return [out, back, JSON.stringify(beat().order) === JSON.stringify([ids[0], ids[2], ids[3]]), beat().parts.length, document.querySelector("#stToast").textContent]; })()`),
     [[true, true], false, true, 3, "Bar taken out. Undo puts it back."], "pulled up or down off the strip it shows ✕, and let go there it's taken out with its part");
  await g.ev(`__wait(450)`);
  await g.click("#stUndo");
  eq(await g.ev(`[__order(), beat().parts.length]`), ["ABCD", 4], "Undo brings it back");
  /* the song redraws every bar while it plays: not the strip under a finger */
  eq(await g.ev(`(async () => { const a = __c(0), b = __c(1); __p("pointerdown", a.x, a.y, "touch"); await __wait(HOLD_MS + 60);
    __p("pointermove", b.r - 2, a.y, "touch"); renderPart();
    const kept = !!document.querySelector("#partStrip .hole") && drag && drag.stale === true;
    __p("pointercancel", b.r - 2, a.y, "touch");
    return [kept, __order(), !!document.querySelector(".pchip.ghost, #partStrip .hole"), document.querySelectorAll("#partStrip .pchip[data-slot]").length]; })()`),
     [true, "ABCD", false, 4], "a redraw mid-drag leaves the strip alone; a cancelled drag changes nothing");
  /* a long song: near the end the strip scrolls itself */
  eq(await g.ev(`(async () => { const b = beat(); while(b.order.length < 40) b.order.push(b.order[b.order.length % 4]); selSlot = 0; b.edit = b.order[0]; renderStudio();
    const strip = document.querySelector("#partStrip"); strip.scrollLeft = 0; await __wait(30);
    const first = b.order[0], st = strip.getBoundingClientRect(), a = __c(0);
    __p("pointerdown", a.x, a.y, "touch"); await __wait(HOLD_MS + 60);
    __p("pointermove", st.right - 6, a.y, "touch"); await __wait(700);
    const rolled = strip.scrollLeft;
    __p("pointerup", st.right - 6, a.y, "touch");
    return [rolled > 100, selSlot > 12, b.order[selSlot] === first, b.order.length]; })()`),
     [true, true, true, 40], "dragged to the end of the strip, it scrolls to the bars out of sight");
  /* the last bar can't be pulled off */
  eq(await g.ev(`(async () => { const b = beat(); b.order = b.order.slice(0, 1); b.parts = [partOf(b, b.order[0])]; selSlot = 0; renderStudio();
    const a = __c(0), st = document.querySelector("#partStrip").getBoundingClientRect();
    __p("pointerdown", a.x, a.y, "touch"); await __wait(HOLD_MS + 60);
    __p("pointermove", a.x, st.bottom + 80, "touch"); const out = document.querySelector(".pchip.ghost").classList.contains("out");
    __p("pointerup", a.x, st.bottom + 80, "touch");
    return [out, b.order.length]; })()`), [false, 1], "a song's only bar can't be pulled off");
  eq(g.errors, [], "no errors while dragging");
} else console.log("  (dragging checks skipped: nothing is laid out here)");
g.close();

/* Studio data from before songs (v1, v2) is not carried over (Mario, 9 Dec 2026) */
for(const v of [1, 2]){
  g = await boot(FILE, {storage: {[SKEY]: JSON.stringify({v, cur:"a", beats:[{id:"a", name:"Old one", melody:[[60], [], [81]]}]})}});
  eq(await g.ev(`[beat().name, studio.beats.length, studio.v, freshStart, sReadOnly]`), ["My first beat", 1, 3, true, false], `Studio data v${v} is set aside: a fresh start with the starter`);
  g.close();
}

/* ====================================================================== Learn: melody track */
const LKEY = "lark:learn:v1";
g = await boot(FILE);
await g.ev(SYNTH);
await g.click('.tabs [data-tab="learn"]');
eq(await g.ev(`[document.querySelector("#viewLearn").hidden, document.querySelector("#viewStudio").hidden, studio.tab]`), [false, true, "learn"], "the Learn tab opens Learn");
eq(await g.ev(`document.querySelectorAll('#learnBody [data-act="stop"]').length`), 6, "the melody track has six stops");
/* the tune bank: each stop's tunes use only the notes learned so far */
eq(await g.ev(`MTUNES.filter(t => !t.notes.every(([m]) => MSTOPS[t.stop].pcs.includes(m % 12))).map(t => t.id)`), [], "every tune uses only the notes of its stop and the stops before");
eq(await g.ev(`MSTOPS.map((_, i) => MTUNES.filter(t => t.stop === i).length).every(n => n >= 4)`), true, "every stop has at least four tunes, enough for three in a row");
eq(await g.ev(`new Set(MTUNES.map(t => t.id)).size === MTUNES.length && MTUNES.every(t => t.notes.every(([m, b]) => m >= 57 && m <= 77 && b > 0))`), true, "tune ids are unique, notes sit in a child's range");
eq(await g.ev(`MSTOPS.slice(0, 4).map((s, i) => s.adds.every(m => !MSTOPS.slice(0, i).some(p => p.adds.includes(m))))`), [true, true, true, true], "each of the first four stops adds a new note");
/* drawing */
eq(await g.ev(`[diaPos(64), diaPos(60), diaPos(77), diaPos(67)]`), [2, 0, 10, 4], "on the staff, E4 is the bottom line, C4 below it, F5 the top line");
eq(await g.ev(`[levelOf(0), levelOf(1), levelOf(2), levelOf(3), levelOf(4), levelOf(5)]`), ["dots", "dots", "lines", "lines", "names", "letters"], "tunes are drawn as dots, then on lines, then with do-re-mi, then with letters");
let svg = await g.ev(`tuneSvg([60, 64, 67], "letters")`);
ok(/𝄞/.test(svg) && />do</.test(svg) && />G</.test(svg) && (svg.match(/<line/g) || []).length >= 6, "the letters level has the clef, do-re-mi, letter names, the staff and C's ledger line");
svg = await g.ev(`tuneSvg([67, 64], "dots")`);
ok(!/<line/.test(svg) && (svg.match(/<ellipse/g) || []).length === 2, "the dots level is just dots");
/* judging */
let jd = await g.ev(`judgeTune(tuneById("rain"), [62, 62, 59, 64, 62, 59], "hum")`);
eq([jd.won, jd.gold], [true, false], "a hum five semitones low wins (any key)");
jd = await g.ev(`judgeTune(tuneById("rain"), [67, 67, 64, 69, 67, 64], "keys")`);
eq([jd.won, jd.gold], [true, true], "the exact keys win gold");
jd = await g.ev(`judgeTune(tuneById("rain"), [69, 69, 66, 71, 69, 66], "keys")`);
eq([jd.won, jd.gold], [true, false], "the right shape on other keys wins, without gold");
let vd = await g.ev(`(() => { const t = tuneById("rain"), s = [67, 67, 69, 69, 67, 64]; return tuneVerdict(t, s, judgeTune(t, s, "hum"), "hum"); })()`);
ok(/after note 2, the tune goes down/.test(vd), "a wrong turn is named: " + vd);
vd = await g.ev(`(() => { const t = tuneById("rain"), s = [67, 67, 64, 69, 67]; return tuneVerdict(t, s, judgeTune(t, s, "hum"), "hum"); })()`);
ok(/heard 5 notes; the tune has 6/.test(vd) && /new "mm"/.test(vd), "a missing note is explained: " + vd);
/* a round, start to finish, and three in a row */
await g.click('[data-act="stop"][data-i="0"]');
eq(await g.ev(`document.querySelectorAll("#learnBody .tunecard").length`), 4, "a stop lists its tunes");
await g.click('[data-act="play"][data-id="seesaw"]');
eq(await g.ev(`[lr.phase, !!document.querySelector('[data-act="ready"]')]`), ["listen", true], "a round starts by listening, with the tune drawn");
await g.click('[data-act="ready"]');
eq(await g.ev(`[lr.phase, (document.querySelector("#lnDrawing svg").innerHTML.match(/stroke-dasharray/g) || []).length]`), ["answer", 6], "then the notes hide while you answer");
await g.ev(`(finishAnswer([62, 62, 59, 62, 62, 59], "hum"), true)`);
eq(await g.ev(`[lr.phase, learn.tunes.seesaw.won, learn.tunes.seesaw.box, learn.streak.n, Math.round((learn.tunes.seesaw.due - Date.now()) / 3600000)]`), ["result", true, 1, 1, 24], "a win: into the songbook, back for review tomorrow, one in a row");
ok(/songbook/.test(await g.ev(`document.querySelector(".verdict").textContent`)), "and it says so");
await g.click('[data-act="next"]');
eq(await g.ev(`lr.tune.id`), "cuckoo", "Next tune is the next one not yet won");
await g.ev(`(toAnswer(), finishAnswer([67, 60, 67, 60], "hum"), true)`);
eq(await g.ev(`[learn.tunes.cuckoo.won, learn.streak.n]`), [false, 1], "a miss doesn't break the row");
await g.ev(`(toAnswer(), finishAnswer([67, 64, 67, 64], "hum"), true)`);
await g.click('[data-act="next"]');
await g.ev(`(toAnswer(), finishAnswer(lr.tune.notes.map(n => n[0]), "keys"), true)`);
eq(await g.ev(`[lr.moved, learn.stop, learn.maxStop, learn.tunes[lr.tune.id].gold]`), [1, 1, 1, "true" === "true"], "three wins in a row: on to stop 2 (and exact keys are gold)");
ok(/Three in a row/.test(await g.ev(`document.querySelector("#learnBody").textContent`)), "and Lark says so");
await g.click('[data-act="next"]');
eq(await g.ev(`[lr.tune.stop, lr.tune.id]`), [1, "rain"], "Go to stop 2 starts its first tune");
eq(JSON.parse(await g.ev(`(lSave(true), localStorage.getItem("${LKEY}"))`)).tunes.seesaw.won, true, "progress is kept on the iPad");
/* review */
await g.ev(`(learn.tunes.seesaw.due = Date.now() - 1000, lscreen = "map", lr = null, renderLearn(), true)`);
ok(/Review \(1\)/.test(await g.ev(`document.querySelector("#learnBody").textContent`)), "a tune that is due shows up for review; the ones just won wait until tomorrow");
await g.click('[data-act="review"]');
eq(await g.ev(`[lr.review, lr.tune.id]`), [true, "seesaw"], "Review plays the tunes that are due");
await g.ev(`(toAnswer(), finishAnswer([60], "hum"), true)`);
eq(await g.ev(`learn.tunes.seesaw.box`), 1, "a missed review goes back to the first box");
/* songbook and Studio */
await g.click('[data-act="map"]');
await g.click('[data-act="book"]');
eq(await g.ev(`document.querySelectorAll("#learnBody .page").length`), 3, "the songbook shows every tune won");
eq(await g.ev(`document.querySelectorAll("#learnBody .page.gold").length`), 1, "gold ones look gold");
await g.ev(`(learn.tunes.rain = {won:true, gold:false, wins:1, tries:1, box:1, due:0}, renderLearn(), true)`);
await g.click('[data-act="studio"][data-id="rain"]');
eq(await g.ev(`[studio.tab, beat().name, beat().scale, part().melody.map((c, s) => c.length ? s + ":" + c[0] : null).filter(Boolean).join(" ")]`),
   ["studio", "Rain, rain", 5, "0:67 2:67 4:64 8:69 10:67 12:64"], "Open in Studio makes a beat from the tune, two steps to a beat");
eq(await g.ev(`tuneToBeat(tuneById("jacques")).scale`), 7, "a tune with fa or ti opens in a 7-note lane");
eq(await g.ev(`(() => { const b = tuneToBeat(tuneById("joy")); return [b.parts.length, b.parts[0].melody.filter(c => c.length).length]; })()`), [1, 15], "a long tune gets one step a beat and still fits one part");
eq(await g.ev(`(() => { const t = {id:"long", name:"Long", notes:Array.from({length:40}, (_, i) => [60 + (i % 5) * 2, 1])}; const b = tuneToBeat(t); return [b.parts.length, b.order.length, b.parts.map(p => p.melody.filter(c => c.length).length), b.parts.every(p => p.drums.kick[0] === 1)]; })()`),
   [3, 3, [16, 16, 8], true], "a tune longer than a bar carries on into more parts, in order, each with the drums");
if(AUDIO){
  /* a hummed answer through the real recorder path */
  await g.click('.tabs [data-tab="learn"]');
  await g.ev(`(startRound("rain", false), toAnswer(), true)`);
  await g.ev(`(async () => { ensureCtx(); lr.via = "hum"; lrec = {t0:1, heard:20, lastLoud:0}; cap.chunks = [__hum([[64,.5],[64,.5],[61,1],[66,.5],[64,.5],[61,1]], {sr:ctx.sampleRate})]; finishHum(); return true; })()`);
  eq(await g.ev(`[lr.result.j.won, lr.result.via]`), [true, "hum"], "Rain, rain hummed in another key, through the recorder: won");
}
g.close();
g = await boot(FILE, {storage: {[LKEY]: JSON.stringify({v:1, stop:9, maxStop:2, streak:{stop:2, n:7}, tunes:{rain:{won:true, gold:"yes", box:99, due:5}, fake:{won:true}}, extra:{keep:1}})}});
eq(await g.ev(`[learn.stop, learn.maxStop, learn.streak.n, learn.tunes.rain.won, learn.tunes.rain.gold, learn.tunes.rain.box, "fake" in learn.tunes, learn.extra.keep]`),
   [0, 2, 3, true, false, 6, false, 1], "saved progress is clamped, unknown tunes dropped, unknown fields kept");
g.close();
g = await boot(FILE, {storage: {[LKEY]: JSON.stringify({v:5, tunes:{}, future:1})}});
await g.ev(`(learn.stop = 3, lSave(true), true)`);
eq([await g.ev(`lReadOnly`), JSON.parse(await g.ev(`localStorage.getItem("${LKEY}")`)).future], [true, 1], "progress from a newer build is read-only");
g.close();


/* ====================================================================== Learn: rhythm track and Songs */
g = await boot(FILE);
await g.ev(SYNTH);
eq(await g.ev(`RSTOPS.map((_, i) => RHYTHMS.filter(r => r.stop === i).length).every(n => n >= 4) && new Set(RHYTHMS.map(r => r.id)).size === RHYTHMS.length && RHYTHMS.every(r => /^[01]{16}$/.test(r.pattern) && r.tempo >= 60 && r.tempo <= 132)`), true, "six rhythm stops, four rhythms each, one bar of 16 steps");
eq(await g.ev(`Object.keys(BEAT_TABLE).length === 16 && Object.entries(BEAT_TABLE).every(([k, v]) => v.reduce((a, x) => a + x[0], 0) === 4 && v.filter(x => !x[1]).length === [...k].filter(c => c === "1").length)`), true, "every way to fill a beat is written as notes and rests that add up to one beat");
/* each stop teaches its idea */
const durs = await g.ev(`RHYTHMS.map(r => ({stop:r.stop, items:rhythmItems(r.pattern, r.long).map(it => (it.rest ? "r" : "") + it.dur), swing:r.swing}))`);
ok(durs.filter(d => d.stop === 0).every(d => d.items.join() === "4,4,4,4"), "stop 1 is all ta");
ok(durs.filter(d => d.stop === 1).every(d => d.items.every(x => x === "4" || x === "2") && d.items.includes("2")), "stop 2 adds ti-ti, nothing else");
ok(durs.filter(d => d.stop === 2).every(d => d.items.includes("r4") && d.items.every(x => ["4", "2", "r4"].includes(x))), "stop 3 adds a rest");
ok(durs.filter(d => d.stop === 3).every(d => d.items.includes("8")), "stop 4 adds ta-a");
ok(durs.filter(d => d.stop === 4).every(d => d.items.includes("1")), "stop 5 adds ti-ka-ti-ka");
ok(durs.filter(d => d.stop === 5).every(d => d.swing > 0), "stop 6 swings");
eq(await g.ev(`rhythmItems("1111100010001000").map(it => it.say).join(" ")`), "ti ka ti ka ta ta ta", "children's words: ti-ka-ti-ka ta ta ta");
eq(await g.ev(`rhythmItems("1000000010000000", [0, 8]).map(it => it.say + it.dur).join(" ")`), "ta-a8 ta-a8", "long notes read as ta-a");
eq(await g.ev(`rhythmItems("1000000010000000").map(it => it.say).join(" ")`), "ta sh ta sh", "without the long mark, the same hits are ta and a rest");
svg = await g.ev(`rhythmSvg("1000000010000000", {long:[0, 8], swing:1/3})`);
ok((svg.match(/fill="#fff"/g) || []).length === 2 && /Swing/.test(svg), "half notes are drawn open, and swing is written on top");
svg = await g.ev(`rhythmSvg("0000100010101000")`);
ok(/<path d="M/.test(svg) && />sh</.test(svg), 'a rest is drawn and said "sh"');
/* judging the grid */
let jr = await g.ev(`judgeGrid(rhythmById("tt1"), "1000100010101000".split("").map(Number))`);
eq([jr.won, jr.got, jr.n], [true, 5, 5], "the grid written right wins");
jr = await g.ev(`judgeGrid(rhythmById("tt1"), "1000100010001000".split("").map(Number))`);
eq([jr.won, jr.got, jr.extras], [false, 4, 0], "one sound missing");
ok(/beat 3/.test(await g.ev(`rhythmVerdict(judgeGrid(rhythmById("tt1"), "1000100010001000".split("").map(Number)), "grid")`)), 'and the verdict says where: the "and" of beat 3');
jr = await g.ev(`judgeGrid(rhythmById("tt1"), "1100100010101000".split("").map(Number))`);
eq([jr.won, jr.extras], [false, 1], "one sound too many");
/* judging taps and claps in time */
jr = await g.ev(`judgeTaps(rhythmById("tt1"), [0, 4, 8, 10, 12].map(p => p + 0.6))`);
eq([jr.won, Math.round(jr.shift * 10) / 10], [true, 0.6], "a steady lateness is forgiven, like a hum in another key");
jr = await g.ev(`judgeTaps(rhythmById("tt1"), [0, 4, 8, 9, 12].map(p => p + 0.1))`);
eq(jr.won, false, "a pair played as a ti-ka is not a ti-ti");
jr = await g.ev(`judgeTaps(rhythmById("tt1"), [0, 4, 8, 12])`);
eq([jr.won, jr.got], [false, 4], "a missed sound is missed");
jr = await g.ev(`judgeTaps(rhythmById("sw1"), [0, 2, 4, 6, 8, 10, 12, 14].map(k => k + (k % 4 === 2 ? 2 / 3 : 0)))`);
eq(jr.won, true, "swung pairs, long-short, win the swing stop");
jr = await g.ev(`judgeTaps(rhythmById("sw1"), [0, 2, 4, 6, 8, 10, 12, 14])`);
eq(jr.won, false, "straight pairs don't pass for swing");
jr = await g.ev(`judgeTaps(rhythmById("march"), [])`);
ok(!jr.won && /didn't see any taps/.test(await g.ev(`rhythmVerdict(judgeTaps(rhythmById("march"), []), "tap")`)), "no taps: a plain word about what to do");
/* hearing claps */
const claps = await g.ev(`(() => { const sr = 48000, a = new Float32Array(sr * 2.2); for(let i = 0; i < a.length; i++) a[i] = (__rng() * 2 - 1) * 0.002;
  for(const at of [0.5, 1.0, 1.25, 1.75]) for(let i = 0; i < sr * 0.04; i++) a[Math.round(at * sr) + i] += (__rng() * 2 - 1) * 0.6 * Math.exp(-i / (sr * 0.008));
  return onsetsOf(a, sr).map(t => Math.round(t * 100) / 100); })()`);
ok(claps.length === 4 && [0.5, 1.0, 1.25, 1.75].every((t, i) => Math.abs(claps[i] - t) <= 0.02), "four claps are heard as four sounds, on time: " + JSON.stringify(claps));
eq(await g.ev(`onsetsOf(__hum([[60, 1.2]], {vib:0.2}), 48000).length`), 1, "a held hum is one sound, not many");
/* Songs: notes and lengths */
const MARY_T = [0, 1.5, 2, 3, 4, 5, 6];
let js2 = await g.ev(`judgeSong(tuneById("mary"), [64,62,60,62,64,64,64].map((m, i) => ({midi:m - 3, t0:${JSON.stringify(MARY_T)}[i] * 0.8})), "hum")`);
eq([js2.won, js2.pitchWon, js2.lengthsOk], [true, true, true], "Mary hummed lower and a little faster, lengths right: won");
js2 = await g.ev(`judgeSong(tuneById("mary"), [64,62,60,62,64,64,64].map((m, i) => ({midi:m, t0:i * 0.6})), "keys")`);
eq([js2.won, js2.pitchWon, js2.lengthsOk, js2.firstLong], [false, true, false, 0], "the right notes all the same length: not yet");
ok(/note 1 is a little longer than one beat/.test(await g.ev(`(() => { const t = tuneById("mary"), s = [64,62,60,62,64,64,64].map((m, i) => ({midi:m, t0:i * 0.6})); return songVerdict(t, s, judgeSong(t, s, "keys"), "keys"); })()`)), "and the verdict names the note to hold longer");
js2 = await g.ev(`judgeSong(tuneById("mary"), [64,62,60,62,64,64,64].map((m, i) => ({midi:m, t0:${JSON.stringify(MARY_T)}[i] * 0.6})), "keys")`);
eq([js2.won, js2.gold], [true, true], "exact keys with the right lengths: gold");
svg = await g.ev(`songSvg(tuneById("mary"), "letters")`);
ok((svg.match(/fill="#fff"/g) || []).length === 1 && /<path d="M/.test(svg) && /𝄞/.test(svg) && />4</.test(svg), "a song is written with its half note, its eighth's flag, the clef and 4/4");
/* the screens */
await g.click('.tabs [data-tab="learn"]');
eq(await g.ev(`[document.querySelectorAll('#learnBody [data-act="rstop"]').length, !!document.querySelector('#learnBody [data-act="songs"]')]`), [6, true], "the map shows the rhythm track and Songs");
await g.click('[data-act="rstop"][data-i="1"]');
eq(await g.ev(`document.querySelectorAll("#learnBody .tunecard").length`), 4, "a rhythm stop lists its rhythms");
await g.click('[data-act="rplay"][data-id="tt1"]');
ok(/ta ta ti ti ta/.test(await g.ev(`document.querySelector("#learnBody").textContent`)), "a rhythm round shows the words to say along");
await g.click('[data-act="rready"]'); await g.click('[data-act="rgrid"]');
eq(await g.ev(`document.querySelectorAll("#rnGrid .cell").length`), 16, "Write it: a grid of 16 steps");
for(const k of [0, 4, 8, 10, 12]) await g.click(`[data-act="rcell"][data-k="${k}"]`);
ok((await g.ev(`[...document.querySelectorAll("#rnDrawing text")].map(t => t.textContent).join(" ")`)).includes("ta ta ti ti ta"), "the rhythm staff writes what was tapped in");
await g.click('[data-act="rgriddone"]');
eq(await g.ev(`[learn.rh.tt1.won, learn.rh.tt1.gold, learn.rstreak.n]`), [true, false, 1], "written right: won (gold is for playing it in time)");
await g.ev(`(rToAnswer(), rr.recording = true, rr.via = "tap", rr.bar = 10, rr.sd = 0.1667, rr.taps = [0, 4, 8, 10, 12].map(k => 10 + k * 0.1667 + 0.04), finishPerform(), true)`);
eq(await g.ev(`[rr.result.j.won, learn.rh.tt1.gold, learn.rstreak.n]`), [true, true, 2], "tapped in time: gold");
await g.ev(`(rNext(), rToAnswer(), rFinish(judgeGrid(rr.ex, rr.ex.pattern.split("").map(Number)), "grid"), true)`);
eq(await g.ev(`[rr.moved, learn.rstop, learn.rmax]`), [2, 2, 2], "three in a row: on to rhythm stop 3");
await g.click('[data-act="rnext"]');
eq(await g.ev(`rr.ex.stop`), 2, "and the next rhythm is from there");
await g.click('[data-act="rstopback"]'); await g.click('[data-act="map"]');
await g.click('[data-act="songs"]');
eq(await g.ev(`document.querySelectorAll("#learnBody .tunecard").length`), 7, "Songs lists seven songs");
await g.click('[data-act="splay"][data-id="mary"]');
eq(await g.ev(`[lr.song, learn.stop, (document.querySelector("#lnDrawing").innerHTML.match(/fill="#fff"/g) || []).length]`), [true, 0, 1], "a song round draws real notes, and doesn't move the melody track");
await g.ev(`(toAnswer(), finishSongAnswer([64,62,60,62,64,64,64].map((m, i) => ({midi:m + 2, t0:${JSON.stringify(MARY_T)}[i] * 0.7})), "hum"), true)`);
eq(await g.ev(`[learn.songs.mary.won, learn.songs.mary.gold]`), [true, false], "a song hummed with the right lengths is won");
await g.click('[data-act="snext"]');
eq(await g.ev(`lr.tune.id`), "lucy", "Next song");
await g.click('[data-act="songs"]'); await g.click('[data-act="map"]'); await g.click('[data-act="book"]');
ok(/Rhythms/.test(await g.ev(`document.querySelector("#learnBody").textContent`)) && /Songs/.test(await g.ev(`document.querySelector("#learnBody").textContent`)), "the songbook keeps rhythms and songs too");
if(AUDIO){
  await g.click('[data-act="map"]');
  /* claps through the recorder path, on the beat after the count-in */
  await g.ev(`(async () => { ensureCtx(); startRhythm("march"); rToAnswer(); const sr = ctx.sampleRate, sd = 60 / 96 / 4, a = new Float32Array(Math.round(sr * 3));
    for(const k of [0, 4, 8, 12]) for(let i = 0; i < sr * 0.04; i++) a[Math.round((0.3 + k * sd) * sr) + i] += (__rng() * 2 - 1) * 0.6 * Math.exp(-i / (sr * 0.008));
    rr.recording = true; rr.via = "clap"; rr.bar = 100.3; rr.sd = sd; rr.capT0 = 100; cap.chunks = [a]; finishPerform(); return true; })()`);
  eq(await g.ev(`[rr.result.via, rr.result.j.won, learn.rh.march.gold]`), ["clap", true, true], "claps heard through the recorder, on time: gold");
}
g.close();
g = await boot(FILE, {storage: {[LKEY]: JSON.stringify({v:1, rstop:99, rmax:3, rstreak:{stop:1, n:9}, rh:{tt1:{won:true, gold:1}, nope:{won:true}}, songs:{mary:{won:true}, zzz:{won:true}}})}});
eq(await g.ev(`[learn.rstop, learn.rmax, learn.rstreak.n, learn.rh.tt1.won, learn.rh.tt1.gold, "nope" in learn.rh, learn.songs.mary.won, "zzz" in learn.songs]`),
   [0, 3, 3, true, false, false, true, false], "saved rhythm and song progress is clamped and cleaned");
g.close();

/* ====================================================================== Learn: Play together */
g = await boot(FILE);
await g.ev(SYNTH);
/* what passes between players */
let pc = await g.ev(`(() => { const t = larkPiece("tune"), b = larkPiece("beat"), s = larkPiece("both"); return [t.kind, t.via, t.notes.length > 2 && t.notes.every(n => n.dur > 0), b.kind, /^[01]{16}$/.test(b.pattern), SONGS.includes(MTUNES.find(x => x.name === s.name).id)]; })()`);
eq(pc, ["tune", "lark", true, "beat", true, true], "Lark makes up a tune, a beat, or a song with its lengths");
eq(await g.ev(`(() => { learn.maxStop = 0; learn.rmax = 0; for(let i = 0; i < 30; i++){ const t = larkPiece("tune"); if(MTUNES.find(x => x.name === t.name).stop > 1) return false; } return true; })()`), true, "Lark's tunes come from the stops already open (the first two at least)");
pc = await g.ev(`pieceFromNotes("both", [64,62,60].map((m, i) => ({midi:m + 0.2, t0:[0, 0.9, 1.2][i]})), "hum")`);
eq([pc.notes.map(n => n.midi), pc.notes.map(n => Math.round(n.dur * 10) / 10), pc.via], [[64, 62, 60], [0.9, 0.3, 0.6], "hum"], "an answer becomes a clean tune: nearest keys, lengths from the gaps");
pc = await g.ev(`pieceFromSteps([0, 4, 8, 10, 12].map(p => p + 0.4), 96)`);
eq(pc.pattern, "1000100010101000", "a played beat is snapped onto the steps, lateness and all");
/* scoring a copy */
const piece = (ns, via) => `({kind:"tune", via:"${via}", notes:${JSON.stringify(ns.map(([m, d]) => ({midi:m, dur:d})))}})`;
const ans = (ns, via) => `({via:"${via}", notes:${JSON.stringify(ns.map(([m, t]) => ({midi:m, t0:t})))}})`;
const RAINP = [[67,.6],[67,.6],[64,1.2],[69,.6],[67,.6],[64,1.2]];
let sc = await g.ev(`scorePiece(${piece(RAINP, "lark")}, ${ans(RAINP.map(([m], i) => [m - 5, i]), "hum")})`);
eq([sc.score, sc.words], [1, "6 of 6 notes"], "a tune copied by humming, in a lower key: full marks");
sc = await g.ev(`scorePiece(${piece(RAINP, "lark")}, ${ans(RAINP.map(([m], i) => [m - 5, i]), "keys")})`);
ok(sc.score === 0.9 && /different key/.test(sc.words), "on the keys, copying Lark's tune from another key costs a little: " + sc.words);
sc = await g.ev(`scorePiece(${piece(RAINP, "hum")}, ${ans(RAINP.map(([m], i) => [m - 5, i]), "keys")})`);
eq(sc.score, 1, "but not when the tune was hummed: nobody knew its keys");
sc = await g.ev(`scorePiece(${piece(RAINP, "lark")}, ${ans(RAINP.slice(0, 4).map(([m], i) => [m, i]), "keys")})`);
ok(sc.score > 0.4 && sc.score < 0.8, "two notes short: part marks " + sc.score);
eq(await g.ev(`scorePiece(${piece(RAINP, "lark")}, {via:"hum", notes:[]}).score`), 0, "nothing heard: nothing");
const MARYB = [[64,.75],[62,.25],[60,.5],[62,.5],[64,.5],[64,.5],[64,1]];
let tt = 0; const maryT = MARYB.map(([m, d]) => { const r = [m, tt]; tt += d; return r; });
sc = await g.ev(`scorePiece({...${piece(MARYB, "lark")}, kind:"both"}, ${ans(maryT.map(([m, t]) => [m + 2, t * 1.3]), "hum")})`);
eq(sc.score, 1, "notes and lengths: Mary hummed higher and slower, lengths right, full marks");
sc = await g.ev(`scorePiece({...${piece(MARYB, "lark")}, kind:"both"}, ${ans(MARYB.map(([m], i) => [m, i * 0.5]), "hum")})`);
ok(sc.score < 1 && sc.score >= 0.6 && /lengths/.test(sc.words), "the right notes all the same length lose some marks: " + sc.words);
const TT1 = `({kind:"beat", via:"lark", pattern:"1000100010101000", tempo:96, swing:0})`;
eq(await g.ev(`scorePiece(${TT1}, {pos:[0, 4, 8, 10, 12].map(p => p + 0.5)}).score`), 1, "a beat tapped a bit late: full marks");
eq(await g.ev(`scorePiece(${TT1}, {cells:"1000100010001000".split("").map(Number)}).score`), 0.8, "a beat written with one sound missing: 4 of 5");
eq(await g.ev(`scorePiece(${TT1}, {cells:"1111100010101000".split("").map(Number)}).score`), 0.7, "extra sounds cost half a sound each");
/* the screens: Copy the leader, Lark sets a tune */
await g.click('.tabs [data-tab="learn"]');
await g.click('[data-act="together"]');
eq(await g.ev(`[document.querySelectorAll("#learnBody .pname").length, document.querySelectorAll('#learnBody [data-act="tgwho"]').length]`), [2, 3], "Play together starts with two players; Lark or either of them can make it up");
await g.click('[data-act="tgadd"]');
await g.ev(`(() => { const ns = ["Ana", "Ben", "Cy"]; document.querySelectorAll("#learnBody .pname").forEach((el, i) => { el.value = ns[i]; el.dispatchEvent(new Event("input", {bubbles:true})); }); return true; })()`);
await checkFieldSizes(g, "lark: the players' names", {eq});
eq(await g.ev(`[learn.together.names, [...document.querySelectorAll('#learnBody [data-act="tgwho"]')].map(b => b.textContent)]`), [["Ana", "Ben", "Cy"], ["Lark", "Ana", "Ben", "Cy"]], "names typed in are kept, and offered as the one who makes it up");
await g.click('[data-act="tgstart"]');
eq(await g.ev(`[tg.phase, tg.order, tg.original.via, document.querySelector(".passname").textContent, !document.querySelector("#learnBody svg")]`), ["pass", [0, 1, 2], "lark", "Ana", true], "Lark makes one up; pass to Ana; the screen shows no notes to peek at");
await g.click('[data-act="tgready"]');
eq(await g.ev(`[tg.phase, !!document.querySelector('[data-act="tghum"]'), !!document.querySelector('[data-act="tgkeys"]'), !!document.querySelector('[data-act="tghear"]')]`), ["turn", true, true, true], "Ana hears it and picks: hum it or the keys");
await g.click('[data-act="tgkeys"]');
eq(await g.ev(`$("#lnKbdWrap").hidden`), false, "the keys come up for her");
await g.ev(`(tgGot({notes:tg.target.notes.map((n, i) => ({midi:n.midi, t0:i}))}), true)`);
eq(await g.ev(`[tg.phase, tg.answers[0].score, $("#lnKbdWrap").hidden]`), ["turnResult", 1, true], "every note right, Lark's own keys: 100%");
ok(/Pass it to Ben/.test(await g.ev(`document.querySelector("#learnBody").textContent`)), "then: pass it to Ben");
await g.click('[data-act="tgnext"]'); await g.click('[data-act="tgready"]');
await g.ev(`(tg.via = "hum", tgGot({notes:tg.target.notes.slice(0, 2).map((n, i) => ({midi:n.midi + 3, t0:i}))}), true)`);
await g.click('[data-act="tgnext"]'); await g.click('[data-act="tgready"]');
eq(await g.ev(`tg.target === tg.original`), true, "Copy the leader: Cy copies Lark's tune too, not Ben's");
await g.ev(`(tg.via = "hum", tgGot({notes:tg.target.notes.map((n, i) => ({midi:n.midi - 2, t0:i}))}), true)`);
await g.click('[data-act="tgnext"]');
eq(await g.ev(`[tg.phase, [...document.querySelectorAll(".brow .nm")].map(x => x.textContent), document.querySelector(".brow.top .rank").textContent, document.querySelectorAll('.brow [data-act="tgplayans"]').length]`),
   ["results", ["Ana", "Cy", "Ben"], "★", 3], "the scoreboard: best on top, each version playable");
ok(/Lark's: /.test(await g.ev(`document.querySelector('[data-act="tgplayorig"]').textContent`)), "and Lark's tune is named at the end");
/* Telephone, a player makes it up on the keys */
await g.click('[data-act="tgsetup"]');
await g.click('[data-act="tghow"][data-v="telephone"]'); await g.click('[data-act="tgwho"][data-v="1"]');
await g.click('[data-act="tgstart"]');
eq(await g.ev(`[tg.phase, tg.setter, tg.order]`), ["set", 1, [0, 2]], "Ben makes it up; Ana and Cy copy");
await g.click('[data-act="tgkeys"]');
await g.ev(`(tg.keys = [60, 62, 64, 60], tg.keyTimes = [0, 0.5, 1, 1.5], true)`);
await g.click('[data-act="tgkeysdone"]');
eq(await g.ev(`[tg.phase, tg.candidate.notes.map(n => n.midi), !!document.querySelector("#learnBody svg"), /Is this it/.test(document.querySelector("#learnBody").textContent)]`),
   ["check", [60, 62, 64, 60], true, true], "Lark writes down what it heard and asks: is this it?");
await g.click('[data-act="tgaccept"]');
await g.click('[data-act="tgready"]');
await g.ev(`(tg.via = "keys", tgGot({notes:[60, 62, 65, 60].map((m, i) => ({midi:m, t0:i * 0.5}))}), true)`);
await g.click('[data-act="tgnext"]');
ok(/hear what Ana played/.test(await g.ev(`document.querySelector("#learnBody").textContent`)), "Telephone: Cy is told she'll hear Ana's version");
await g.click('[data-act="tgready"]');
eq(await g.ev(`tg.target.notes.map(n => n.midi)`), [60, 62, 65, 60], "and copies Ana's, mistake and all");
await g.ev(`(tg.via = "keys", tgGot({notes:[60, 62, 65, 60].map((m, i) => ({midi:m, t0:i * 0.5}))}), true)`);
await g.click('[data-act="tgnext"]');
const tel = await g.ev(`[document.querySelectorAll(".twoup .drawing").length, document.querySelector("#learnBody").textContent]`);
ok(tel[0] === 2 && /How it started/.test(tel[1]) && /88% the same/.test(tel[1]) && /copied Ben/.test(tel[1]) && /copied Ana/.test(tel[1]), "at the end: first and last side by side, how much it drifted, and who copied whom");
/* a miss that caught nothing doesn't wipe the tune out */
await g.click('[data-act="tgagainall"]');
await g.ev(`(tg.via = "keys", tgGot({notes:[60, 64].map((m, i) => ({midi:m, t0:i}))}), tgAccept(), tg.phase = "turn", tg.via = "hum", tgGot({notes:[]}), true)`);
eq(await g.ev(`[tg.phase, tg.answers.length, !!document.querySelector('[data-act="tghum"]')]`), ["turn", 0, true], "when Lark heard nothing, it isn't a turn: try again");
pc = await g.ev(`pieceFromNotes("tune", [66, 66, 63, 68, 66, 63].map((m, i) => ({midi:m, t0:i})), "hum").notes.map(n => n.midi)`);
eq(pc, [67, 67, 64, 69, 67, 64], "a hummed tune is written in the plainest key: no sharps");
eq(await g.ev(`pieceFromNotes("tune", [66, 63].map((m, i) => ({midi:m, t0:i})), "keys").notes.map(n => n.midi)`), [66, 63], "a tune on the keys keeps its keys");
eq(await g.ev(`pieceFromNotes("tune", [91, 91, 88].map((m, i) => ({midi:m, t0:i})), "hum").notes.map(n => n.midi)`), [67, 67, 64], "a whistle two octaves up is written on the staff");
await g.click('[data-act="tgquit"]');
eq(await g.ev(`[tg, !!document.querySelector('[data-act="tgstart"]')]`), [null, true], "End the game goes back to the setup");
/* a beat */
await g.click('[data-act="tgwhat"][data-v="beat"]'); await g.click('[data-act="tgwho"][data-v="-1"]'); await g.click('[data-act="tghow"][data-v="leader"]');
await g.click('[data-act="tgstart"]'); await g.click('[data-act="tgready"]');
eq(await g.ev(`[!!document.querySelector('[data-act="tgtapgo"]'), !!document.querySelector('[data-act="tgclapgo"]'), !!document.querySelector('[data-act="tggrid"]')]`), [true, true, true], "a beat: tap it, clap it or write it");
await g.click('[data-act="tggrid"]');
const pat = await g.ev(`tg.target.pattern`);
for(let k = 0; k < 16; k++) if(pat[k] === "1") await g.click(`[data-act="tgcell"][data-k="${k}"]`);
await g.click('[data-act="tggriddone"]');
eq(await g.ev(`tg.answers[0].score`), 1, "written on the grid, right: 100%");
await g.click('[data-act="tgnext"]'); await g.click('[data-act="tgready"]');
await g.ev(`(tg.via = "tap", tg.recording = true, tg.bar = 10, tg.sd = 60 / tg.target.tempo / 4, tg.taps = [...tg.target.pattern].map((c, k) => c === "1" ? 10 + (k + 0.3) * tg.sd : null).filter(x => x != null), tgFinishPerform(), true)`);
eq(await g.ev(`tg.answers[1].score`), 1, "tapped in time on the pad: 100%");
await g.click('[data-act="map"]').catch(() => {});
g.close();
/* saved: the players and the last game set up */
g = await boot(FILE, {storage: {[LKEY]: JSON.stringify({v:1, together:{names:["Mia", 7, "Leo", "Zoë has a very long name"], what:"nope", how:"telephone", setter:5}})}});
eq(await g.ev(`JSON.stringify(learn.together)`), JSON.stringify({names:["Mia", "Leo", "Zoë has a very"], what:"tune", setter:-1, how:"telephone"}), "saved players are cleaned: names only, 14 letters, a setter who exists");
g.close();
ok(/!tg && !tgrec/.test(html0), "a new build never reloads in the middle of a game of Play together");

/* studio saved data */
g = await boot(FILE, {storage: {[SKEY]: JSON.stringify({v:3, cur:"b2", tab:"studio", kbd:3,
  beats:[{id:"b1", name:"One", tempo:80}, {id:"b2", name:"Two", tempo:140, parts:[{id:"q", drums:{kick:[1,0,1]}}], order:["q"], edit:"q"}],
  pads:[null, {id:"gone", name:"Hum C4", root:60}, "junk", null]})}});
eq(await g.ev(`[beat().name, beat().tempo, part().drums.kick.slice(0, 3), studio.beats.length, !!studio.pads[1], studio.pads[2], studio.kbd]`),
   ["Two", 140, [1, 0, 1], 2, true, null, "synth"], "saved beats load, the open one reopens, junk pads are dropped");
eq(await g.ev(`document.querySelector("#stName").value`), "Two", "the open beat's name shows");
g.close();
g = await boot(FILE, {storage: {[SKEY]: JSON.stringify({v:7, cur:"z", beats:[{id:"z", name:"From the future"}], future:1})}});
eq(await g.ev(`[sReadOnly, beat().name]`), [true, "From the future"], "studio data from a newer build opens read-only");
await g.click('#drumGrid .cell[data-drum="kick"][data-s="0"]');
await g.ev(`(sSave(true), true)`);
eq(JSON.parse(await g.ev(`localStorage.getItem("${SKEY}")`)).future, 1, "and is never written over");
g.close();
g = await boot(FILE, {storage: {[SKEY]: "{nope"}});
ok(quiet(g.errors).length === 0 && await g.ev(`beat().name === "My first beat"`), "a broken studio blob falls back to the starter");
g.close();

/* ---- saved data ---- */
g = await boot(FILE, {storage: {[KEY]: JSON.stringify({v:1, knobs:{clarity:0.7, splitCents:9999, junk:1}, closeMic:true, tune:"twinkle"})}});
eq(await g.ev(`[state.knobs.clarity, state.knobs.splitCents, "junk" in state.knobs, state.closeMic, state.tune, readOnly]`),
   [0.7, 150, false, true, "twinkle", false], "saved settings load, clamped to the knob's range, unknown ones dropped");
eq(await g.ev(`document.querySelector("#closeMic").checked`), true, "the close-the-mic box shows the saved choice");
g.close();
g = await boot(FILE, {storage: {[KEY]: JSON.stringify({v:9, knobs:{clarity:0.7}, future:true})}});
eq(await g.ev(`readOnly`), true, "settings from a newer build: read-only");
await g.click("#resetKnobs");
ok(JSON.parse(await g.ev(`localStorage.getItem("${KEY}")`)).future === true, "and never written over");
g.close();
g = await boot(FILE, {storage: {[KEY]: "{not json"}});
ok(quiet(g.errors).length === 0 && await g.ev(`state.knobs.clarity === 0.82`), "a broken blob falls back to the defaults");
g.close();

/* ================================================================ Duo, step 1: the sound link
   Two iPads talking by sound (notes/lark-duo-plan.md). Made-up recordings:
   messages synthesized as they would be sent, mixed with Lark's own beats,
   noise, an echoey room, a small speaker; then the listener decodes them. */
g = await boot(FILE);
if(await g.ev(`typeof OfflineAudioContext === "function"`)){
  const sl = await g.ev(`(async () => {
    const rand = (n, seed) => { let s = seed; return Array.from({length:n}, () => (s = (s * 16807) % 2147483647) & 255); };
    const filt = async (pcm, sr, kind, f) => { const oc = new OfflineAudioContext(1, pcm.length, sr); const b = oc.createBuffer(1, pcm.length, sr); b.getChannelData(0).set(pcm); const s = oc.createBufferSource(); s.buffer = b; const q = oc.createBiquadFilter(); q.type = kind; q.frequency.value = f; s.connect(q); q.connect(oc.destination); s.start(); return (await oc.startRendering()).getChannelData(0); };
    const run = async (band, speed, sr, o) => {
      o = o || {};
      const msgs = [rand(6, 7), rand(20, 99), rand(32, 1234), slBytes("kick 5 on, part B")];
      const parts = msgs.map(m => slSynth(m, sr, band, speed, o.amp || 0.5));
      const gap = Math.round(sr * 0.3);
      let len = 777; for(const p of parts) len += p.length + gap;
      let pcm = new Float32Array(len + sr), at = 777;
      for(const p of parts){ pcm.set(p, at); at += p.length + gap; }
      if(o.damage){ const D = Math.round(SL_SPEEDS[speed].s * sr), i0 = 777 + Math.round(0.05 * sr) + 9 * D; for(let i = 0; i < D; i++) pcm[i0 + i] = 0.5 * Math.sin(2 * Math.PI * slFreq(band, 0, 3) * i / sr); }
      if(o.echo){ const e = new Float32Array(pcm); for(const [ms, gn] of [[23, 0.5], [41, 0.3], [67, 0.2]]){ const d = Math.round(ms / 1000 * sr); for(let i = d; i < pcm.length; i++) pcm[i] += e[i - d] * gn; } }
      if(o.music){ const mb = await renderBeat(starterBeat(STARTERS[o.music - 1]), 8, sr); let m = mb.getChannelData(0); if(o.top) m = await filt(m, sr, "lowpass", o.top); for(let i = 0; i < pcm.length; i++) pcm[i] += (m[i % m.length] || 0) * (o.mvol || 1); }
      let s = 4242; for(let i = 0; i < pcm.length; i++){ s = (s * 16807) % 2147483647; pcm[i] += (s / 2147483647 - 0.5) * (o.noise || 0.002); }
      if(o.speaker) pcm = await filt(pcm, sr, "lowpass", o.speaker);
      const got = [], rx = slReceiver(sr, band, speed, m => got.push(m));
      for(let i = 0; i < pcm.length; i += 1024) rx.push(pcm.subarray(i, i + 1024));
      return [msgs.filter(m => got.some(x => x.bytes.join() === m.join())).length, got.length, rx.bad];
    };
    const out = {clean:[], hard:{}};
    for(const band of ["ultra", "bird"]) for(const speed of ["steady", "quick"]) for(const sr of [48000, 44100]){ const r = await run(band, speed, sr); if(r[0] !== 4 || r[1] !== 4) out.clean.push([band, speed, sr, r]); }
    out.hard.loudBeat = await run("ultra", "steady", 48000, {music:3, mvol:3, top:14000, amp:0.2});
    out.hard.loudBeatQuick = await run("ultra", "quick", 48000, {music:3, mvol:3, top:14000, amp:0.2});
    out.hard.quietNoisy = await run("ultra", "steady", 48000, {amp:0.02, noise:0.01});
    out.hard.echo = await run("ultra", "steady", 48000, {echo:true});
    out.hard.speaker = await run("ultra", "steady", 48000, {speaker:16500});
    out.hard.birdBeat = await run("bird", "steady", 48000, {music:1});
    out.hard.damaged = await run("ultra", "steady", 48000, {damage:true});
    out.text = slText(slBytes("Hej! ♪ kick 5")) === "Hej! ♪ kick 5" && slBytes("x".repeat(50)).length === 32;
    out.crc = crc16([0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39]) === 0x29B1;
    return out;
  })()`);
  eq(sl.clean, [], "every message comes through clean: ultrasound and bird song, steady and quick, at 48 and 44.1 kHz");
  eq(sl.hard.loudBeat, [4, 4, 0], "ultrasound over a loud beat (Lark's music kept under 14 kHz): every message");
  eq(sl.hard.loudBeatQuick, [4, 4, 0], "and at the quick speed");
  eq(sl.hard.quietNoisy, [4, 4, 0], "quiet tones in a noisy room");
  eq(sl.hard.echo, [4, 4, 0], "an echoey room");
  eq(sl.hard.speaker, [4, 4, 0], "a speaker that fades above 16.5 kHz");
  eq(sl.hard.birdBeat, [4, 4, 0], "bird song over a beat at ordinary loudness");
  eq(sl.hard.damaged, [3, 3, 1], "a damaged message is dropped and counted, never delivered; the others still come");
  eq([sl.text, sl.crc], [true, true], "text goes as UTF-8, at most 32 bytes a message; CRC-16/CCITT-FALSE checks out");
}
await g.click("#slBox summary");
await g.click('[data-slband="bird"]'); await g.click('[data-slspeed="quick"]');
eq(await g.ev(`[sl.band, sl.speed, document.querySelector('[data-slband="bird"]').getAttribute("aria-pressed")]`), ["bird", "quick", "true"], "the test bench: band and speed chips");
if(await g.ev(`!!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof AudioWorkletNode === "function"`)){
  await g.click("#slListen");
  await g.ev(`new Promise(r => setTimeout(r, 1200))`);
  eq(await g.ev(`[!!sl.rx, mic.on, document.querySelector("#slListen").textContent, sl.rx.hops.length > 20]`), [true, true, "Stop listening", true], "Listen turns the mic on and the listener runs");
  await g.click("#slListen");
  eq(await g.ev(`[sl.rx, mic.on]`), [null, false], "and Stop lets go of the mic");
}
eq(quiet(g.errors), [], "no errors in the sound link");
g.close();

/* ================================================================ Gear
   The Gear tab coaches the real PO-12, FM-1 and MiniLab 3 (plan:
   notes/lark-gear-plan.md). Nothing here can play a real instrument, so these
   checks cover what the screen says and that every mission can be finished
   with Done alone. */
const GKEY = "lark:gear:v1";
const clock = d => `Date.now = () => ${new Date(d).getTime()};`;
g = await boot(FILE, {init: clock("2026-12-14T09:00:00")});
eq(await g.ev(`[gearVisible(), document.querySelector('.tabs button[data-tab="gear"]').hidden]`), [false, true],
   "before Christmas Day the Gear tab is hidden");
eq(await g.ev(`GEAR_DAY === new Date(2026, 11, 25).getTime()`), true, "it shows itself on 25 December, by the iPad's clock");
await g.ev(`(() => { const c = document.querySelector("#gShowMic"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); })()`);
eq(await g.ev(`[gear.show, document.querySelector('.tabs button[data-tab="gear"]').hidden, JSON.parse(localStorage.getItem("${GKEY}")).show]`), [true, false, true],
   "the grown-up switch in Mic check shows it sooner, and is saved");
g.close();
g = await boot(FILE, {init: clock("2026-12-25T07:00:00")});
eq(await g.ev(`document.querySelector('.tabs button[data-tab="gear"]').hidden`), false, "on Christmas morning the tab is there by itself");
await g.click('.tabs button[data-tab="gear"]');
eq(await g.ev(`[studio.tab, document.querySelector("#viewGear").hidden, document.querySelector("#viewStudio").hidden, document.querySelectorAll(".advcard").length]`),
   ["gear", false, true, 4], "the Gear tab opens on a map of the drum machine's four adventures (the other instruments are still wrapped)");
eq(quiet(g.errors), [], "no errors opening Gear");
g.close();
g = await boot(FILE, {storage: {[SKEY]: JSON.stringify({v:3, tab:"gear"})}, init: clock("2026-12-14T09:00:00")});
eq(await g.ev(`[studio.tab, document.querySelector("#viewGear").hidden]`), ["studio", true], "a saved Gear tab before the day opens the Studio instead");
g.close();

/* ---- content (all three instruments unwrapped) ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true, stage:3})}});
eq(await g.ev(`[PO.kick.n, PO.snare.n, PO.hat.n, PO.open.n, PO.clap.n, PO.tom.n]`), [1, 2, 3, 4, 9, 11],
   "Lark's drums go to the PO-12 sounds its guide names (1 bass drum, 2 snare, 3 closed hat, 4 open hat, 9 clap, 11 low tom)");
eq(await g.ev(`GBEATS.every(b => Object.entries(b.drums).every(([id, p]) => PO[id] && /^[01]{16}$/.test(p)) && b.slot >= 1 && b.slot <= 12)`), true,
   "every robot beat is 16 steps of PO-12 sounds in its own pattern slot (1-12; 13-16 are for teaching)");
eq(await g.ev(`new Set(GBEATS.map(b => b.slot)).size === GBEATS.length && TEACH.every(t => t.slot >= 13)`), true, "no two beats share a slot, and teaching uses 13-16");
eq(await g.ev(`GTUNES.every(id => tuneById(id)) && allMissions().filter(m => m.kind === "tune").every(m => tuneById(m.tune))`), true, "every tune comes from Learn's tunes");
eq(await g.ev(`new Set(allMissions().map(m => m.id)).size === allMissions().length`), true, "mission ids are unique");
eq(await g.ev(`allMissions().filter(m => m.kind === "steps").every(m => m.kid.length || m.grown.length)`), true, "every steps mission has steps");
ok(await g.ev(`!/firmware [0-9]|V1[0-9]|v1[0-9]/.test(JSON.stringify(MISSIONS))`), "no mission depends on an FM-1 firmware version");
/* every mission's screen draws without errors, at every adventure */
await g.ev(`(studio.tab = "gear", renderTabs())`);
const bad = await g.ev(`(() => { const out = []; for(const a of ADV) MISSIONS[a.id].forEach((m, i) => { try{ openMission(a.id, i); if(!document.querySelector('#viewGear [data-g="done"]')) out.push(m.id + ": no Done"); }catch(e){ out.push(m.id + ": " + e.message); } }); return out; })()`);
eq(bad, [], "every mission draws, and every one has a Done button");
eq(quiet(g.errors), [], "no errors drawing the missions");
/* the PO-12 card lights exactly the beat's keys */
await g.ev(`openMission("robot", 2)`);
eq(await g.ev(`[...document.querySelectorAll("#viewGear .pocard")].map(c => c.querySelector("svg").getAttribute("aria-label"))`),
   ["PO-12 kick: sound 1, keys 1 9", "PO-12 snare: sound 2, keys 5 13", "PO-12 hi-hat: sound 3, keys 1 3 5 7 9 11 13 15"], "Robot struts: one PO-12 card per sound, its keys lit");
eq(await g.ev(`document.querySelector("#viewGear .gsteps").textContent.includes("Hold PATTERN and press 3")`), true, "and it says which pattern to use");
g.close();

/* ---- the instruments are prizes ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true})}});
await g.click('.tabs button[data-tab="gear"]');
const mapText = () => g.ev(`document.querySelector("#viewGear").textContent`);
const spoilers = t => ["FM-1", "MiniLab", "Space Melody", "Big Keys", "synth", "Two-Person", "computer", "GarageBand", "Eris", "Big Sound", "AUX IN"].filter(w => t.includes(w));
eq(await g.ev(`[gear.stage, [...document.querySelectorAll(".advcard")].map(c => c.dataset.adv), document.querySelectorAll(".wall .stk").length]`),
   [1, ["po", "robot", "beatin", "recbeat"], 5], "Christmas Day: only the drum machine's four adventures, four sticker spaces and a surprise");
eq(spoilers(await mapText()), [], "nothing on the map names an instrument still wrapped");
eq(await g.ev(`[!!document.querySelector(".present"), !!document.querySelector('[data-g="unwrap"]')]`), [true, false], "the present shows, not ready to unwrap");
await g.click('[data-g="grown"]');
eq(spoilers(await mapText()), [], "nor does the Grown-ups page");
await g.ev(`openMission("fm", 0)`);
eq(await g.ev(`[gscreen, gcur]`), ["map", null], "a wrapped instrument's adventure won't open");
g.close();

/* ---- the FM-1 drawn as it really is: two rows of pill buttons, not piano keys ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true, stage:3})}});
eq(await g.ev(`[FM1_LOW.length + FM1_HIGH.length, FM1_LOW[0], FM1_HIGH.at(-1)[0], FM1_HIGH.map(h => h[0] - 1).every(m => FM1_LOW.includes(m)),
  FM1_DOTS.every(m => !FM1_HIGH.some(h => h[0] === m + 1))]`), [27, 53, 78, true, true],
   "27 buttons, F to G: every top button sits just right of a bottom one, and the dots are where a piano has no black key");
const fmPic = await g.ev(`fm1Svg()`);
ok(["MASTER", "ALGORITHM", "OCT−", "OCT+", "KNOB4", "SEQ", "PLAY", "REC", "OP1", "OP4", "MONO", "POLY"].every(w => fmPic.includes(">" + w + "<")), "the drawing has the FM-1's real labels");
const ceg = await g.ev(`(() => { const d = document.createElement("div"); d.innerHTML = fm1KeysSvg({60:true, 64:true, 67:true}); return [...d.querySelectorAll("text")].filter(t => t.textContent.length === 1).map(t => t.textContent); })()`);
eq(ceg, ["C", "E", "G"], "C, E and G marked on the FM-1's own buttons");
await g.ev(`(studio.tab = "gear", renderTabs(), openMission("fm", 1))`);
eq(await g.ev(`[/OP4/.test(document.querySelector("#viewGear").textContent), /two black keys/.test(document.querySelector("#viewGear").textContent), document.querySelector("#viewGear .gpic svg").getAttribute("aria-label")]`),
   [true, false, "The FM-1's buttons, with C, E and G marked"], "Find C finds it by OP4, on a picture of the FM-1");
await g.ev(`openMission("space", 0)`);
const spLabel = await g.ev(`[...document.querySelectorAll("#viewGear .gpic svg")].map(e => e.getAttribute("aria-label")).find(l => /buttons for/.test(l))`);
await g.ev(`openMission("big", MISSIONS.big.findIndex(m => m.kind === "tune"))`);
const bigLabel = await g.ev(`[...document.querySelectorAll("#viewGear .gpic svg")].map(e => e.getAttribute("aria-label")).find(l => /keys for/.test(l))`);
ok(/^The FM-1's buttons for /.test(spLabel || "") && /^The MiniLab's keys for /.test(bigLabel || ""), "tunes on the FM-1 show its buttons; on the MiniLab, piano keys");
eq(await g.ev(`STAGES.find(s => s.gear === "FM-1").hint.includes("keys like a piano")`), false, "the FM-1's present no longer promises piano keys");
eq(quiet(g.errors), [], "no errors drawing the FM-1");
g.close();

/* ---- the PO-12 drawn as Teenage Engineering draws it: all 23 buttons ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true})}});
const poLabels = await g.ev(`(() => { const d = document.createElement("div"); d.innerHTML = po12Svg(null); return [...d.querySelectorAll("text")].map(t => t.textContent); })()`);
const poButtons = ["sound", "pattern", "bpm", ...Array.from({length:16}, (_, i) => String(i + 1)), "funct", "FX", "play", "write"];
eq(poButtons.filter(b => !poLabels.includes(b)), [], "the PO-12 drawing has all 23 buttons: sound, pattern, bpm, 1-16, funct, FX, play, write");
ok(poLabels.includes("A") && poLabels.includes("B") && poLabels.includes("screen"), "and knobs A and B, and the screen");
const named = await g.ev(`[...new Set(MISSIONS.po.flatMap(m => [...(m.kid || []), ...(m.steps || []), ...(m.grown || [])]).join(" ").match(/\\b(SOUND|PATTERN|BPM|FUNCT|FX|PLAY|WRITE)\\b/g) || [])]`);
ok(named.length >= 5 && named.every(w => poLabels.some(l => l.toLowerCase() === w.toLowerCase())), `every button Meet the PO-12 names is in its picture (${named.join(", ")})`);
const lit = await g.ev(`(() => { const d = document.createElement("div"); d.innerHTML = po12Svg("1000100010001000", "#E8505B"); return [...d.querySelectorAll("text")].filter(t => t.getAttribute("fill") === "#E8505B").map(t => t.textContent); })()`);
eq(lit, ["1", "5", "9", "13"], "keys to press are lit in the beat's colour");
g.close();

/* ---- the whole journey with Done alone, unwrapping as it goes ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true})}});
await g.click('.tabs button[data-tab="gear"]');
const total = await g.ev(`allMissions().length`);
const unwrapped = [];
for(let st = 1; st <= 4; st++){
  for(const a of await g.ev(`stageAdvs(${st}).map(a => a.id)`)){
    await g.click(`.advcard[data-adv="${a}"]`);
    const n = await g.ev(`MISSIONS["${a}"].length`);
    for(let k = 0; k < n; k++){
      if(await g.ev(`!!document.querySelector("#gShip")`)) await g.ev(`document.querySelector("#gShip").value = "Star Hopper"`);
      await g.click('#viewGear [data-g="done"]');
    }
  }
  if(st < 4){
    await g.click('[data-g="unwrap"]');
    const armed = await g.ev(`[gear.stage, document.querySelector('[data-g="unwrap"]').textContent]`);
    await g.click('[data-g="unwrap"]');
    unwrapped.push([armed, await g.ev(`[gear.stage, !!gear.unwrapped[${st + 1}], document.querySelectorAll(".advcard").length]`)]);
  }
}
eq(unwrapped, [[[1, "Tap again: it's unwrapped!"], [2, true, 5]], [[2, "Tap again: it's unwrapped!"], [3, true, 10]], [[3, "Tap again: it's unwrapped!"], [4, true, 11]]],
   "each stage's stickers make the present ready; a grown-up's two taps unwrap it, and its adventures appear");
eq(await g.ev(`[allMissions().filter(m => mDone(m.id)).length, ADV.every(a => advProgress(a).sticker), ADV.some(a => advProgress(a).gold), gscreen, !!document.querySelector(".present:not(.later)"), !!document.querySelector('[data-g="unwrap"]')]`),
   [total, true, false, "map", false, false], "every mission can be finished with Done: every sticker, none gold (Lark heard nothing), no more presents to unwrap");
/* the end of the gifts points at the computer, with nothing to unwrap */
eq(await g.ev(`[!!document.querySelector(".present.later.shown"), /You did every adventure/.test(document.querySelector(".present.later").textContent),
  /GarageBand/.test(document.querySelector(".present.later").textContent), document.querySelector(".wall .stk:last-child span").textContent]`),
   [true, true, true, "The computer: later"], "after the last adventure the map shows the computer and GarageBand, not ready to unwrap");
await g.click('[data-g="grown"]');
eq(await g.ev(`[...document.querySelectorAll("#viewGear .plate-head span:first-child")].map(e => e.textContent).filter(t => /next/.test(t))`),
   ["What comes next · the computer"], "and the Grown-ups page says what the computer stage could hold");
await g.ev(`(studio.tab = "mic", renderTabs())`);
ok(/All of them\. After that, the computer and GarageBand \(shown to the child/.test(await g.ev(`document.querySelector("#gStageMic").textContent`)), "Mic check says the computer isn't built yet");
eq(await g.ev(`gear.ship`), "Star Hopper", "the spaceship's name is kept");
const gsaved = JSON.parse(await g.ev(`localStorage.getItem("${GKEY}")`));
eq([gsaved.v, Object.keys(gsaved.m).length, gsaved.ship, gsaved.stage], [2, total, "Star Hopper", 4], "progress and the presents unwrapped are saved under lark:gear:v1 (the blob is v2)");
eq(quiet(g.errors), [], "no errors on the way");
g.close();
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify(gsaved)}});
eq(await g.ev(`[ADV.every(a => advProgress(a).sticker), document.querySelectorAll(".wall .stk").length, gear.stage]`), [true, 12, 4], "stickers survive a reload (eleven, and the computer's space), and v2 is not renumbered again");
g.close();
/* the grown-up's controls in Mic check */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true})}});
eq(await g.ev(`document.querySelector("#gStageMic").textContent`), "Unwrapped so far: PO-12. Next present: the speakers.", "Mic check says what's unwrapped and what's next");
await g.click("#gUnwrapMic");
eq(await g.ev(`[gear.stage, document.querySelector("#gStageMic").textContent, document.querySelector("#gWrapMic").disabled]`),
   [2, "Unwrapped so far: PO-12, speakers. Next present: the FM-1.", false], "Unwrap the next present now skips the stickers");
await g.click("#gWrapMic");
eq(await g.ev(`[gear.stage, document.querySelector("#gWrapMic").disabled, JSON.parse(localStorage.getItem("${GKEY}")).stage]`), [1, true, 1], "Wrap the last one up again, saved");
g.close();
/* the last present unwrapped but its adventures not done: a hint, and no name yet */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:2, show:true, stage:4})}});
await g.click('.tabs button[data-tab="gear"]');
eq(await g.ev(`[!!document.querySelector(".present.later"), !!document.querySelector(".present.later.shown"), document.querySelector(".wall .stk:last-child span").textContent,
  /computer|GarageBand/.test(document.querySelector("#viewGear").textContent), /One more surprise, one day/.test(document.querySelector(".present.later").textContent)]`),
   [true, false, "One day…", false, true], "with the big keys unwrapped, one more surprise is hinted at but not named");
await g.click('[data-g="grown"]');
eq(await g.ev(`/computer|GarageBand/.test(document.querySelector("#viewGear").textContent)`), false, "nor named on the Grown-ups page");
g.close();
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:2, show:true, stage:3})}});
await g.click('.tabs button[data-tab="gear"]');
eq(await g.ev(`[document.querySelectorAll(".present").length, laterHtml()]`), [1, ""], "before the last present, only the next instrument's present shows");
g.close();
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true, stage:9, unwrapped:{"2":5, "7":1, "3":"x"}, last:{adv:"bring", mi:1}})}});
eq(await g.ev(`[gear.stage, gear.unwrapped, gear.last]`), [4, {"2":5, "3":5}, {adv:"beatin", mi:0}], "a stage out of range is clamped; an old adventure name in Carry on is mapped");
g.close();

/* ---- the speakers are the second present (Mario, 19 Dec 2026) ---- */
/* saved before the speakers: v1's FM-1 (2) and MiniLab (3) move up one, and the speakers come with them */
for(const [old, want] of [[{stage:1}, [1, {}]], [{stage:2, unwrapped:{"2":111}}, [3, {"2":111, "3":111}]], [{stage:3, unwrapped:{"2":111, "3":222}}, [4, {"2":111, "3":111, "4":222}]]]){
  g = await boot(FILE, {storage: {[GKEY]: JSON.stringify(Object.assign({v:1, show:true}, old))}});
  eq(await g.ev(`[gear.stage, gear.unwrapped]`), want, `v1 stage ${old.stage} becomes stage ${want[0]}`);
  g.close();
}
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true, stage:2, unwrapped:{"2":111}, m:{"fm-c":{done:true}}})}});
await g.click('.tabs button[data-tab="gear"]');
eq(await g.ev(`[advOpen(advById("fm")), advOpen(advById("eris")), mDone("fm-c"), [...document.querySelectorAll(".advcard")].length]`), [true, true, true, 10],
   "a child who had the FM-1 keeps it and its progress, and finds the speakers' adventure open too");
await g.ev(`gSave(true)`);
eq(JSON.parse(await g.ev(`localStorage.getItem("${GKEY}")`)).v, 2, "and it saves as v2");
g.close();
/* the speakers' present, adventure and pictures */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:2, show:true, stage:1})}});
await g.ev(`(ADV.filter(a => a.stage === 1).forEach(a => MISSIONS[a.id].forEach(m => mrec(m.id).done = true)), studio.tab = "gear", renderTabs(), renderGear())`);
const ready = await g.ev(`document.querySelector(".present.ready").textContent`);
ok(/Something new for you\. It makes your drums big and loud/.test(ready) && !/speaker|Eris|instrument/i.test(ready), "the speakers' present: something new, big and loud, not named");
await g.click('[data-g="unwrap"]'); await g.click('[data-g="unwrap"]');
eq(await g.ev(`[gear.stage, [...document.querySelectorAll(".advcard")].map(c => c.dataset.adv).at(-1), MISSIONS.eris.map(m => m.id), gear.last]`),
   [2, "eris", ["sp-meet", "sp-plug", "sp-robot", "sp-right"], {adv:"eris", mi:0}], "unwrapped: Big Sound, four missions, and Carry on goes there");
await g.ev(`openMission("eris", 0)`);
const erisText = await g.ev(`document.querySelector("#viewGear .gpic").textContent`);
ok(["AUX IN", "on/off", "volume", "phones"].every(w => erisText.includes(w)), "Meet the speakers draws the switch, the knob, AUX IN and the headphone socket");
await g.ev(`openMission("eris", 1)`);
ok(/AUX IN/.test(await g.ev(`document.querySelector("#viewGear .gpic svg").getAttribute("aria-label")`)) && /right-hand hole/.test(await mapText()), "Plug in the PO-12: from its right-hand jack into AUX IN");
await g.ev(`openMission("eris", 2)`);
eq(await g.ev(`[MISSIONS.eris[2].kind, MISSIONS.eris[2].beat, /is still there/.test(document.querySelector("#viewGear").textContent), /Teach Lark your drums again/.test(document.querySelector("#viewGear").textContent), !!document.querySelector('#viewGear [data-g="listen"]')]`),
   ["beat", "strut", true, true, true], "Robot struts, BIG: the beat already in pattern 3, Lark listens, and a note to re-teach the drums through the speakers");
await g.ev(`(gscreen = "grown", renderGear())`);
const heads2 = await g.ev(`[...document.querySelectorAll("#viewGear .plate-head span:first-child")].map(e => e.textContent)`);
ok(heads2.includes("Setup B · the speakers") && !heads2.some(h => /Setup C|Setup D|firmware/.test(h)) && !/RCA/.test(await mapText()), "the Grown-ups page shows the speakers' setup, without the FM-1 yet");
g.close();
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:2, show:true, stage:1})}});
await g.click('.tabs button[data-tab="gear"]'); await g.click('[data-g="grown"]');
ok(!(await g.ev(`[...document.querySelectorAll("#viewGear .plate-head span:first-child")].map(e => e.textContent)`)).some(h => /Setup B/.test(h)), "on Christmas Day, before the speakers, no Setup B");
g.close();
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:2, show:true, stage:3})}});
await g.click('.tabs button[data-tab="gear"]'); await g.click('[data-g="grown"]');
ok(/FM-1 into the RCA inputs on the back/.test(await g.ev(`document.querySelector("#viewGear").textContent`)) && /RCA inputs/.test(await g.ev(`PIC.setupB(3)`)), "with the FM-1 out too, both play through the speakers: front and back");
await g.ev(`openMission("band", 0)`);
ok(/Both into the speakers \(Setup B\)/.test(await g.ev(`document.querySelector("#viewGear").textContent`)), "and the band plays through them");
eq(quiet(g.errors), [], "no errors with the speakers");
g.close();

/* ---- printed booklets: one per present, from the same missions (Mario, 19 Dec 2026) ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:2, show:true, stage:1})}});
const books = await g.ev(`STAGES.map(s => { const d = document.createElement("div"); d.innerHTML = bookletHtml(s.n); return {
  n:s.n, text:d.textContent, missions:d.querySelectorAll(".bkmission").length, titles:[...d.querySelectorAll(".bkmission h3")].map(e => e.textContent),
  stickers:d.querySelectorAll(".bkstickers i").length, controls:d.querySelectorAll("button, input, select, textarea").length,
  grown:[...d.querySelectorAll(".bkgrownpage .plate-head span:first-child")].map(e => e.textContent), end:d.querySelector(".bkend").textContent,
  want:stageAdvs(s.n).flatMap(a => MISSIONS[a.id].map(m => m.title)), advs:stageAdvs(s.n).length, others:ADV.filter(a => a.stage !== s.n).map(a => a.name) }; })`);
for(const b of books){
  eq([b.missions, b.titles, b.stickers, b.controls], [b.want.length, b.want, b.advs, 0], `booklet ${b.n}: every mission of its present, in order, a sticker circle per adventure, nothing to tap`);
  eq(b.others.filter(name => b.text.includes(name)), [], `booklet ${b.n}: no other present's adventures`);
}
const never = {1:["FM-1", "MiniLab", "Eris", "speakers", "AUX IN", "GarageBand", "computer"], 2:["FM-1", "MiniLab", "GarageBand", "computer"], 3:["MiniLab", "GarageBand", "computer"], 4:["GarageBand", "computer"]};
for(const b of books) eq(never[b.n].filter(w => b.text.includes(w)), [], `booklet ${b.n} names no present still to come`);
eq(books.map(b => [/A surprise is waiting/.test(b.end), /One more surprise, one day/.test(b.end)]), [[true, false], [true, false], [true, false], [false, true]], "each booklet ends on the next present's hint; the last on the one-day surprise");
ok(/drums big and loud/.test(books[0].end) && /plays melodies/.test(books[1].end) && /no voice of its own/.test(books[2].end), "the hints are the map's own");
eq(books.map(b => b.grown), [["Christmas morning", "Setup A · no wires", "Helping Lark hear"], ["Setup B · the speakers", "Helping Lark hear"],
  ["Setup A · no wires", "Setup B · the speakers", "Setup D · FM-1 through the PO-12", "FM-1 firmware"], ["Setup C · Big Keys: MiniLab 3 to FM-1"]],
   "each booklet's grown-up page carries the setups its present brings");
ok(/FM-1 into the RCA inputs/.test(books[2].text) && !/FM-1 into the RCA inputs/.test(books[1].text), "booklet 3's speaker setup adds the FM-1; booklet 2's doesn't");
ok(/On the iPad, with Lark/.test(books[0].text) && /Lark can listen on the iPad/.test(books[0].text) && /Its name:/.test(books[0].text) && /Our spaceship is called:/.test(books[2].text),
   "what needs Lark is marked, and names are written in by hand");
await g.ev(`window.print = () => { window.__printed = (window.__printed || 0) + 1; }`);
await g.ev(`(studio.tab = "mic", renderTabs())`);
await g.click('[data-bk="open"][data-n="2"]');
eq(await g.ev(`[document.body.classList.contains("gprinting"), bookOpen, /Booklet 2: The speakers/.test(document.querySelector("#gPrint .bkbar").textContent), document.querySelectorAll("#gPrint .bkpage").length]`),
   [true, 2, true, 4], "Mic check opens booklet 2 over Lark: cover, Big Sound, the surprise, the grown-ups' page");
await g.click('#gPrint [data-bk="print"]');
eq(await g.ev(`window.__printed`), 1, "Print opens the print window");
await g.click('#gPrint [data-bk="close"]');
eq(await g.ev(`[document.body.classList.contains("gprinting"), bookOpen, document.querySelector("#gPrint").innerHTML]`), [false, 0, ""], "Close puts Lark back");
/* the print-shop version: room to bind, her own beats or tunes, a back cover */
const shopBook = await g.ev(`[1, 3, 4].map(n => { const d = document.createElement("div"); d.innerHTML = bookletHtml(n, {shop:true, own:2}); const pages = [...d.querySelectorAll(".bkpage")];
  return [d.querySelectorAll(".bkown").length, pages.at(-1).classList.contains("bkback"), d.querySelector(".bkown h2").textContent, d.querySelectorAll(".bkown .bkownbeat").length,
    d.querySelectorAll("button, input").length, pages.at(-1).textContent.includes("Present " + n + " of 4")]; })`);
eq(shopBook, [[2, true, "My own beats", 6, 0, true], [2, true, "My own tunes", 4, 0, true], [2, true, "My own tunes", 4, 0, true]],
   "print-shop booklets: own-beats or own-tunes pages, and a back cover last");
eq(await g.ev(`(() => { const d = document.createElement("div"); d.innerHTML = bookletHtml(1); return [d.querySelectorAll(".bkown, .bkback").length]; })()`), [0], "the plain booklet has neither");
ok(!/#1B1D1E|FM1_PILL/.test(await g.ev(`fm1KeysSvg({}, {line:true})`)) && (await g.ev(`fm1KeysSvg({}, {line:true})`)).includes('fill="#FFFFFF" stroke="#0B1E2D"'), "the FM-1's buttons to colour in are outlines");
await g.ev(`document.querySelector("#gBookShop").checked = true`);
await g.click('[data-bk="open"][data-n="1"]');
eq(await g.ev(`[document.querySelector("#gPrint .booklet").classList.contains("shop"), document.querySelectorAll("#gPrint .bkown").length, document.querySelector("#gPrint .bkpage:last-child").classList.contains("bkback")]`),
   [true, 1, true], "ticking For a print shop in Mic check opens that version");
await g.click('#gPrint [data-bk="close"]');
eq(quiet(g.errors), [], "no errors making the booklets");
g.close();

/* ---- saved data ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true, m:{"rb-walk":{done:true, heard:"yes", tries:-4}, nope:{done:true}},
  kit:{kick:[1,2,3,4,5,6,7,8], snare:[1,2], hat:"x"}, ship:"S".repeat(99), songs:[{id:"a", name:"Moon", cover:44}, {name:"no id"}], future:{keep:1}})}});
eq(await g.ev(`[gear.m["rb-walk"], "nope" in gear.m, Object.keys(gear.kit), gear.ship.length, gear.songs.map(s => [s.id, s.cover]), gear.future]`),
   [{done:true, heard:false, gold:false, tries:0}, false, ["kick"], 24, [["a", 7]], {keep:1}],
   "saved gear data is cleaned on load: unknown missions dropped, bad fingerprints dropped, names cut, unknown fields kept");
g.close();
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:5, show:true, future:1})}});
eq(await g.ev(`gReadOnly`), true, "gear data from a newer build: read-only");
await g.ev(`(studio.tab = "gear", renderTabs(), openMission("po", 0))`);
await g.click('#viewGear [data-g="done"]');
eq(JSON.parse(await g.ev(`localStorage.getItem("${GKEY}")`)).v, 5, "and never written over");
g.close();
g = await boot(FILE, {storage: {[GKEY]: "{oops"}});
ok(quiet(g.errors).length === 0 && await g.ev(`gear.show === false && Object.keys(gear.m).length === 0`), "a broken gear blob falls back to a fresh start");
g.close();

/* ---- Gear: Lark's ear, on made-up recordings ----
   Lark's own drums through a small-speaker filter with a little room noise,
   started part-way through the pattern; FM-1-like notes from a two-operator
   FM voice. These need Web Audio's OfflineAudioContext, so they run only
   where it exists (the browser rig), not under jsdom. */
const FIXTURES = `
window.__gearRender = async function(drums, bpm, secs, o){
  o = o || {};
  const sr = 48000, oc = new OfflineAudioContext(1, Math.ceil(secs * sr), sr);
  const hp = oc.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = o.hp || 150;
  const pk = oc.createBiquadFilter(); pk.type = "peaking"; pk.frequency.value = 2000; pk.gain.value = 4;
  const lp = oc.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 9000;
  hp.connect(pk); pk.connect(lp); lp.connect(oc.destination);
  const g = oc.createGain(); g.gain.value = o.gain || 0.5; g.connect(hp);
  const sd = 15 / bpm, start = o.start == null ? 5 : o.start;
  for(let k = 0; 0.3 + k * sd < secs - 0.05; k++){
    const step = (k + start) % 16;
    for(const [id, p] of Object.entries(drums)) if(p[step] === "1") window.__ev("playDrum")(oc, g, id, 0.3 + k * sd);
  }
  const d = (await oc.startRendering()).getChannelData(0);
  let s = 777; for(let i = 0; i < d.length; i++){ s = (s * 16807) % 2147483647; d[i] += (s / 2147483647 - 0.5) * (o.noise || 0.004); }
  return d;
};
window.__fmRender = async function(notes, bpm, o){
  o = o || {};
  const sr = 48000, beat = 60 / bpm, total = 0.4 + notes.reduce((a, n) => a + n[1], 0) * beat + 0.8;
  const oc = new OfflineAudioContext(1, Math.ceil(total * sr), sr);
  let t = 0.4;
  for(const [m, b] of notes){
    const f = 440 * Math.pow(2, (m + (o.shift || 0) - 69) / 12), len = b * beat * 0.85;
    const car = oc.createOscillator(), mod = oc.createOscillator(), mg = oc.createGain(), env = oc.createGain();
    car.frequency.value = f; mod.frequency.value = f * (o.ratio || 1);
    mg.gain.setValueAtTime(f * (o.index || 2.5), t); mg.gain.exponentialRampToValueAtTime(f * 0.4, t + len);
    mod.connect(mg); mg.connect(car.frequency);
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.4, t + 0.01);
    env.gain.setValueAtTime(0.4, t + len * 0.6); env.gain.exponentialRampToValueAtTime(0.0005, t + len);
    car.connect(env); env.connect(oc.destination);
    car.start(t); mod.start(t); car.stop(t + len + 0.02); mod.stop(t + len + 0.02);
    t += b * beat;
  }
  const d = (await oc.startRendering()).getChannelData(0);
  let s = 99; for(let i = 0; i < d.length; i++){ s = (s * 16807) % 2147483647; d[i] += (s / 2147483647 - 0.5) * (o.noise || 0.003); }
  return d;
};`;
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true, stage:3})}, init: FIXTURES});
if(await g.ev(`typeof OfflineAudioContext === "function"`)){
  const ear = await g.ev(`(async () => {
    const out = {right:[], wrong:[], loud:[], teach:[], gold:[], same:[], tunes:[], wrongTunes:[], held:[]};
    for(const b of GBEATS) for(const bpm of [80, 120, 140]) for(const start of [0, 5, 11]){
      const pcm = await __gearRender(b.drums, bpm, 10, {start});
      const j = judgeBeat(b.drums, gearHits(pcm, 48000, {}), 10, {});
      if(!j.won || Math.abs(j.bpm - bpm) > 1) out.right.push([b.id, bpm, start, j.won, j.bpm]);
    }
    /* same rhythm, other drums (walk / boom cha, strut / dance) is the right
       rhythm; anything else is wrong */
    const sameRhythm = (a, b) => { const u = x => [...Array(16).keys()].map(k => Object.values(x.drums).some(p => p[k] === "1") ? 1 : 0).join(""); return u(a) === u(b); };
    for(const b of GBEATS) for(const c of GBEATS){
      if(b === c || sameRhythm(b, c)) continue;
      const pcm = await __gearRender(c.drums, 120, 10, {start:3});
      if(judgeBeat(b.drums, gearHits(pcm, 48000, {}), 10, {}).won) out.wrong.push(b.id + " played as " + c.id);
    }
    for(const [o, why] of [[{noise:0.012}, "noisy room"], [{gain:0.12}, "far away"], [{hp:300}, "a tinier speaker"]]){
      const b = gbeatById("strut"), pcm = await __gearRender(b.drums, 120, 10, o);
      if(!judgeBeat(b.drums, gearHits(pcm, 48000, {}), 10, {}).won) out.loud.push(why);
    }
    studio.tab = "gear"; renderTabs(); openMission("po", 3);
    for(const t of TEACH){
      const pcm = await __gearRender({[t.id]:"1000100010001000"}, 120, 5, {start:2});
      gearHeard({kind:"teach", mid:"po-teach", sub:t.id}, pcm, 48000);
      out.teach.push(!!gview.result.ok);
    }
    out.taughtDone = mDone("po-teach") && gear.m["po-teach"].heard;
    for(const b of GBEATS){ const pcm = await __gearRender(b.drums, 120, 10, {start:7}); const j = judgeBeat(b.drums, gearHits(pcm, 48000, gear.kit), 10, gear.kit); out.gold.push(j.won && j.gold); }
    for(const [want, play] of [["walk", "boomclap"], ["strut", "dance"]]){
      const pcm = await __gearRender(gbeatById(play).drums, 120, 10, {start:1});
      const j = judgeBeat(gbeatById(want).drums, gearHits(pcm, 48000, gear.kit), 10, gear.kit); out.same.push([j.won, j.gold]);
    }
    for(const id of ["seesaw", "rain", "rocket", "buns", "twinkle", "jacques", "joy"]) for(const shift of [0, 12, 2]){
      const t = tuneById(id), pcm = await __fmRender(t.notes, 96, {shift});
      const j = judgeGearTune(t, splitNotes(framesOf(pcm, 48000, 800), state.knobs).map(n => n.midi));
      if(!j.won || j.gold !== (shift % 12 === 0)) out.tunes.push([id, shift, j.won, j.gold]);
    }
    for(const [want, play] of [["rocket", "cuckoo"], ["twinkle", "macdonald"], ["seesaw", "hello"], ["buns", "three"]]){
      const pcm = await __fmRender(tuneById(play).notes, 96, {});
      if(judgeGearTune(tuneById(want), splitNotes(framesOf(pcm, 48000, 800), state.knobs).map(n => n.midi)).won) out.wrongTunes.push(want + " played as " + play);
    }
    for(const [m, index, ratio] of [[60, 2.5, 1], [60, 8, 3.5], [62, 2.5, 1]]){
      const j = judgeHeld(framesOf(await __fmRender([[m, 4]], 120, {index, ratio}), 48000, 800)); out.held.push([j.clear, j.pc]);
    }
    const hiss = new Float32Array(48000 * 3); for(let i = 0; i < hiss.length; i++) hiss[i] = Math.sin(i * 12.9898) * 0.002;
    out.hiss = judgeHeld(framesOf(hiss, 48000, 800)).heard;
    /* a whole round through the screen: a made-up recording handed to Lark */
    openMission("robot", 0);
    gearHeard({kind:"beat", mid:"rb-walk"}, await __gearRender(gbeatById("walk").drums, 120, 10, {}), 48000);
    out.screen = [!!document.querySelector("#viewGear .gheard.yes"), mDone("rb-walk"), gear.m["rb-walk"].heard, gear.m["rb-walk"].gold,
      document.querySelector('#viewGear [data-g="done"]').textContent];
    return out;
  })()`);
  eq(ear.right, [], "every robot beat is heard right at 80, 120 and 140 bpm, from any starting point, at the right tempo");
  eq(ear.wrong, [], "a different rhythm never passes for the beat");
  eq(ear.loud, [], "a noisy room, a PO-12 far away, and a tinny speaker are still heard");
  eq([ear.teach, ear.taughtDone], [[true, true, true, true], true], "Teach Lark your drums learns kick, snare, hi-hat and clap, and the mission is won by ear");
  eq(ear.gold, [true, true, true, true, true, true], "with the drums taught, every robot beat played right is gold");
  eq(ear.same, [[true, false], [true, false]], "the same rhythm on other drums is right, but not gold");
  eq(ear.tunes, [], "FM-1 tunes from Learn are heard in any key; gold on the same keys in any octave");
  eq(ear.wrongTunes, [], "a different tune never passes");
  eq([ear.held, ear.hiss], [[[true, 0], [true, 0], [true, 2]], false], "a held FM-1 note: clear, and which note; hiss is not a note");
  eq(ear.screen, [true, true, true, true, "Next ▶"], "a beat Lark hears right shows on screen, counts as heard (gold: the drums are taught), and Done becomes Next");
  eq(quiet(g.errors), [], "no errors while Lark listens");
}
g.close();
/* through the Listen button and the mic (the rig's browser has a made-up mic
   that beeps): it listens, shows a level, and "That's it" ends it with a verdict */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true})}});
if(await g.ev(`!!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof AudioWorkletNode === "function"`)){
  await g.ev(`(studio.tab = "gear", renderTabs(), openMission("robot", 0))`);
  await g.click('#viewGear [data-g="listen"]');
  await g.ev(`new Promise(r => setTimeout(r, 1500))`);
  eq(await g.ev(`[!!grec, mic.on, !!document.querySelector("#gLvl"), !!document.querySelector('#viewGear [data-g="stoplisten"]')]`), [true, true, true, true],
     "Lark, listen: the mic is on, with a level bar and a That's it button");
  await g.click('#viewGear [data-g="stoplisten"]');
  eq(await g.ev(`[!!grec, mic.on, !!(gview.result && gview.result.verdict), gear.m["rb-walk"].tries]`), [false, false, true, 1], "That's it: the mic goes off and Lark says what it heard");
  await g.ev(`openMission("po", 3)`);
  await g.click('#viewGear [data-g="teach"][data-sub="kick"]');
  await g.ev(`new Promise(r => setTimeout(r, 800))`);
  await g.ev(`openMission("po", 0)`);
  eq(await g.ev(`[!!grec, mic.on]`), [false, false], "leaving a mission while Lark listens lets go of the mic");
  eq(quiet(g.errors), [], "no errors through the Listen button");
}
g.close();

/* ---- Gear part 3: the band, recording, and writing it down ---- */
g = await boot(FILE, {storage: {[GKEY]: JSON.stringify({v:1, show:true, stage:3})}, init: FIXTURES});
await g.ev(`(studio.tab = "gear", renderTabs(), openMission("band", 1))`);
await g.click('#viewGear [data-g="bandbpm"][data-t="80"]');
await g.click('#viewGear [data-g="bandnow"]');
eq(await g.ev(`[gband.phase, gband.bpm, document.querySelector("#gBandSec").textContent, document.querySelectorAll("#gBandDots i").length]`), ["play", 80, "Intro", 4],
   "the band: Start now counts at the chosen tempo, from the Intro, with four beat dots");
await g.ev(`(gband.t0 = ctx.currentTime - 4.5 * 3, bandFollow())`);
eq(await g.ev(`[document.querySelector("#gBandSec").textContent, document.querySelector("#gBandBars").textContent, document.querySelector("#viewGear .secrow .now").dataset.sec]`),
   ["Space", "bar 1 of 8", "space"], "after four bars at 80 the conductor says Space, bar 1 of 8");
await g.ev(`(gband.t0 = ctx.currentTime - 18.2 * 3, bandFollow())`);
eq(await g.ev(`[gband.phase, mDone("band-play"), !!document.querySelector('#viewGear [data-g="done"]')]`), ["done", true, true], "after 18 bars the song ends and the mission is done");
await g.ev(`openMission("band", 2)`);
await g.click('#viewGear [data-g="bandgo"]');
eq(await g.ev(`gband && gband.phase`), "wait", "Start: Lark waits to hear the drums");
await g.ev(`(bandTick({db:-70}), [1,2,3,4,5,6,7,8,9].forEach(() => bandTick({db:-68})), bandTick({db:-30}))`);
eq(await g.ev(`gband.phase`), "play", "a loud first drum over the quiet starts the count");
await g.ev(`openMission("po", 0)`);
eq(await g.ev(`gband`), null, "leaving the mission stops the conductor");
if(await g.ev(`typeof OfflineAudioContext === "function"`)){
  const p3 = await g.ev(`(async () => {
    const out = {};
    const u = x => [...Array(16).keys()].map(k => Object.values(x).some(p => (typeof p === "string" ? p[k] === "1" : p[k])) ? 1 : 0).join("");
    out.untaught = [];
    for(const b of GBEATS) for(const bpm of [80, 120, 140]){
      const pcm = await __gearRender(b.drums, bpm, 10, {start:9}), tr = transcribeBeat(gearHits(pcm, 48000, {}), 10, {});
      if(!tr || u(tr.rows) !== u(b.drums) || Math.abs(tr.bpm - bpm) > 1) out.untaught.push([b.id, bpm, tr && Math.round(tr.bpm)]);
    }
    studio.tab = "gear"; renderTabs(); openMission("po", 3);
    for(const t of TEACH) gearHeard({kind:"teach", mid:"po-teach", sub:t.id}, await __gearRender({[t.id]:"1000100010001000"}, 120, 5, {start:2}), 48000);
    out.taught = [];
    for(const b of GBEATS){
      const pcm = await __gearRender(b.drums, 120, 10, {start:9}), tr = transcribeBeat(gearHits(pcm, 48000, gear.kit), 10, gear.kit);
      /* every drum in its place; a hi-hat under a snare can't be heard, so it may be missing */
      const ok = tr && Object.entries(b.drums).every(([id, p]) => [...p].every((c, k) => (tr.rows[id] && tr.rows[id][k] ? "1" : "0") === c ||
        (id === "hat" && c === "1" && b.drums.snare && b.drums.snare[k] === "1"))) && Object.keys(tr.rows).every(id => b.drums[id]);
      if(!ok) out.taught.push([b.id, tr && Object.fromEntries(Object.entries(tr.rows).map(([k, v]) => [k, v.join("")]))]);
    }
    /* through the screen: the beat, then a tune on top of it, then Undo */
    const n0 = studio.beats.length;
    openMission("beatin", 0);
    gearHeard({kind:"bringbeat", mid:"bring-beat"}, await __gearRender(gbeatById("boomclap").drums, 120, 10, {start:3}), 48000);
    const b1 = beat();
    out.beat = [studio.beats.length - n0, b1.name, b1.tempo, b1.parts[0].drums.kick.join(""), b1.parts[0].drums.snare.join(""), gear.bring.beat === b1.id, mDone("bring-beat") && gear.m["bring-beat"].heard];
    openMission("tunein", 0);
    gearHeard({kind:"bringtune", mid:"bring-tune"}, await __fmRender(tuneById("rocket").notes, 96, {}), 48000);
    const b2 = beat(), mel = b2.parts[0].melody.filter(c => c.length).map(c => c[0]);
    out.tune = [b2.id === b1.id, studio.beats.length - n0, mel.length, mel.every((m, i) => !i || m > mel[i - 1]), b2.scale, b2.parts[0].drums.kick.join("") === b1.parts[0].drums.kick.join("")];
    undo();
    out.undo = beat().parts[0].melody.every(c => !c.length);
    gearHeard({kind:"bringbeat", mid:"bring-beat"}, new Float32Array(48000 * 3), 48000);
    out.silent = [!!gview.result.won, studio.beats.length - n0];
    /* recording: made-up music, trimmed, named, kept, played, deleted */
    openMission("recband", 0);
    const music = await __fmRender(tuneById("twinkle").notes, 96, {});
    const pad = new Float32Array(48000 * 2 + music.length); pad.set(music, 48000);
    gearHeard({kind:"record", mid:"rec-song"}, pad, 48000);
    const playing = tuneById("twinkle").notes.reduce((a, n) => a + n[1], 0) * 60 / 96;
    out.pending = [!!gPending, Math.abs(gPending.secs - playing) < 0.8, !!document.querySelector("#gSongName")];
    document.querySelector("#gSongName").value = "Moon Rock";
    await keepPending();
    await new Promise(r => setTimeout(r, 300));
    out.kept = [gear.songs.length, gear.songs[0].name, mDone("rec-band") && !mDone("rec-song"), !!document.querySelector('#viewGear [data-g="songplay"]')];
    const rec = await gdbDo("readonly", st => st.get(gear.songs[0].id));
    out.stored = [rec.data instanceof Int16Array, rec.data.length === Math.round(gPending ? 0 : gear.songs[0].secs * 48000) || rec.data.length > 48000];
    const id = gear.songs[0].id;
    document.querySelector('#viewGear [data-g="songdel"]').dispatchEvent(new MouseEvent("click", {bubbles:true}));
    out.askFirst = [gear.songs.length, document.querySelector('#viewGear [data-g="songdel"]').textContent];
    document.querySelector('#viewGear [data-g="songdel"]').dispatchEvent(new MouseEvent("click", {bubbles:true}));
    await new Promise(r => setTimeout(r, 200));
    out.deleted = [gear.songs.length, !(await gdbDo("readonly", st => st.get(id)))];
    out.take = !!gLastTake && gLastTake.name.endsWith(".wav") && !!document.querySelector('#viewGear [data-g="sendtake"]') === false;
    return out;
  })()`);
  eq(p3.untaught, [], "Lark writes down every robot beat's rhythm at 80, 120 and 140 bpm, untaught");
  eq(p3.taught, [], "with the drums taught, every drum goes in its row (a hi-hat under a snare may be missed)");
  eq(p3.beat, [1, "PO-12 beat", 120, "1000000010000000", "0000100000001000", true, true], "Bring it into Lark: the beat becomes a new Studio beat, at its tempo, by ear");
  eq(p3.tune, [true, 1, 4, true, 7, true], "the tune goes into the same beat's melody lane (Rocket: four notes going up), the drums untouched");
  eq(p3.undo, true, "and Undo in the Studio takes the tune out again");
  eq(p3.silent, [false, 1], "a silent recording writes nothing");
  eq(p3.pending, [true, true, true], "a recording is trimmed to the music and waits for a name");
  eq(p3.kept, [1, "Moon Rock", true, true], "Keep it: the song is on the shelf, named, and the mission is done");
  eq(p3.stored[0], true, "the sound is kept in IndexedDB as 16-bit samples");
  eq(p3.askFirst, [1, "Tap again to delete"], "Delete asks first");
  eq(p3.deleted, [0, true], "and the second tap deletes the song and its sound");
}
eq(quiet(g.errors), [], "no errors in the band, recording or writing down");
g.close();

/* ---- no double-tap zoom where Lark plays (Fixes to try, 9 Dec 2026) ----
   Safari zoomed on a quick double tap on the keys despite touch-action, so the
   surfaces that play on pointerdown cancel the end of the touch; buttons beside
   them must still get their clicks. */
g = await boot(FILE);
{
  const tz = sel => g.ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if(!el) return "missing"; const e = new Event("touchend", {bubbles:true, cancelable:true}); el.dispatchEvent(e); return e.defaultPrevented; })()`);
  eq(await tz("#kbd .key"), true, "a touch ending on a Studio key can't start a double-tap zoom");
  eq(await tz("#lnKbd .key"), true, "nor on a Learn key");
  eq(await tz("#pads .padhit"), true, "nor on a hum pad");
  eq(await tz("#pads [data-padrec]"), false, "a pad's Record button still gets its click");
  await g.ev(`(() => { const v = document.querySelector("#viewLearn"); for(const a of ["rtap", "zz"]){ const b = document.createElement("button"); b.dataset.act = a; b.id = "tz-" + a; v.appendChild(b); } })()`);
  eq(await tz("#tz-rtap"), true, "nor on the TAP pad");
  eq(await tz("#tz-zz"), false, "other Learn buttons still get their clicks");
}
g.close();

/* ---- the shell ---- */
const sw = fs.readFileSync(path.join(DIR, "sw.js"), "utf8");
const pre = [...sw.matchAll(/"\.?\/?(icons\/[^"]+\.png)"/g)].map(x => x[1]);
ok(pre.length === 36 && pre.every(f => fs.existsSync(path.join(DIR, f))), `sw.js precaches 36 icons and launch screens, all present (${pre.length})`);
ok(/const VERSION = "v\d+"/.test(sw) && /lark-shell-/.test(sw), "the shell cache is versioned and named for Lark");
const man = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.webmanifest"), "utf8"));
eq([man.start_url, man.scope, man.id], ["./", "./", "./"], "manifest paths are relative");
const html = fs.readFileSync(FILE, "utf8");
ok(!/(src|href)="\//.test(html), "no root-relative paths in the page");
ok(!/location\.hash|history\.(push|replace)State/.test(html), "the page never changes its URL (home-screen WebKit re-asks for the mic on every navigation)");
ok(/echoCancellation:false/.test(html) && /noiseSuppression:false/.test(html) && /autoGainControl:false/.test(html), "the mic is asked for with its call processing off");
ok(/play-and-record/.test(html) && /setSession\("playback"\)/.test(html), "the audio session is switched for capture and back");
ok(!/fonts\.googleapis|<script src=/.test(html), "no third-party fonts or scripts");
ok(/navigator\.audioSession\.type = type/.test(html) && /setSession\("playback"\)/.test(html), "playback asks for the playback audio session, so the silent switch doesn't mute it");
ok(/wakeLock/.test(html), "the screen stays on while a beat plays");

/* ---------- zoom lock and orientation (shared checks, see zoomlock.mjs) ---------- */
{
  const z = await boot(FILE);
  await checkZoomLock(z, path.dirname(FILE), {ok, eq});
  z.close();
}

process.exit(report("lark") ? 0 : 1);
