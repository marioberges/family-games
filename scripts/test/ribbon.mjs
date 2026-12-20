import { boot, ok, eq, report } from "./harness.mjs";
import { checkZoomLock } from "./zoomlock.mjs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

/* Every call to the page is awaited, so this suite runs under the jsdom rig and
   under a browser-backed one alike (as zoomlock.mjs does). */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..", "..");
const GAME = path.join(ROOT, "games", "ribbon");
const FILE = path.join(GAME, "index.html");
const KEY = "ribbon:state:v1";
const HTML = fs.readFileSync(FILE, "utf8");
const NOTES = fs.readFileSync(path.join(ROOT, "notes", "ribbon-sources.md"), "utf8");
const SW = fs.readFileSync(path.join(GAME, "sw.js"), "utf8");
const MAN = JSON.parse(fs.readFileSync(path.join(GAME, "manifest.webmanifest"), "utf8"));
const CATALOG = fs.readFileSync(path.join(ROOT, "templates", "catalog.html"), "utf8");

const text = async (g, sel) => g.ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ""`);
const has = async (g, sel) => g.ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const setField = async (g, sel, value, type = "change") => g.ev(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if(!el) throw new Error("no field " + ${JSON.stringify(sel)});
  if(el.type === "checkbox") el.checked = ${JSON.stringify(value)}; else el.value = ${JSON.stringify(value)};
  el.dispatchEvent(new Event(${JSON.stringify(type)}, {bubbles:true}));
})()`);
/* A made-up week that exercises every rule (no real schedule lives in the repo):
   a single practice, a morning practice, two practices that share a stretch,
   two that don't, a weekend practice, and empty days. */
const TEST_WEEK = {
  mon:[{id:"t1", act:"swim", start:"16:00", end:"18:00"}],
  tue:[{id:"t2", act:"dry", start:"06:30", end:"07:30"}, {id:"t3", act:"bball", start:"16:00", end:"17:30"}, {id:"t4", act:"swim", start:"18:00", end:"20:00"}],
  wed:[],
  thu:[{id:"t5", act:"bball", start:"16:00", end:"17:00"}, {id:"t6", act:"swim", start:"18:30", end:"19:30"}],
  fri:[{id:"t7", act:"turns", start:"15:00", end:"16:00"}],
  sat:[{id:"t8", act:"swim", start:"08:00", end:"10:00"}],
  sun:[]
};
const TEST_STATE = JSON.stringify({v:1, week:TEST_WEEK, days:{}, seq:10});
const brief = d => `planDay(${JSON.stringify(d)}).map(i => i.type === "practice" ? "P " + i.name + " " + i.at : "S " + i.key + " " + i.at)`;

/* ---- boot ---- */
let g = await boot(FILE);
ok(g.errors.length === 0, "boots without error: " + g.errors.join(" | "));
ok(await has(g, ".brand") && await has(g, ".tl"), "Today renders: brand and the day's plan");
await checkZoomLock(g, GAME, { ok, eq });
ok(await g.ev(`DAYS.every(d => state.week[d].length === 0)`), "the usual week starts empty: real times are typed in on the iPad, never shipped");
eq(await g.ev(`state.acts.map(a => a.name)`), ["Swim", "Basketball", "Dry land", "Starts and turns"], "a starting list of activities is there to edit");
ok(await has(g, ".setup"), "first launch invites setting up the week");
await g.click('.setup [data-act="tab"][data-to="settings"]');
eq(await g.ev(`[view.s, document.querySelectorAll(".entry").length]`), ["settings", 0], "Set up my week opens Settings, with no practices yet");
await g.click('[data-act="addentry"][data-day="mon"]');
eq(await g.ev(`[state.week.mon.length, state.week.mon[0].start, state.week.mon[0].end]`), [1, "16:00", "17:00"], "+ Add puts in a practice to edit");
await g.click('[data-act="tab"][data-to="today"]');
ok(!(await has(g, ".setup")), "once there's a practice, the invitation goes away");
g.close();
g = await boot(FILE, { storage: { [KEY]: TEST_STATE } });
ok(g.errors.length === 0, "boots with a saved week: " + g.errors.join(" | "));

/* ---- the stretches: sourced, held 10–30 s, nothing that pulls on a swimmer's shoulder joint ---- */
ok(await g.ev(`Object.values(STRETCHES).every(s => s.name && s.how && s.hold > 0 && typeof s.sides === "boolean" && s.src.length && s.src.every(k => SOURCES[k]))`),
   "every stretch has a name, how-to, hold, and a source");
const urls = await g.ev(`Object.values(SOURCES)`);
ok(urls.length > 0 && urls.every(u => NOTES.includes(u)), "every source link is recorded in notes/ribbon-sources.md");
ok(await g.ev(`Object.entries(STRETCHES).filter(([k]) => k !== "warmup").every(([, s]) => s.hold >= 10 && s.hold <= 30)`),
   "every hold is 10–30 seconds (the warm-up is the only longer step)");
eq(await g.ev(`ORDER.slice().sort()`), await g.ev(`Object.keys(STRETCHES).sort()`), "every stretch has a place in ORDER, once");
ok(await g.ev(`Object.values(KINDS).every(k => k.label && k.short && k.ids.length && k.ids.every(id => STRETCHES[id])) && MORNING.every(id => STRETCHES[id])`),
   "every stretch set names real stretches");
eq(await g.ev(`MORNING[0]`), "warmup", "the morning stretch starts with a warm-up: no static stretching on cold muscles");
ok(await g.ev(`!Object.values(KINDS).some(k => k.ids.includes("warmup"))`), "after practice there's no warm-up step: muscles are warm already");
ok(await g.ev(`!Object.values(STRETCHES).some(s => /cross-body|(arm|pull)[^.]* across|elbow overhead|overhead tricep/i.test(s.name + " " + s.how))`),
   "no stretch pulls the arm across the chest or the elbow overhead");
ok(/cross-body|across the chest/i.test(NOTES) && /Left out on purpose/.test(NOTES), "the notes say which shoulder stretches were left out, and why");

/* ---- the plan, on the made-up week (21–27 Dec 2026 is Mon–Sun) ---- */
eq(await g.ev(brief("2026-12-21")), ["S morning 07:00", "P Swim 16:00", "S after-18:00 18:15"],
   "one afternoon practice: a morning stretch and a stretch after");
eq(await g.ev(brief("2026-12-22")), ["P Dry land 06:30", "S after-07:30 07:45", "P Basketball 16:00", "P Swim 18:00", "S after-20:00 20:15"],
   "a morning practice means no morning stretch; two practices 30 minutes apart share one stretch");
eq(await g.ev(brief("2026-12-23")), ["S morning 07:00"], "an empty school day: just the morning stretch");
eq(await g.ev(brief("2026-12-24")), ["S morning 07:00", "P Basketball 16:00", "S after-17:00 17:15", "P Swim 18:30", "S after-19:30 19:45"],
   "practices 90 minutes apart each get their own stretch");
eq(await g.ev(brief("2026-12-25")), ["S morning 07:00", "P Starts and turns 15:00", "S after-16:00 16:15"], "a whole-body activity");
eq(await g.ev(brief("2026-12-26")), ["P Swim 08:00", "S after-10:00 10:15"], "a weekend morning practice: no morning stretch");
eq(await g.ev(brief("2026-12-27")), ["S morning 09:00"], "an empty weekend day: a later morning stretch");
eq(await g.ev(`planDay("2026-12-21").find(i => i.key === "after-18:00").ids`), ["latreach", "doorway", "uppertrap"], "after swimming: chest, back and neck");
eq(await g.ev(`planDay("2026-12-22").find(i => i.key === "after-20:00").ids`),
   ["latreach", "doorway", "uppertrap", "calf", "hamstring", "quad", "hipflexor", "pigeon"], "basketball then swim: legs and upper body, in order, no repeats");
eq(await g.ev(`planDay("2026-12-22").find(i => i.key === "after-20:00").label`), "Stretch: legs and hips + chest, back and neck", "the combined stretch says what it covers");
ok(await g.ev(`minutesOf(MORNING) >= 5 && minutesOf(MORNING) <= 12`), "the morning stretch is about 5–12 minutes");

/* ---- Today, on a fixed day ---- */
await g.ev(`go({s:"today", d:"2026-12-22"})`);
eq(await g.ev(`document.querySelectorAll(".slot").length`), 5, "Tuesday shows five slots");
ok(/Tuesday/.test(await text(g, ".daynav")) && /December 22/.test(await text(g, ".daynav")), "the day and date are shown");
ok(/Next stretch/.test(await g.ev(`document.body.textContent`)) && /Doorway chest stretch/.test(await g.ev(`document.body.textContent`)), "the next stretch and its list are shown");
await g.click('[data-act="day"][data-n="1"]');
ok(/Wednesday/.test(await text(g, ".daynav")), "the arrow steps to the next day");
await g.click('[data-act="day"][data-n="-1"]');

await g.click('[data-act="did"][data-key="after-07:30"]');
ok(await g.ev(`!!state.days["2026-12-22"].done["after-07:30"]`), "I did it marks a stretch done");
ok(await has(g, '[data-act="undo"][data-key="after-07:30"]'), "...and it shows as done");
await g.click('[data-act="undo"][data-key="after-07:30"]');
ok(await g.ev(`!state.days["2026-12-22"].done["after-07:30"]`), "...and can be undone");

/* ---- a stretch session, on a clock the test moves ---- */
await g.ev(`window.__t = 1e12; clock = () => window.__t`);
await g.click('[data-act="start"][data-key="after-20:00"]');
eq(await g.ev(`view.s`), "stretch", "Start opens the session");
eq(await g.ev(`sess.steps.length`), 16, "eight stretches, each side: sixteen holds");
eq(await text(g, ".sess h2"), "Child's pose reach", "it starts with the first stretch");
eq(await text(g, ".sess .side"), "Left side", "...on the left side");
eq(await g.ev(`sess.phase`), "ready", "nothing runs until Start is tapped");
await g.click('[data-act="run"]');
eq(await g.ev(`sess.phase`), "hold", "Start begins the hold");
eq(await g.ev(`window.__t += 29000; tick(); [sess.i, sess.phase]`), [0, "hold"], "still holding at 29 seconds");
eq(await g.ev(`window.__t += 1000; tick(); [sess.i, sess.phase]`), [1, "switch"], "at 30 seconds: switch");
eq(await g.ev(`window.__t += 5000; tick(); [sess.i, sess.phase, document.querySelector(".side").textContent]`), [1, "hold", "Right side"],
   "after 5 seconds the other side starts by itself");
await g.click('[data-act="pause"]');
eq(await g.ev(`window.__t += 60000; tick(); [sess.i, sess.phase]`), [1, "paused"], "Pause stops the clock");
await g.click('[data-act="run"]');
eq(await g.ev(`sess.phase`), "hold", "...and Keep going resumes it");
await g.click('[data-act="skip"]');
eq(await g.ev(`sess.i`), 2, "Skip moves on");
eq(await g.ev(`window.__t += 1e7; tick(); sess.finished`), true, "the session runs to the end on its own");
ok(await g.ev(`!!state.days["2026-12-22"].done["after-20:00"]`), "a finished session marks the stretch done");
ok(/That counts/.test(await text(g, ".sess")), "the finish screen says it counts");
await g.click('[data-act="tab"][data-to="today"]');
ok(await has(g, '[data-act="undo"][data-key="after-20:00"]'), "Today shows it done");
eq(await g.ev(`tickTimer`), 0, "no timer left running after the session");

/* a session stopped halfway leaves nothing behind */
await g.click('[data-act="start"][data-key="after-07:30"]');
await g.click('[data-act="run"]');
await g.click('[data-act="tab"][data-to="today"]');
eq(await g.ev(`[tickTimer, sess, !!state.days["2026-12-22"].done["after-07:30"]]`), [0, null, false], "Stop for now leaves no timer and no done mark");

/* ---- the log, after a practice ---- */
await g.click('[data-act="log"][data-id="t4"]');
eq(await g.ev(`view.s`), "log", "Log it opens the log");
eq(await text(g, "section.card h2"), "How was swim?", "the log names the practice");
await g.click('[data-act="feel"][data-v="Tired"]');
await setField(g, "#feelNote", "Legs heavy after the game", "input");
await setField(g, "#hardest", "The 200 kick set", "input");
await setField(g, "#how", "Good turns", "input");
await setField(g, "#effort", "80", "input");
eq(await text(g, "#pct"), "80%", "the effort number follows the slider");
await g.click('[data-act="feel"][data-v="Tired"]');
await g.click('[data-act="feel"][data-v="Tired"]');
eq(await g.ev(`document.querySelector("#hardest").value`), "The 200 kick set", "tapping a feeling doesn't lose what was typed");
await g.click('[data-act="savelog"]');
eq(await g.ev(`(({name, start, end, feel, feelNote, hardest, how, effort}) => ({name, start, end, feel, feelNote, hardest, how, effort}))(state.days["2026-12-22"].logs.t4)`),
   {name:"Swim", start:"18:00", end:"20:00", feel:"Tired", feelNote:"Legs heavy after the game", hardest:"The 200 kick set", how:"Good turns", effort:80},
   "the log saves everything written, with the practice's name and times");
eq(await g.ev(`view.s`), "today", "saving goes back to Today");
ok(/80% effort/.test(await text(g, ".tl")), "Today shows the effort logged");
await g.click('[data-act="log"][data-id="t4"]');
eq(await g.ev(`[document.querySelector('[data-v="Tired"]').getAttribute("aria-pressed"), document.querySelector("#effort").value]`), ["true", "80"],
   "opening it again shows what was saved");
await g.click('[data-act="tab"][data-to="today"]');
await g.click('[data-act="log"][data-id="t3"]');
ok(/Swim/.test(await text(g, ".hist")) && /80%/.test(await text(g, ".hist")), "the log shows the last sessions");
await g.click('[data-act="tab"][data-to="today"]');

/* ---- it all survives a relaunch ---- */
const saved = await g.ev(`localStorage.getItem(KEY)`);
ok(saved && JSON.parse(saved).v === 2, "saved under ribbon:state:v1 (the key never changes) with data version 2");
g.close();
g = await boot(FILE, { storage: { [KEY]: saved } });
ok(g.errors.length === 0, "boots from saved data: " + g.errors.join(" | "));
eq(await g.ev(`[state.days["2026-12-22"].logs.t4.effort, !!state.days["2026-12-22"].done["after-20:00"]]`), [80, true], "the log and the done stretch are still there");

/* ---- Settings: everything about the week can change ---- */
await g.ev(`go({s:"settings"})`);
eq(await g.ev(`document.querySelectorAll(".entry").length`), 8, "the eight usual practices are listed");
await setField(g, 'input[data-set="estart"][data-id="t4"]', "18:30");
eq(await g.ev(`state.week.tue.find(e => e.id === "t4").start`), "18:30", "a start time can change");
ok((await g.ev(brief("2026-12-22"))).includes("P Swim 18:30"), "...and the plan follows it");
/* the iPad's time wheel sends change while it is still turning: a repaint then
   swaps the field out from under the picker and closes it (seen 19 Dec 2026) */
for(const sel of ['input[data-set="estart"][data-id="t4"]', 'input[data-set="eend"][data-id="t4"]', "#mw", "#me",
                  'select[data-set="eact"][data-id="t4"]', 'select[data-set="actkind"][data-id="swim"]', 'input[data-set="sound"]']){
  const same = await g.ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    el.dispatchEvent(new Event("change", {bubbles:true}));
    el.dispatchEvent(new Event("change", {bubbles:true}));
    return document.contains(el);
  })()`);
  ok(same, "a change keeps the same field on screen, so a picker stays open: " + sel);
}
await setField(g, 'input[data-set="estart"][data-id="t4"]', "21:00");
eq(await g.ev(`state.week.tue.find(e => e.id === "t4").end`), "20:00", "while the wheel turns, a start past the end is left alone");
await setField(g, 'input[data-set="estart"][data-id="t4"]', "21:00", "focusout");
eq(await g.ev(`[state.week.tue.find(e => e.id === "t4").end, document.querySelector('input[data-set="eend"][data-id="t4"]').value]`), ["22:00", "22:00"],
   "leaving the field pushes the end out an hour, on screen too");
await setField(g, 'input[data-set="eend"][data-id="t3"]', "15:30");
await setField(g, 'input[data-set="eend"][data-id="t3"]', "15:30", "focusout");
eq(await g.ev(`state.week.tue.find(e => e.id === "t3").start`), "14:30", "an end before the start pulls the start back an hour");
await setField(g, 'input[data-set="estart"][data-id="t3"]', "17:00");
await g.click('[data-act="tab"][data-to="today"]');
eq(await g.ev(`(e => [e.start, e.end])(state.week.tue.find(e => e.id === "t3"))`), ["17:00", "18:00"],
   "a field never left is put right on the way out of Settings");
await g.ev(`go({s:"settings"})`);
await setField(g, 'input[data-set="actname"][data-id="swim"]', "Swimming");
eq(await g.ev(`state.acts.find(a => a.id === "swim").name`), "Swimming", "an activity can be renamed");
ok(await g.ev(`[...document.querySelectorAll('select[data-set="eact"] option[value="swim"]')].every(o => o.textContent === "Swimming")`),
   "...and the week shows the new name without a repaint");
await setField(g, 'select[data-set="actkind"][data-id="bball"]', "whole");
eq(await g.ev(`state.acts.find(a => a.id === "bball").kind`), "whole", "which stretches follow an activity can change");
await g.click('[data-act="addact"]');
eq(await g.ev(`[state.acts.length, state.acts[4].name, state.acts[4].kind]`), [5, "New activity", "whole"], "a new sport can be added");
await setField(g, 'input[data-set="actname"][data-id="' + await g.ev(`state.acts[4].id`) + '"]', "Volleyball");
await g.click('[data-act="addentry"][data-day="wed"]');
eq(await g.ev(`state.week.wed.length`), 1, "a practice can be added to a free day");
await setField(g, 'select[data-set="eact"][data-day="wed"]', await g.ev(`state.acts[4].id`));
eq(await g.ev(brief("2026-12-23")), ["S morning 07:00", "P Volleyball 16:00", "S after-17:00 17:15"], "the new sport shows up in the plan, with a stretch after");
await g.ev(`window.confirm = () => true`);
await g.click('[data-act="delact"][data-id="dry"]');
eq(await g.ev(`[state.acts.some(a => a.id === "dry"), state.week.tue.some(e => e.act === "dry")]`), [false, false],
   "removing an activity takes it out of the week too");
await g.ev(`window.confirm = () => false`);
await g.click('[data-act="delact"][data-id="bball"]');
ok(await g.ev(`state.acts.some(a => a.id === "bball")`), "...but only after a yes");
await g.click('[data-act="delentry"][data-day="wed"]');
eq(await g.ev(`state.week.wed.length`), 0, "a practice can be removed");
await setField(g, "#mw", "06:45");
eq(await g.ev(`planDay("2026-12-25").find(i => i.key === "morning").at`), "06:45", "the morning stretch time can change");
await setField(g, 'input[data-set="sound"]', false);
eq(await g.ev(`state.prefs.sound`), false, "the beep can be turned off");
const after = JSON.parse(await g.ev(`localStorage.getItem(KEY)`));
eq([after.acts.length, after.prefs.morningWeekday], [4, "06:45"], "settings are saved");
g.close();

/* ---- newer or broken data ---- */
const newer = JSON.stringify({v: 3, acts: [{id:"swim", name:"Swim", kind:"upper"}], week: {}, days: {}, future: {x: 1}});
g = await boot(FILE, { storage: { [KEY]: newer } });
ok(g.errors.length === 0, "boots on newer data");
eq(await g.ev(`readOnly`), true, "newer data runs read-only");
ok(await has(g, ".ro"), "...and says so");
eq(await g.ev(`save(); localStorage.getItem(KEY)`), newer, "...and never writes over it");
g.close();
g = await boot(FILE, { storage: { [KEY]: "{not json" } });
ok(g.errors.length === 0 && await has(g, ".tl"), "boots on unreadable data, with the usual week");
g.close();
g = await boot(FILE, { storage: { [KEY]: JSON.stringify({v:1, acts:[{id:"x"}, null, {id:"swim", name:"Swim", kind:"upper"}], week:{mon:[{id:"a", act:"swim", start:"9", end:"10"}, {id:"b", act:"swim", start:"09:00", end:"10:00"}]}, days:[]}) } });
ok(g.errors.length === 0, "boots on half-broken data");
eq(await g.ev(`[state.acts.length, state.week.mon.length, Array.isArray(state.days)]`), [1, 1, false], "bad activities and practices are dropped, good ones kept");
g.close();

/* ---- the PWA files ---- */
eq([MAN.id, MAN.start_url, MAN.scope], ["./", "./", "./"], "manifest paths are relative");
eq(MAN.background_color, "#FFF1F5", "manifest background matches the app's ground");
ok(/const VERSION = "v\d+"/.test(SW), "the service worker has a VERSION");
const shell = [...SW.matchAll(/"(\.\/[^"]*)"/g)].map(m => m[1]).filter(f => f !== "./" && f !== "./index.html");
const splash = [...SW.matchAll(/"(icons\/splash\/[^"]+)"/g)].map(m => m[1]);
ok(shell.every(f => fs.existsSync(path.join(GAME, f))), "everything the worker precaches exists");
ok(splash.length === 28 && splash.every(f => fs.existsSync(path.join(GAME, f)) && HTML.includes(`href="${f}"`)), "all 28 launch screens exist and are linked");
ok(shell.every(f => f.startsWith("./")) && !/["'`]\/[^/*]/.test(SW), "no absolute paths in the worker");
const dev = (CATALOG.match(/<!--DEV-->[\s\S]*?<!--\/DEV-->/g) || []).join("");
const main = (CATALOG.match(/<!--MAIN-->[\s\S]*?<!--\/MAIN-->/g) || []).join("");
ok(/\{\{BASE\}\}ribbon\//.test(dev) && !/ribbon\//.test(main), "Ribbon is listed under In development, not the catalog");


/* ================= Rounds 2–4: the week, workouts, progress, calendar, backups ================= */

/* ---- Round 1 data, exactly as Round 1 saved it, comes through ---- */
const ROUND1 = JSON.stringify({v:1, acts:[{id:"swim", name:"Swim", kind:"upper"}, {id:"bball", name:"Basketball", kind:"legs"},
  {id:"dry", name:"Dry land", kind:"whole"}, {id:"turns", name:"Starts and turns", kind:"whole"}],
  week:TEST_WEEK, prefs:{morningWeekday:"07:00", morningWeekend:"09:00", sound:true},
  days:{"2026-12-15":{done:{"after-18:00":"2026-12-15T23:20:00.000Z"}, logs:{t1:{name:"Swim", start:"16:00", end:"18:00", feel:"Good", feelNote:"", hardest:"Kick set", how:"Fine", effort:70, at:"x"}}}},
  seq:12});
g = await boot(FILE, { storage: { [KEY]: ROUND1 } });
ok(g.errors.length === 0, "boots on Round 1 data: " + g.errors.join(" | "));
eq(await g.ev(`[state.v, state.days["2026-12-15"].logs.t1.effort, !!state.days["2026-12-15"].done["after-18:00"], state.week.tue.length, state.seq]`),
   [2, 70, true, 3, 12], "Round 1's log, done stretches, week and ids all come through the migration");
eq(await g.ev(`state.acts.map(a => [a.id, a.strength])`), [["swim", false], ["bball", false], ["dry", true], ["turns", false]], "dry land is marked as a strength day");
eq(await g.ev(`[typeof state.dates, Array.isArray(state.workouts), Array.isArray(state.goals.swim), Array.isArray(state.goals.tests), state.prefs.hwMin, state.prefs.extraPerWeek]`),
   ["object", true, true, true, 0, 2], "the new parts start empty; homework is off until it's set");
eq(await g.ev(brief("2026-12-22")), ["P Dry land 06:30", "S after-07:30 07:45", "P Basketball 16:00", "P Swim 18:00", "S after-20:00 20:15"], "the plan is the same as in Round 1");
eq(await g.ev(`save(); JSON.parse(localStorage.getItem(KEY)).v`), 2, "saving writes data version 2 under the same key");
g.close();

/* ---- the new content is sourced and inside the teen guidelines ---- */
g = await boot(FILE, { storage: { [KEY]: TEST_STATE } });
await g.ev(`window.__t = new Date(2026, 11, 21, 8, 0).getTime(); clock = () => window.__t; go({s:"today", d:todayKey()})`);
ok(await g.ev(`Object.values(EXERCISES).every(x => x.name && x.how && (x.mode === "reps" || x.mode === "secs") && x.src.length && x.src.every(k => SOURCES[k]))`),
   "every starter exercise has a how-to and a source");
ok(await g.ev(`Object.values(TIPS).every(t => t.text && SOURCES[t.src] && SOURCE_NAMES[t.src])`), "every tip names a source that's in the notes");
ok(await g.ev(`TEST_STARTERS.every(t => t.src.every(k => SOURCES[k]) && EXERCISES[t.from])`), "every starter strength test is sourced");
ok(await g.ev(`STARTERS.every(w => w.items.every(i => EXERCISES[i.ex] && i.sets >= 1 && i.sets <= 2 && (EXERCISES[i.ex].mode === "secs" ? i.secs > 0 : i.reps >= 8 && i.reps <= 15)))`),
   "starter workouts use 1–2 sets of 8–15 reps (the CSEP range for teens)");
ok(await g.ev(`STARTERS.filter(w => !w.light).length >= 2 && STARTERS.some(w => w.light)`), "there are strength starters and an easy one");
eq(await g.ev(`workoutSteps(STARTERS[0]).length`), 16, "Core strength: 2 planks, 2 side planks and 2 sets each of dead bugs and bird dogs on each side, 2 bridges");
eq(await g.ev(`workoutSteps(RECOVERY).map(s => s.name).slice(0, 2)`), ["Easy movement", "Massage sore muscles"], "a recovery day is easy movement, then massage, then stretches");

/* ---- the week: this week only, without touching the usual week ---- */
await g.click('[data-act="tab"][data-to="week"]');
eq(await g.ev(`[view.s, view.ws]`), ["week", "2026-12-21"], "the Week tab opens on this week (it starts on Monday)");
eq(await g.ev(`document.querySelectorAll(".wday").length`), 7, "seven days");
await g.click('[data-act="wpractice"][data-d="2026-12-22"][data-id="t4"]');
ok(await has(g, ".sheet #sh-start"), "tapping a practice opens a sheet to change it");
const same = await g.ev(`(() => { const el = document.querySelector("#sh-start"); el.value = "18:30"; el.dispatchEvent(new Event("change", {bubbles:true})); el.dispatchEvent(new Event("input", {bubbles:true})); return document.contains(el); })()`);
ok(same, "a sheet's time field is never repainted while its picker is open");
await setField(g, "#sh-end", "20:30", "input");
await g.click('[data-act="savepractice"]');
eq(await g.ev(`[state.dates["2026-12-22"].moved.t4, state.week.tue.find(e => e.id === "t4").start]`), [{start:"18:30", end:"20:30"}, "18:00"],
   "the change is for that date only; the usual week is untouched");
ok((await g.ev(brief("2026-12-22"))).includes("P Swim 18:30") && (await g.ev(brief("2026-12-29"))).includes("P Swim 18:00"), "...this Tuesday moves, next Tuesday doesn't");
await g.click('[data-act="wpractice"][data-d="2026-12-21"][data-id="t1"]');
await g.click('[data-act="skipentry"]');
eq(await g.ev(brief("2026-12-21")), ["S morning 07:00"], "a practice can be skipped for one week");
await g.click('[data-act="wpractice"][data-d="2026-12-22"][data-id="t4"]');
await g.click('[data-act="resetentry"]');
ok((await g.ev(brief("2026-12-22"))).includes("P Swim 18:00"), "...and put back to usual");

/* meets and games */
await g.click('[data-act="additem"][data-d="2026-12-26"]');
await g.click('[data-act="addkind"][data-v="meet"]');
await setField(g, "#sh-name", "Winter meet, finals", "input");
await setField(g, "#sh-start", "11:00", "input");
await setField(g, "#sh-end", "15:00", "input");
await g.click('[data-act="saveadd"]');
eq(await g.ev(`planDay("2026-12-26").filter(i => i.type === "meet").map(i => [i.name, i.at, i.end, i.kind])`), [["Winter meet, finals", "11:00", "15:00", "upper"]],
   "a meet goes on its day, and gets a swim stretch after");
ok(await g.ev(`planDay("2026-12-26").some(i => i.type === "stretch" && i.key === "after-15:00")`), "...a stretch after the meet");
ok((await g.ev(`dayTips("2026-12-25", planDay("2026-12-25"))`)).includes("before"), "the day before a meet gets the keep-it-light tip");
await g.click('[data-act="additem"][data-d="2026-12-24"]');
await g.click('[data-act="addkind"][data-v="game"]');
await setField(g, "#sh-start", "19:30", "input");
await setField(g, "#sh-end", "21:00", "input");
await setField(g, "#sh-one", "Box out on every rebound", "input");
await g.click('[data-act="saveadd"]');
eq(await g.ev(`planDay("2026-12-24").find(i => i.type === "game").one`), "Box out on every rebound", "a game carries one thing to work on");

/* recovery days */
await setField(g, 'input[data-act="recovery"][data-d="2026-12-27"]', true);
eq(await g.ev(brief("2026-12-27")), ["S recovery 09:00"], "a recovery day replaces the morning stretch with the recovery routine");
ok((await g.ev(`dayTips("2026-12-27", planDay("2026-12-27"))`)).includes("rest"), "a recovery day shows the recovery tip");
ok(/Recovery day/.test(await text(g, ".week")), "the week shows it");

/* suggestions: Ribbon proposes, the player keeps, moves or drops */
const sug = await g.ev(`suggestWeek("2026-12-21")`);
eq(sug.length, 2, "two workouts suggested this week (the default)");
const strong = await g.ev(`["2026-12-20","2026-12-21","2026-12-22","2026-12-23","2026-12-24","2026-12-25","2026-12-26","2026-12-27","2026-12-28"].filter(d => strengthDay(d, planDay(d)))`);
for(const x of sug){
  const near = [x.d, (await g.ev(`shift(${JSON.stringify(x.d)}, -1)`)), (await g.ev(`shift(${JSON.stringify(x.d)}, 1)`))].some(d => strong.includes(d));
  const rules = await g.ev(`[peekDate(${JSON.stringify(x.d)}).recovery, competing(shift(${JSON.stringify(x.d)}, 1)) || competing(${JSON.stringify(x.d)})]`);
  ok(x.light || (!near && !rules[0] && !rules[1]), `a hard suggestion is never next to a strength day, on a recovery day, or on/before competing: ${x.d} ${x.name}`);
  ok(await g.ev(`(() => { const s = mins(${JSON.stringify(x.at)}), e = s + workoutMinutes(workoutOf(${JSON.stringify(x.wid)}));
       return planDay(${JSON.stringify(x.d)}).every(i => { const a = mins(i.at), b = a + lengthOf(i); return b <= s || a >= e; }); })()`),
     "a suggestion fits in free time: " + x.d + " " + x.at);
}
ok(!sug.some(x => x.d === "2026-12-27" && x.wid === "s-easy"), "a recovery day doesn't get the recovery routine suggested twice");
await g.ev(`state.workouts.push({id:"wl", name:"Mobility", light:true, goals:[], items:[{ex:"walk", sets:1, secs:300, reps:0}], stretch:[]})`);
ok((await g.ev(`suggestWeek("2026-12-21")`)).some(x => x.d === "2026-12-27" && x.wid === "wl"), "an easy workout of the player's own can land on a recovery day");
await g.ev(`state.workouts = []`);
ok(await has(g, ".wb.sugg"), "suggestions show on the week, dashed");
await g.click(`[data-act="drop"][data-key="${sug[0].key}"]`);
ok(!(await g.ev(`suggestWeek("2026-12-21")`)).some(x => x.key === sug[0].key), "Not now drops a suggestion and it doesn't come back");
const keepKey = (await g.ev(`suggestWeek("2026-12-21")`))[0].key;
await g.click(`[data-act="keep"][data-key="${keepKey}"]`);
const kept = await g.ev(`Object.entries(state.dates).flatMap(([d, r]) => r.planned.map(p => [d, p.wid]))`);
eq(kept.length, 1, "Keep puts it on the plan");
ok(await g.ev(`planDay(${JSON.stringify(kept[0][0])}).some(i => i.type === "workout")`), "...and it shows on that day");

/* tips, each where it applies */
await g.ev(`dateRec("2026-12-23").planned.push({id:"pz1", wid:"s-core", at:"10:00"}); save()`);
ok((await g.ev(`dayTips("2026-12-23", planDay("2026-12-23"))`)).includes("b2b"), "strength the day after dry land: the back-to-back tip");
await g.ev(`dateRec("2026-12-27").planned.push({id:"pz2", wid:"s-legs", at:"15:00"}); save()`);
ok((await g.ev(`dayTips("2026-12-27", planDay("2026-12-27"))`)).includes("restHard"), "a hard workout on a recovery day: the recovery tip says so");
await g.ev(`dateRec("2026-12-25").planned.push({id:"pz3", wid:"s-core", at:"10:00"}); save()`);
ok((await g.ev(`dayTips("2026-12-25", planDay("2026-12-25"))`)).includes("beforeHard"), "a hard workout the day before a meet: the taper tip");
await g.ev(`["2026-12-21","2026-12-24"].forEach((d, i) => dateRec(d).planned.push({id:"pm" + i, wid:"s-core", at:"10:00"})); save()`);
ok((await g.ev(`weekTips("2026-12-21")`)).includes("many"), "more than 3 strength days: the 2-or-3 tip");
await g.ev(`render()`);
ok(/2 or 3 days a week/.test(await text(g, ".week")) || /2 or 3 is the usual/.test(await g.ev(`document.body.textContent`)), "tips show on the week with their words");
ok(/Canadian Society for Exercise Physiology/.test(await g.ev(`document.body.textContent`)), "...and name their source");
await g.ev(`for(const d of ["2026-12-21","2026-12-23","2026-12-24","2026-12-25","2026-12-26","2026-12-27"]) dateRec(d).planned = []; dateRec("2026-12-27").recovery = false; save()`);
await g.ev(`dateRec("2026-12-23").extras.push({id:"xw", type:"practice", act:"swim", start:"16:00", end:"17:00"}); dateRec("2026-12-27").extras.push({id:"xs", type:"practice", act:"swim", start:"10:00", end:"11:00"}); dateRec("2026-12-21").skip = []; save()`);
ok((await g.ev(`weekTips("2026-12-21")`)).includes("noday"), "training all seven days: the one-day-off tip");

/* ---- homework ---- */
await g.ev(`go({s:"settings"})`);
await g.click('[data-act="pref"][data-set="hwMin"][data-v="60"]');
eq(await g.ev(`planDay("2026-12-22").filter(i => i.type === "hw").map(i => [i.at, i.end])`), [["15:00", "16:00"]], "Ribbon picks: the first free hour after school");
ok(await g.ev(`["2026-12-21", "2026-12-28"].flatMap(ws => suggestWeek(ws)).every(x => { const s = mins(x.at), e = s + workoutMinutes(workoutOf(x.wid));
     return planDay(x.d).every(i => { const a = mins(i.at), b = a + lengthOf(i); return b <= s || a >= e; }); })`) && await g.ev(`suggestWeek("2026-12-28").length > 0`),
   "suggestions never overlap homework");
await g.click('[data-act="pref"][data-set="hwWhen"][data-v="practice"]');
ok(await g.ev(`(h => h && mins(h.at) >= mins("20:15"))(planDay("2026-12-22").find(i => i.type === "hw"))`), "After practice: after the last stretch");
await g.click('[data-act="pref"][data-set="hwWhen"][data-v="set"]');
await setField(g, "#hwat", "16:30");
eq(await g.ev(`planDay("2026-12-21").find(i => i.type === "hw").at`), "16:30", "At a set time");
await g.click('[data-act="schoolday"][data-v="mon"]');
ok(!(await g.ev(`planDay("2026-12-21").some(i => i.type === "hw")`)), "no homework on a day that isn't a school day");
ok(!(await g.ev(`planDay("2026-12-26").some(i => i.type === "hw")`)), "...or at the weekend");
await g.click('[data-act="pref"][data-set="hwMin"][data-v="0"]');
await g.click('[data-act="schoolday"][data-v="mon"]');

/* ---- workouts: build one, link it to a goal, do it, log it ---- */
await g.click('[data-act="tab"][data-to="progress"]');
await g.click('[data-act="addtest"]');
await g.click('[data-act="teststarter"][data-i="0"]');
eq(await g.ev(`state.goals.tests.map(t => [t.name, t.unit, t.every])`), [["Plank hold", "s", 3]], "a starter strength test, every 3 weeks");
await g.click('[data-act="tab"][data-to="workouts"]');
eq(await g.ev(`document.querySelectorAll(".wcard").length`), 3, "the three starters are listed");
await g.click('[data-act="neww"]');
eq(await g.ev(`view.s`), "wedit", "+ Build a workout opens the builder");
await setField(g, "#wname", "Core and balance", "input");
await g.click('[data-act="wadd"]');
eq(await g.ev(`document.querySelector("#wname").value`), "Core and balance", "adding an exercise keeps what was typed");
await setField(g, '.wex[data-i="1"]', "deadbug");
await setField(g, '.wsets[data-i="1"]', "2", "input");
await setField(g, '.wamt[data-i="1"]', "12", "input");
await g.click('[data-act="newex"]');
await setField(g, "#sh-xname", "Bosu squat", "input");
await g.click('[data-act="saveex"]');
eq(await g.ev(`[state.exercises.length, wdraft.items.length]`), [1, 3], "a new exercise of the player's own is saved and added");
await g.click(`[data-act="wgoal"][data-id="${await g.ev(`state.goals.tests[0].id`)}"]`);
await g.click('[data-act="savew"]');
const w0 = await g.ev(`state.workouts[0]`);
eq([w0.name, w0.light, w0.items.length, w0.items[1].ex, w0.items[1].reps, w0.goals.length], ["Core and balance", false, 3, "deadbug", 12, 1], "the workout is saved, linked to the plank test");
await g.click(`[data-act="copyw"][data-id="s-legs"]`);
eq(await g.ev(`wdraft.name`), "Legs and hips (mine)", "a starter can be copied and changed");
await g.click('[data-act="tab"][data-to="workouts"]');
ok((await g.ev(`suggestWeek("2026-12-28")`)).every(x => x.wid === w0.id || workoutOf(x.wid).light),
   "once there are workouts of the player's own, suggestions come from those");
await g.click(`[data-act="dow"][data-id="${w0.id}"]`);
eq(await g.ev(`[view.s, sess.kind, sess.steps.length, sess.steps[0].name]`), ["stretch", "workout", 2 + 4 + 2, "Plank"], "Start now runs the workout");
await g.click('[data-act="run"]');
eq(await g.ev(`window.__t += 30000; tick(); [sess.i, sess.phase]`), [1, "switch"], "a timed exercise counts down, then rest");
eq(await g.ev(`window.__t += 30000; tick(); [sess.i, sess.phase]`), [1, "hold"], "after 30 seconds' rest, the next set");
await g.ev(`window.__t += 31000; tick(); window.__t += 31000; tick()`);
eq(await g.ev(`[sess.phase, sess.steps[sess.i].reps]`), ["reps", 12], "a set of reps waits for Done");
eq(await g.ev(`window.__t += 600000; tick(); sess.phase`), "reps", "...however long it takes");
await g.click('[data-act="repsdone"]');
eq(await g.ev(`sess.phase`), "switch", "Done starts the rest");
await g.ev(`while(!sess.finished){ if(sess.phase === "reps") repsDone(); else { window.__t += 60000; tick(); } }`);
ok(await g.ev(`Object.keys(state.days[todayKey()].done).some(k => k.startsWith("w:"))`), "a finished workout is marked done");
await g.click('[data-act="logw"]');
eq(await text(g, "section.card h2"), "How was core and balance?", "the workout can be logged like a practice");
await setField(g, "#effort", "90", "input");
await g.click('[data-act="savelog"]');
ok(await g.ev(`Object.values(state.days[todayKey()].logs).some(l => l.name === "Core and balance" && l.effort === 90)`), "...and the log is saved");

/* ---- progress ---- */
eq(await g.ev(`[parseTime("1:10.25"), parseTime("29.5"), showTime(7025), showTime(2950), Number.isNaN(parseTime("abc"))]`), [7025, 2950, "1:10.25", "29.50", true], "swim times read and print right");
await g.click('[data-act="tab"][data-to="progress"]');
await g.click('[data-act="addswim"]');
await setField(g, "#sh-event", "100 back", "input");
await setField(g, "#sh-goal", "1:10.00", "input");
await setField(g, "#sh-time", "1:12.40", "input");
await g.click('[data-act="saveswim"]');
ok(/100 back/.test(await text(g, "table")) && /1:12\.40/.test(await text(g, "table")) && /2\.40 s/.test(await text(g, "table")), "goal times show best, goal and how far to go");
await g.click(`[data-act="swim"][data-id="${await g.ev(`state.goals.swim[0].id`)}"]`);
await setField(g, "#sh-time", "fast", "input");
await g.click('[data-act="saveswim"]');
eq(await g.ev(`state.goals.swim[0].times.length`), 1, "a time that isn't a time isn't saved");
await setField(g, "#sh-time", "1:09.90", "input");
await g.click('[data-act="saveswim"]');
ok(/Made it!/.test(await text(g, "table")), "a best under the goal says so");
await g.click(`[data-act="record"][data-id="${await g.ev(`state.goals.tests[0].id`)}"]`);
await setField(g, "#sh-v", "45", "input");
await g.click('[data-act="saverecord"]');
eq(await g.ev(`[state.goals.tests[0].results[0].v, nextTest(state.goals.tests[0])]`), [45, "2027-01-11"], "a result is saved, and the next test is 3 weeks on");
eq(await g.ev(`doneFor(state.goals.tests[0].id)`), 1, "the workout done toward the plank test is counted");
ok(await g.ev(`document.querySelectorAll(".bowrow svg").length > 0`), "sessions kept show as bows");
ok(await g.ev(`document.querySelectorAll(".bars i").length >= 1`), "effort over time is drawn");

/* ---- Round 4: exercise lists, the player's own stretches ---- */
await g.ev(`go({s:"settings"})`);
await g.click('[data-act="actex"][data-id="dry"]');
await setField(g, "#sh-lines", "Planks\nDead bugs\n\nSeated row", "input");
await g.click('[data-act="saveactex"]');
eq(await g.ev(`actOf("dry").exercises`), ["Planks", "Dead bugs", "Seated row"], "an activity keeps an editable list of exercises");
await g.ev(`go({s:"today", d:"2026-12-22"})`);
await g.click('[data-act="log"][data-id="t2"]');
await g.click('[data-act="did"][data-v="Dead bugs"]');
await g.click('[data-act="savelog"]');
eq(await g.ev(`state.days["2026-12-22"].logs.t2.did`), ["Dead bugs"], "the log can tick which ones were done");
await g.ev(`go({s:"settings"})`);
await g.click('[data-act="addstretch"]');
await setField(g, "#sh-sname", "Ankle circles", "input");
await setField(g, "#sh-show", "Circle each ankle slowly.", "input");
await g.ev(`document.querySelectorAll(".sh-after").forEach(c => c.checked = c.value === "legs")`);
await g.click('[data-act="savestretch"]');
const own = await g.ev(`state.stretches[0].id`);
ok(await g.ev(`planDay("2026-12-24").find(i => i.key === "after-17:00").ids.includes(${JSON.stringify(own)})`), "a stretch of the player's own joins the legs stretches");
ok(await g.ev(`stepsOf([${JSON.stringify(own)}]).length === 2`), "...on each side");

/* ---- the week as a calendar file ---- */
const ics = await g.ev(`weekIcs("2026-12-21")`);
const nItems = await g.ev(`weekDays("2026-12-21").reduce((n, d) => n + planDay(d).length, 0)`);
ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.trim().endsWith("END:VCALENDAR"), "a calendar file, with CRLF lines");
eq((ics.match(/BEGIN:VEVENT/g) || []).length, nItems, "one event for everything on the week's plan");
ok(/DTSTART:20261226T110000\r\n/.test(ics) && /SUMMARY:Winter meet\\, finals/.test(ics), "local times, and commas escaped");
ok(/BEGIN:VALARM[\s\S]*TRIGGER:-PT10M/.test(ics), "Ribbon's sessions get an alert 10 minutes before");
ok(/DESCRIPTION:One thing to work on: Box out on every rebound/.test(ics), "a game's one thing goes in its notes");
ok(!/Z\r\nDTEND|DTSTART:\d+T\d+Z/.test(ics), "times float in the iPad's own time zone");

/* ---- backup and restore ---- */
const bk = await g.ev(`backupText()`);
const bj = JSON.parse(bk);
eq([bj.app, bj.data.v, bj.data.goals.tests.length], ["ribbon", 2, 1], "a backup holds everything");
await g.ev(`window.confirm = () => true`);
await g.ev(`state.goals.tests = []; state.workouts = []; save()`);
eq(await g.ev(`restoreFrom(${JSON.stringify(bk)})`), "Restored", "a backup restores");
eq(await g.ev(`[state.goals.tests.length, state.workouts.length, JSON.parse(localStorage.getItem(KEY)).goals.tests.length]`), [1, 1, 1], "...everything comes back, and is saved");
eq(await g.ev(`restoreFrom("{}")`), "That file isn't a Ribbon backup.", "a file that isn't a backup is refused");
eq(await g.ev(`restoreFrom(JSON.stringify({app:"ribbon", data:{v:9}}))`), "That backup is from a newer Ribbon. Update Ribbon first.", "a newer backup is refused");
ok(/Save a backup/.test(await g.ev(`go({s:"settings"}); document.body.textContent`)), "Settings has the backup button");
ok(g.errors.length === 0, "no errors through all of it: " + g.errors.join(" | "));
g.close();

process.exit(report("ribbon") ? 0 : 1);
