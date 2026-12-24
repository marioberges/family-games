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
eq(await text(g, ".brand b"), "Sunday Ribbons", "it's called Sunday Ribbons");
ok(MAN.short_name === "Sunday Ribbons" && /<title>Sunday Ribbons/.test(HTML) && /apple-mobile-web-app-title" content="Sunday Ribbons"/.test(HTML), "...on the Home Screen and in the title too");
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
eq(await g.ev(brief("2026-12-21")), ["S morning 07:00", "P Swim 16:00", "S after-18:00 18:20"],
   "one afternoon practice: a morning stretch and a stretch after");
eq(await g.ev(brief("2026-12-22")), ["P Dry land 06:30", "S after-07:30 07:50", "P Basketball 16:00", "P Swim 18:00", "S after-20:00 20:20"],
   "a morning practice means no morning stretch; two practices 30 minutes apart share one stretch");
eq(await g.ev(brief("2026-12-23")), ["S morning 07:00"], "an empty school day: just the morning stretch");
eq(await g.ev(brief("2026-12-24")), ["S morning 07:00", "P Basketball 16:00", "S after-17:00 17:20", "P Swim 18:30", "S after-19:30 19:50"],
   "practices 90 minutes apart each get their own stretch");
eq(await g.ev(brief("2026-12-25")), ["S morning 07:00", "P Starts and turns 15:00", "S after-16:00 16:20"], "a whole-body activity");
eq(await g.ev(brief("2026-12-26")), ["P Swim 08:00", "S after-10:00 10:20"], "a weekend morning practice: no morning stretch");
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
ok(saved && JSON.parse(saved).v === 5, "saved under ribbon:state:v1 (the key never changes) with data version 5");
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
eq(await g.ev(brief("2026-12-23")), ["S morning 07:00", "P Volleyball 16:00", "S after-17:00 17:20"], "the new sport shows up in the plan, with a stretch after");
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
const newer = JSON.stringify({v: 6, acts: [{id:"swim", name:"Swim", kind:"upper"}], week: {}, days: {}, future: {x: 1}});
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
   [5, 70, true, 3, 12], "Round 1's log, done stretches, week and ids all come through the migration");
eq(await g.ev(`state.acts.map(a => [a.id, a.strength])`), [["swim", false], ["bball", false], ["dry", true], ["turns", false]], "dry land is marked as a strength day");
eq(await g.ev(`[typeof state.dates, Array.isArray(state.workouts), Array.isArray(state.goals.swim), Array.isArray(state.goals.tests), state.prefs.hwMin, state.prefs.extraPerWeek]`),
   ["object", true, true, true, 0, 2], "the new parts start empty; homework is off until it's set");
eq(await g.ev(brief("2026-12-22")), ["P Dry land 06:30", "S after-07:30 07:50", "P Basketball 16:00", "P Swim 18:00", "S after-20:00 20:20"], "the plan is the same as in Round 1");
eq(await g.ev(`save(); JSON.parse(localStorage.getItem(KEY)).v`), 5, "saving writes data version 5 under the same key");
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
const sugAll = await g.ev(`suggestWeek("2026-12-21")`), sug = sugAll.filter(x => !x.warm);
ok(sug.length >= 1 && sug.length <= 2, "up to two workouts suggested this week (the default); the day before the meet has the warmup instead");
ok(sugAll.some(x => x.warm && x.wid === "s-warmup"), "the day before a meet gets the 15-minute morning warmup");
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
ok(!(await g.ev(`suggestWeek("2026-12-21")`)).some(x => x.d === "2026-12-27"), "nothing is suggested on a recovery day, not even an easy workout (it can still be added by hand)");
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
eq(await g.ev(`planDay("2026-12-22").filter(i => i.type === "hw").map(i => [i.at, i.end])`), [["20:30", "21:30"]], "Ribbon picks the first free hour after school, around getting ready and driving (none before practice on this day)");
ok(await g.ev(`["2026-12-21", "2026-12-28"].flatMap(ws => suggestWeek(ws)).filter(x => !x.warm).every(x => { const s = mins(x.at), e = s + workoutMinutes(workoutOf(x.wid));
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
eq(await g.ev(`document.querySelectorAll(".wcard").length`), 4, "the four starters are listed (the morning warmup too)");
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
ok(!(await has(g, "#sh-time")), "the goal sheet holds only the event and the goal; meet times are kept apart");
await g.click('[data-act="saveswim"]');
await g.click('[data-act="addresult"]');
await setField(g, "#sh-meet", "Made-up winter meet", "input");
await setField(g, "#sh-event", "100 back", "input");
await setField(g, "#sh-time", "1:12.40", "input");
await g.click('[data-act="saveresult"]');
ok(await has(g, ".sheet #sh-event") && await g.ev(`document.querySelector("#sh-meet").value`) === "Made-up winter meet", "saving a meet time keeps the sheet open, meet name and all, for the next event");
await g.click('[data-act="closesheet"]');
ok(/100 back/.test(await text(g, "table")) && /1:12\.40/.test(await text(g, "table")) && /2\.40 s/.test(await text(g, "table")), "goal times show the goal, the best meet time and how far to go");
ok(/Meet results/.test(await text(g, "#app")) && /Made-up winter meet/.test(await text(g, "#app")), "the meet result is listed apart, under its meet");
await g.click('[data-act="addresult"]');
await setField(g, "#sh-event", "100 back", "input");
await setField(g, "#sh-time", "fast", "input");
await g.click('[data-act="saveresult"]');
eq(await g.ev(`state.meetTimes.length`), 1, "a time that isn't a time isn't saved");
await setField(g, "#sh-time", "1:09.90", "input");
await g.click('[data-act="saveresult"]');
await g.click('[data-act="closesheet"]');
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
eq((ics.match(/BEGIN:VEVENT/g) || []).length, nItems + 1, "one event for everything on the week's plan, and the Sunday reminder");
ok(/DTSTART:20261227T100000\r\nDTEND:20261227T102000\r\nSUMMARY:Plan next week in Sunday Ribbons[\s\S]*?TRIGGER:PT0M/.test(ics), "a reminder to plan next week, Sunday at 10 am, with an alert");
ok(/DTSTART:20261226T110000\r\n/.test(ics) && /SUMMARY:Winter meet\\, finals/.test(ics), "local times, and commas escaped");
ok(/BEGIN:VALARM[\s\S]*TRIGGER:-PT10M/.test(ics), "Ribbon's sessions get an alert 10 minutes before");
ok(/DESCRIPTION:One thing to work on: Box out on every rebound/.test(ics), "a game's one thing goes in its notes");
ok(!/Z\r\nDTEND|DTSTART:\d+T\d+Z/.test(ics), "times float in the iPad's own time zone");

/* ---- backup and restore ---- */
const bk = await g.ev(`backupText()`);
const bj = JSON.parse(bk);
eq([bj.app, bj.data.v, bj.data.goals.tests.length], ["ribbon", 5, 1], "a backup holds everything");
await g.ev(`window.confirm = () => true`);
await g.ev(`state.goals.tests = []; state.workouts = []; save()`);
eq(await g.ev(`restoreFrom(${JSON.stringify(bk)})`), "Restored", "a backup restores");
eq(await g.ev(`[state.goals.tests.length, state.workouts.length, JSON.parse(localStorage.getItem(KEY)).goals.tests.length]`), [1, 1, 1], "...everything comes back, and is saved");
eq(await g.ev(`restoreFrom("{}")`), "That file isn't a Sunday Ribbons backup.", "a file that isn't a backup is refused");
eq(await g.ev(`restoreFrom(JSON.stringify({app:"ribbon", data:{v:9}}))`), "That backup is from a newer Sunday Ribbons. Update the app first.", "a newer backup is refused");
ok(/Save a backup/.test(await g.ev(`go({s:"settings"}); document.body.textContent`)), "Settings has the backup button");
await setField(g, "#planat", "09:30");
ok(/DTSTART:20261227T093000\r\nDTEND:20261227T095000\r\nSUMMARY:Plan next week/.test(await g.ev(`weekIcs("2026-12-21")`)), "the Sunday reminder's time is a setting");
ok(await has(g, "#planat"), "...set without repainting the time picker away");
await setField(g, 'input[data-set="planOn"]', false);
ok(!/Plan next week/.test(await g.ev(`weekIcs("2026-12-21")`)), "...and it can be turned off");
ok(g.errors.length === 0, "no errors through all of it: " + g.errors.join(" | "));
g.close();


/* ================= School by the week, homework by the night, runs Ribbon plans ================= */

/* ---- Rounds 2–4 data, exactly as that build saved it, comes through ---- */
const ROUND24 = JSON.stringify({v:2, acts:[{id:"swim", name:"Swim", kind:"upper", strength:false, exercises:[]}, {id:"bball", name:"Basketball", kind:"legs", strength:false, exercises:[]},
  {id:"dry", name:"Dry land", kind:"whole", strength:true, exercises:["Planks"]}, {id:"turns", name:"Starts and turns", kind:"whole", strength:false, exercises:[]}],
  week:TEST_WEEK, prefs:{morningWeekday:"07:00", morningWeekend:"09:00", sound:true, hwMin:60, hwWhen:"pick", hwAt:"16:00", schoolEnd:"15:00",
    schoolDays:["mon", "tue", "wed", "thu", "fri"], extraPerWeek:0, lastBackup:""},
  days:{"2026-12-15":{done:{"w:p11":"2026-12-15T15:00:00.000Z"}, logs:{t1:{name:"Swim", start:"16:00", end:"18:00", feel:"Good", feelNote:"", hardest:"", how:"", effort:70, at:"x"}}}},
  dates:{"2026-12-15":{skip:[], moved:{}, extras:[], planned:[{id:"p11", wid:"s-core", at:"10:00"}], dropped:[], recovery:false},
         "2026-12-20":{skip:[], moved:{}, extras:[], planned:[], dropped:[], recovery:true}},
  workouts:[], exercises:[], stretches:[], goals:{swim:[{id:"g1", event:"100 back", goal:"1:10.00", times:[]}], tests:[]}, seq:20});
g = await boot(FILE, { storage: { [KEY]: ROUND24 } });
ok(g.errors.length === 0, "boots on Rounds 2–4 data: " + g.errors.join(" | "));
eq(await g.ev(`[state.v, state.dates["2026-12-15"].planned[0].wid, state.dates["2026-12-20"].recovery, state.days["2026-12-15"].logs.t1.effort, state.goals.swim[0].goal, state.seq]`),
   [5, "s-core", true, 70, "1:10.00", 20], "workouts, recovery days, logs and goals all come through");
eq(await g.ev(`[state.run.on, state.prefs.schoolOn, state.prefs.schoolStart, state.prefs.hwMin]`), [false, false, "08:00", 60], "runs and school blocks start off; homework is as it was");
await g.ev(`window.__t = new Date(2026, 11, 21, 8, 0).getTime(); clock = () => window.__t; go({s:"today", d:todayKey()})`);
eq(await g.ev(`planDay("2026-12-23").filter(i => i.type === "hw").map(i => [i.at, i.end])`), [["15:00", "16:00"]], "homework lands where it did before");
eq(await g.ev(`save(); JSON.parse(localStorage.getItem(KEY)).v`), 5, "and saves as data version 5, same key");

/* ---- school: a block in the day, off by the week ---- */
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, 'input[data-set="schoolOn"]', true);
await setField(g, "#schoolstart", "08:15");
await setField(g, "#schoolend", "15:15");
eq(await g.ev(`[state.prefs.schoolOn, state.prefs.schoolStart, state.prefs.schoolEnd]`), [true, "08:15", "15:15"], "school is turned on and its times set in Settings");
ok(await has(g, "#schoolstart"), "...and Settings isn't repainted under the time picker");
eq(await g.ev(`planDay("2026-12-23").filter(i => i.type === "school").map(i => [i.at, i.end])`), [["08:15", "15:15"]], "a school day shows school as a block");
eq(await g.ev(`planDay("2026-12-26").filter(i => i.type === "school").length`), 0, "...a weekend doesn't");
eq(await g.ev(`planDay("2026-12-23").find(i => i.type === "hw").at`), "15:15", "homework waits for school to end");
await g.click('[data-act="tab"][data-to="week"]');
eq(await g.ev(`document.querySelectorAll(".wb.school:not(.off)").length`), 5, "the week shows school Monday to Friday");
await setField(g, 'input[data-act="schoolweek"]', true);
eq(await g.ev(`weekDays("2026-12-21").map(d => planDay(d).some(i => i.type === "school"))`), [false, false, false, false, false, false, false], "No school this week takes school off the whole week");
ok(await g.ev(`weekDays("2026-12-21").every(d => !planDay(d).some(i => i.type === "hw"))`), "...and the homework with it");
ok(await g.ev(`planDay("2026-12-28").some(i => i.type === "school") && state.prefs.schoolDays.length === 5`), "...next week is untouched, and so are the usual school days");
eq(await g.ev(`freeWindow("2026-12-23")[0]`), 570, "with no school, a weekday is free from mid-morning");
ok(await g.ev(`document.querySelector('input[data-act="schoolweek"]').checked`), "the switch shows the week is off");
eq(await g.ev(`document.querySelectorAll(".wb.school").length`), 0, "...and the days don't each repeat it");
await setField(g, 'input[data-act="schoolweek"]', false);
ok(await g.ev(`weekDays("2026-12-21").slice(0, 5).every(d => planDay(d).some(i => i.type === "school"))`), "...and switching it back brings school back");
await g.click('[data-act="schoolsheet"][data-d="2026-12-22"]');
await setField(g, "#sh-end", "12:30", "input");
await g.click('[data-act="saveschool"]');
eq(await g.ev(`[planDay("2026-12-22").find(i => i.type === "school").end, planDay("2026-12-29").find(i => i.type === "school").end]`), ["12:30", "15:15"], "one day's school times change, that day only");
await g.click('[data-act="schoolsheet"][data-d="2026-12-24"]');
await g.click('[data-act="schooloff"]');
ok(!(await g.ev(`planDay("2026-12-24").some(i => i.type === "school")`)), "a single day off");
ok(/No school/.test(await text(g, '.wb.school.off[data-d="2026-12-24"]')), "...the week shows it, so it can be changed back");
await g.click('[data-act="schoolsheet"][data-d="2026-12-24"]');
await g.click('[data-act="schoolreset"]');
ok(await g.ev(`planDay("2026-12-24").some(i => i.type === "school")`), "...and back to usual");
ok(!/SUMMARY:School/.test(await g.ev(`weekIcs("2026-12-21")`)), "school stays out of the calendar file");

/* ---- homework: night by night ---- */
await g.click('[data-act="hwsheet"][data-d="2026-12-23"]');
ok(await has(g, ".sheet #sh-start") && await has(g, ".sheet #sh-min"), "tapping homework opens a sheet for that night");
const hwSame = await g.ev(`(() => { const el = document.querySelector("#sh-start"); el.value = "19:00"; el.dispatchEvent(new Event("change", {bubbles:true})); return document.contains(el); })()`);
ok(hwSame, "its time field isn't repainted while the picker is open");
await setField(g, "#sh-min", "30", "input");
await g.click('[data-act="savehw"]');
eq(await g.ev(`[planDay("2026-12-23").find(i => i.type === "hw").at, planDay("2026-12-23").find(i => i.type === "hw").end, planDay("2026-12-30").find(i => i.type === "hw").at, state.prefs.hwMin]`),
   ["19:00", "19:30", "15:15", 60], "one night moves and shortens; next week and the usual stay");
await g.click('[data-act="hwsheet"][data-d="2026-12-22"]');
await g.click('[data-act="hwoff"]');
ok(!(await g.ev(`planDay("2026-12-22").some(i => i.type === "hw")`)), "No homework tonight");
await g.click('[data-act="additem"][data-d="2026-12-27"]');
await g.click('[data-act="addkind"][data-v="hw"]');
await setField(g, "#sh-start", "17:00", "input");
await g.click('[data-act="saveadd"]');
eq(await g.ev(`planDay("2026-12-27").filter(i => i.type === "hw").map(i => [i.at, i.end])`), [["17:00", "18:00"]], "homework can go on a weekend night too");
await g.ev(`go({s:"today", d:"2026-12-23"})`);
ok(await has(g, '.slot [data-act="hwsheet"]'), "homework can be moved from Today as well");

/* ---- runs: Ribbon sets them, the player can change them ---- */
ok(await g.ev(`runWeek("2026-12-21").runs.length === 0`), "no runs until they're turned on");
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, 'input[data-set="runOn"]', true);
await setField(g, "#runmile", "9:00");
eq(await g.ev(`[state.run.on, state.run.mile, state.run.start, state.run.perWeek]`), [true, "9:00", "2026-12-21", 2], "runs on, with a mile time, from this week, 2 a week");
await setField(g, "#runmile", "fast");
eq(await g.ev(`state.run.mile`), "9:00", "a mile time that isn't a time is refused");
const rw1 = await g.ev(`runWeek("2026-12-21")`);
eq([rw1.runs.length, rw1.target, rw1.runs.map(r => [r.style, r.miles, r.lo, r.hi])], [2, 3, [["easy", 1.5, 1055, 1175], ["easy", 1.5, 1055, 1175]]],
   "the first week: 2 easy runs of 1.5 mi, aimed at a talking pace from the mile time");
const legal = async (wsr, label) => {
  for(const r of wsr.runs){
    const why = await g.ev(`(() => { const d = ${JSON.stringify(r.d)}; return [peekDate(d).recovery, competing(d), competing(shift(d, 1))]; })()`);
    ok(!why.some(Boolean), `${label}: not on a recovery day, a competition day or the day before (${r.d})`);
    ok(await g.ev(`(() => { const s = mins(${JSON.stringify(r.at)}), e = s + runMinutes(${JSON.stringify(r)});
      return planDay(${JSON.stringify(r.d)}).every(i => { const a = mins(i.at), b = a + lengthOf(i); return b <= s || a >= e; }); })()`), `${label}: fits in free time (${r.d} ${r.at})`);
  }
  const ds = wsr.runs.map(r => r.d).concat(wsr.kept.map(k => k.d)).sort();
  ok(ds.every((d, i) => !i || d !== ds[i - 1]) && await g.ev(`${JSON.stringify(ds)}.every((d, i, a) => !i || shift(a[i - 1], 1) !== d)`), `${label}: never two run days in a row`);
};
await legal(rw1, "first week");
await g.click('[data-act="tab"][data-to="week"]');
eq(await g.ev(`document.querySelectorAll(".wb.sugg.runs").length`), 2, "the week shows the suggested runs");
ok(/2 runs, about 3 mi/.test(await text(g, ".glance")), "and how much running the week holds");
ok(/of training/.test(await text(g, ".glance")) && /of homework/.test(await text(g, ".glance")), "the week at a glance: training and homework time");
await g.click(`[data-act="drop"][data-key="${rw1.runs[1].key}"]`);
ok(!(await g.ev(`runWeek("2026-12-21")`)).runs.some(r => r.d === rw1.runs[1].d), "Not now drops a run from that day");
await g.click(`[data-act="runsugg"][data-key="${rw1.runs[0].key}"]`);
ok(await has(g, ".sheet #sh-miles") && await has(g, ".sheet #sh-lo"), "Change opens the run with its distance and aim");
await setField(g, "#sh-miles", "2", "input");
await setField(g, "#sh-lo", "18:00", "input");
await setField(g, "#sh-hi", "20:00", "input");
await g.click('[data-act="saverun"]');
const keptRun = await g.ev(`peekDate(${JSON.stringify(rw1.runs[0].d)}).planned.find(p => p.kind === "run")`);
eq([keptRun.miles, keptRun.lo, keptRun.hi, keptRun.style], [2, 1080, 1200, "easy"], "the changed target is kept");
ok(await g.ev(`planDay(${JSON.stringify(rw1.runs[0].d)}).some(i => i.type === "run" && i.miles === 2)`), "...and the run is on that day");
const rw1b = await g.ev(`runWeek("2026-12-21")`);
eq(rw1b.kept.length + rw1b.runs.length <= 2, true, "a kept run counts toward the week's runs");
/* log it */
await g.ev(`go({s:"today", d:${JSON.stringify(rw1.runs[0].d)}})`);
ok(/Aim: 2 mi in 18:00 to 20:00/.test(await text(g, ".blk.run")), "Today shows the run and its aim");
await g.click('[data-act="logrun"]');
ok(await has(g, "#lg-miles") && await has(g, "#lg-time"), "logging a run asks how far and how long");
await setField(g, "#lg-miles", "", "input");
await g.click('[data-act="savelog"]');
eq(await g.ev(`view.s`), "log", "a run log needs the distance");
await setField(g, "#lg-miles", "2.1", "input");
await setField(g, "#lg-time", "19.40", "input");
await g.click('[data-act="feel"][data-v="Good"]');
await g.click('[data-act="savelog"]');
const lg = await g.ev(`peekDay(${JSON.stringify(rw1.runs[0].d)}).logs["w:" + ${JSON.stringify(keptRun.id)}]`);
eq([lg.miles, lg.secs, lg.run, lg.feel], [2.1, 1180, "easy", "Good"], "the run is logged: miles and time from the watch, and how it felt");
ok(await g.ev(`!!peekDay(${JSON.stringify(rw1.runs[0].d)}).done["w:" + ${JSON.stringify(keptRun.id)}]`), "...and counts as done");
ok(/2.1 mi in 19:40/.test(await text(g, ".tl")), "Today shows what was really run");
/* the build: no more than 10% over the most of the last two weeks */
await g.ev(`(() => { const L = (d, k, m, s, r) => { const x = dayRec(d); x.done[k] = "x"; x.logs[k] = {name:"Run", start:"16:00", end:"16:20", feel:"", feelNote:"", hardest:"", how:"", effort:50, at:"x", miles:m, secs:s, run:r}; };
  L("2026-12-26", "w:q1", 1.3, 820, "easy"); save(); })()`);
const rw2 = await g.ev(`runWeek("2026-12-28")`);
eq([rw2.last, rw2.target, rw2.runs.length], [3.4, 3.6, 2], "next week: 3.4 mi run, so about 3.6 (no more than 10% more)");
ok(rw2.target <= 3.4 * 1.1 && rw2.why.includes("runGrow"), "...and the tip says why");
ok(rw2.runs.some(r => r.style === "mile") === false, "no timed mile until there are 2 weeks of running");
await legal(rw2, "next week");
/* a timed mile after two weeks, then a faster run */
await g.ev(`(() => { const x = dayRec("2026-12-16"); x.logs["w:q0"] = {name:"Run", start:"16:00", end:"16:20", effort:50, at:"x", miles:1.5, secs:1000, run:"easy"}; save(); })()`);
const rw3 = await g.ev(`runWeek("2026-12-28")`);
eq(rw3.runs.filter(r => r.style === "mile").map(r => [r.miles, r.hi]), [[1, 540]], "after 2 weeks of runs: a timed mile, aiming to beat the mile time");
ok(await g.ev(`(() => { const d = ${JSON.stringify((rw3.runs.find(r => r.style === "mile") || {}).d)}; const st = [d, shift(d, -1), shift(d, 1)].some(x => strengthDay(x, planDay(x))); return !st; })()`), "...not next to a strength day");
await g.ev(`(() => { const L = (d, k, m, s, r) => { const x = dayRec(d); x.logs[k] = {name:"Run", start:"16:00", end:"16:20", effort:50, at:"x", miles:m, secs:s, run:r}; };
  L("2026-12-09", "w:q8", 1.5, 1000, "easy"); L("2026-12-02", "w:q9", 1.5, 1000, "easy"); L("2026-12-27", "w:qm", 1, 520, "mile"); save(); })()`);
const rw4 = await g.ev(`runWeek("2027-01-04")`);
eq([rw4.runs.filter(r => r.style === "mile").length, rw4.runs.filter(r => r.style === "steady").length <= 1], [0, true], "a mile run 4 weeks ago isn't due again; at most one faster run a week");
eq(await g.ev(`bestMile()`), 520, "the best mile is the fastest logged, or the starting time");
eq(await g.ev(`runTarget("easy", 2).lo`), 1350, "new aims use the faster mile");
/* never past the cap */
await g.ev(`(() => { const x = dayRec("2027-01-06"); x.logs["w:qb"] = {name:"Run", start:"16:00", end:"17:00", effort:60, at:"x", miles:10, secs:5400, run:"easy"}; save(); })()`);
const rw5 = await g.ev(`runWeek("2027-01-11")`);
ok(rw5.target <= 6 && rw5.why.includes("runCap"), "running never goes past 6 miles a week, and says why");
/* a busy week has one run fewer; so does a light week the player picks */
const rwBefore = await g.ev(`runWeek("2027-01-18")`);
await g.ev(`["2027-01-19", "2027-01-20", "2027-01-21"].forEach((d, i) => dateRec(d).extras.push({id:"bx" + i, type:"practice", act:"swim", start:"06:00", end:"07:30", name:"", one:""})); save()`);
const rwBusy = await g.ev(`runWeek("2027-01-18")`);
eq([rwBefore.count, rwBusy.count, rwBusy.busy, rwBusy.why.includes("busyRun")], [2, 1, true, true], "a busy week (much more training than the last few): one run fewer, and the tip says why");
await g.ev(`go({s:"week", ws:"2027-01-25"})`);
await setField(g, 'input[data-act="lightweek"]', true);
const rwLight = await g.ev(`runWeek("2027-01-25")`);
eq([rwLight.count, rwLight.light], [1, true], "a light week: one run fewer");
await g.ev(`state.prefs.extraPerWeek = 2`);
ok(await g.ev(`suggestWeek("2027-01-25").every(x => x.light)`), "...and only easy workouts");
await g.ev(`state.prefs.extraPerWeek = 0`);
/* the run lands nowhere near a meet */
await g.ev(`dateRec("2027-02-06").extras.push({id:"mx", type:"meet", act:"swim", start:"08:00", end:"13:00", name:"Meet", one:""}); save()`);
ok(!(await g.ev(`runWeek("2027-02-01")`)).runs.some(r => r.d === "2027-02-05" || r.d === "2027-02-06"), "no run on a meet day or the day before");
/* keep all, calendar, progress */
await g.ev(`go({s:"week", ws:"2027-02-01"})`);
const nRuns = (await g.ev(`runWeek("2027-02-01")`)).runs.length;
ok(nRuns > 0, "a week with runs to keep");
await g.click('[data-act="keepall"]');
eq(await g.ev(`weekDays("2027-02-01").reduce((n, d) => n + peekDate(d).planned.filter(p => p.kind === "run").length, 0)`), nRuns, "Keep all keeps the runs too");
const ics2 = await g.ev(`weekIcs("2027-02-01")`);
ok(/SUMMARY:(Easy run|Faster run|Timed mile): /.test(ics2) && /Easy run[^]*?TRIGGER:-PT10M|Faster run[^]*?TRIGGER:-PT10M/.test(ics2), "runs go in the calendar with their aim and an alert");
await g.click('[data-act="tab"][data-to="progress"]');
ok(/Running/.test(await text(g, "main, body")) && /Best: 8:40/.test(await g.ev(`document.body.textContent`)), "Progress shows running and the best mile");
ok(await g.ev(`sessionsThisMonth().length > 0`), "runs count as sessions kept");
/* the Sunday sit-down */
await g.ev(`(() => { const x = dayRec("2027-01-31"); x.logs.zz1 = {name:"Swim", start:"16:00", end:"18:00", feel:"Tired", effort:90, at:"x"}; x.logs.zz2 = {name:"Swim", start:"18:00", end:"19:00", feel:"Sore", effort:80, at:"x"}; save(); })()`);
await g.ev(`window.__t = new Date(2027, 1, 7, 17, 0).getTime(); go({s:"today", d:todayKey()})`);
ok(await has(g, ".card.plan"), "on Sunday, Today offers to plan next week");
await g.click('.top [data-act="tab"][data-to="week"]');
eq(await g.ev(`view.ws`), "2027-02-08", "on Sunday, the Week tab opens the week being planned");
await g.ev(`go({s:"week", ws:"2027-02-01"})`);
const gl = await text(g, ".glance");
ok(/Last week/.test(gl) && /effort 85% on average/.test(gl) && /tired or sore after 2 sessions/.test(gl), "the week looks back at last week: sessions, effort, tired or sore");
ok(/light week switch/.test(gl), "...and points to the light week when it was a tiring one");
ok(g.errors.length === 0, "no errors through school, homework and runs: " + g.errors.join(" | "));
g.close();


/* ===== Routines, buffers, water, fuel, groceries, tip reactions, a clean slate and a balanced week ===== */

/* ---- data from the build in PR #48 (version 3), exactly as it saved it, comes through ---- */
const ROUND48 = JSON.stringify({v:3, acts:[{id:"swim", name:"Swim", kind:"upper", strength:false, exercises:[]}, {id:"bball", name:"Basketball", kind:"legs", strength:false, exercises:[]},
  {id:"dry", name:"Dry land", kind:"whole", strength:true, exercises:[]}, {id:"turns", name:"Starts and turns", kind:"whole", strength:false, exercises:[]}],
  week:TEST_WEEK, prefs:{morningWeekday:"07:00", morningWeekend:"09:00", sound:true, hwMin:0, hwWhen:"pick", hwAt:"16:00", schoolOn:true, schoolStart:"08:00", schoolEnd:"15:00",
    schoolDays:["mon", "tue", "wed", "thu", "fri"], extraPerWeek:2, lastBackup:"", planOn:true, planAt:"10:00"},
  days:{"2026-12-16":{done:{"w:r9":"x"}, logs:{"w:r9":{name:"Easy run", start:"16:00", end:"16:20", feel:"Good", effort:50, at:"x", miles:1.5, secs:1000, run:"easy"}}}},
  dates:{"2026-12-16":{skip:[], moved:{}, extras:[], planned:[{id:"r9", wid:"run", kind:"run", at:"16:00", miles:1.5, lo:1055, hi:1175, style:"easy"}], dropped:[], recovery:false, light:false, school:{off:true}, hw:null}},
  workouts:[], exercises:[], stretches:[], goals:{swim:[], tests:[]}, run:{on:true, perWeek:2, mile:"9:00", startMiles:1.5, start:"2026-12-14"}, seq:30});
g = await boot(FILE, { storage: { [KEY]: ROUND48 } });
ok(g.errors.length === 0, "boots on version 3 data: " + g.errors.join(" | "));
eq(await g.ev(`[state.v, state.acts.map(a => a.buf), state.dates["2026-12-16"].planned[0].miles, state.dates["2026-12-16"].school.off, state.run.mile, state.run.goal, state.days["2026-12-16"].logs["w:r9"].secs]`),
   [5, [20, 20, 20, 20], 1.5, true, "9:00", "", 1000], "runs, school days off, logs and the mile come through; activities get a 20-minute buffer");
eq(await g.ev(`[state.routines.map(r => r.id), state.recipes.length, state.groceries.length, Object.keys(state.tips.saved).length, state.hiddenStarters.length]`),
   [["r-practice", "r-meet", "r-game", "r-workout", "r-rest"], 19, 0, 0, 0], "starter checklists and recipes arrive (with the lunch ones), the grocery list starts empty");
ok(await g.ev(`state.recipes.every(r => !r.ing.concat(r.steps, [r.name]).some(t => /lettuce|salad|protein powder|calorie/i.test(t)))`), "no salads, lettuce, protein powder or calorie counts in the starter recipes");
await g.ev(`window.__t = new Date(2026, 11, 21, 8, 0).getTime(); clock = () => window.__t; window.confirm = () => true; state.prefs.schoolOn = false; go({s:"today", d:todayKey()})`);

/* ---- buffers: getting ready and driving ---- */
eq(await g.ev(`planDay("2026-12-21").filter(i => i.type === "stretch").map(i => i.at)`), ["07:00", "18:20"], "the stretch after swim waits for the 20-minute drive home");
ok(/Get ready 3:40 pm · home about 6:20 pm/.test(await text(g, ".tl")), "Today shows when to get ready and when she's home");
const spansOk = async (ws, label) => {
  const bad = await g.ev(`(() => { const out = [];
    for(const d of weekDays(${JSON.stringify(ws)})){
      const items = planDay(d).concat(suggestWeek(${JSON.stringify(ws)}).filter(x => x.d === d).map(x => ({type:"workout", at:x.at, wid:x.wid, light:x.light, buf:bufExtra()})),
                                     runWeek(${JSON.stringify(ws)}).runs.filter(x => x.d === d).map(x => ({...x, type:"run", buf:bufExtra()})));
      const sp = items.filter(i => ["practice", "meet", "game", "workout", "run", "hw"].includes(i.type)).map(i => [spanOf(i), d + " " + i.type + " " + i.at]);
      for(let i = 0; i < sp.length; i++) for(let j = i + 1; j < sp.length; j++){
        const [a, an] = sp[i], [b, bn] = sp[j];
        const both = /practice|meet|game/.test(an) && /practice|meet|game/.test(bn);
        if(!both && a[0] < b[1] && b[0] < a[1]) out.push(an + " / " + bn);
      } }
    return out; })()`);
  ok(bad.length === 0, `${label}: nothing lands in anyone's getting-ready or driving time ${bad.join(", ")}`);
};
await g.ev(`state.prefs.hwMin = 60; state.prefs.extraPerWeek = 4; save()`);
await spansOk("2026-12-21", "this week");
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, 'select[data-set="actbuf"][data-id="swim"]', "0");
ok(await has(g, 'select[data-set="actbuf"][data-id="swim"]'), "the buffer menu isn't repainted away while it's open");
eq(await g.ev(`[actOf("swim").buf, planDay("2026-12-21").find(i => i.key && i.key.startsWith("after-")).at]`), [0, "18:15"], "a buffer can be turned off per activity (say, practice at school)");
await setField(g, 'select[data-set="actbuf"][data-id="swim"]', "20");
await setField(g, "#bufx", "30");
eq(await g.ev(`state.prefs.bufExtra`), 30, "runs and workouts have their own getting-ready time");
await spansOk("2026-12-21", "with 30 minutes for runs and workouts");
await setField(g, "#bufx", "20");

/* ---- a balanced week: one extra a day, nothing on a recovery day, a day kept free ---- */
await g.ev(`dateRec("2026-12-27").recovery = true; save()`);
const bal = await g.ev(`(() => { const ws = "2026-12-21", sw = suggestWeek(ws), rw = runWeek(ws);
  const per = {}; for(const d of weekDays(ws)) per[d] = planDay(d).filter(i => i.type === "workout" || i.type === "run").length;
  for(const x of sw) per[x.d]++; for(const x of rw.runs) per[x.d]++;
  const free = weekDays(ws).filter(d => !planDay(d).some(i => i.type === "practice" || isEvent(i) || i.type === "workout" || i.type === "run") && !sw.some(x => x.d === d) && !rw.runs.some(x => x.d === d));
  return {max:Math.max(...Object.values(per)), onRecovery:sw.concat(rw.runs).some(x => x.d === "2026-12-27"), free:free.length, n:sw.length + rw.runs.length, held:!!sw.heldFree}; })()`);
ok(bal.n > 0, "the week still gets suggestions");
eq([bal.max <= 1, bal.onRecovery, bal.free >= 1], [true, false, true], "one extra a day at most, none on the recovery day, and at least one day left free");
ok(await g.ev(`(() => { const ws = "2026-12-21"; return suggestWeek(ws).concat(runWeek(ws).runs).every(x => !heavyDay(planDay(x.d))); })()`), "nothing extra on a day with more than 2 hours of practice");
eq(await g.ev(`trainingMins(planDay("2026-12-22")) > HEAVY`), true, "...like the made-up Tuesday: dry land, basketball and swim");
ok(await g.ev(`(() => { const ws = "2026-12-21", runs = runWeek(ws).runs; return runs.every(r => !suggestWeek(ws).some(x => x.d === r.d)); })()`), "runs are placed first, and workouts fit around them");
await g.ev(`dateRec("2026-12-23").school = {off:true}; state.prefs.schoolOn = true; save()`);
eq(await g.ev(`planDay("2026-12-23").find(i => i.key === "morning").at`), "09:00", "a day off school starts at the weekend morning time");
await g.ev(`dateRec("2026-12-23").school = null; state.prefs.schoolOn = false; save()`);

/* ---- runs: add, change and put back by hand ---- */
await g.ev(`go({s:"week", ws:"2026-12-21"})`);
await g.click('[data-act="additem"][data-d="2026-12-24"]');
await g.click('[data-act="addkind"][data-v="run"]');
ok(await has(g, '.sheet [data-act="addrunstyle"][data-v="steady"]') && await has(g, "#sh-miles"), "+ Add has Run, with its kind, distance and aim");
eq(await g.ev(`Number(document.querySelector("#sh-miles").value) > 0 && document.querySelector("#sh-lo").value !== ""`), true, "...filled in with this week's plan");
await setField(g, "#sh-start", "07:00", "input");
await setField(g, "#sh-miles", "1.2", "input");
await g.click('[data-act="saveadd"]');
const added = await g.ev(`peekDate("2026-12-24").planned.find(p => p.kind === "run")`);
eq([added && added.miles, added && added.at, added && added.style], [1.2, "07:00", "easy"], "a run added by hand lands on that day");
await g.click(`[data-act="editrun"][data-d="2026-12-24"]`);
await g.click('[data-act="unplanrun"]');
eq(await g.ev(`[peekDate("2026-12-24").planned.some(p => p.kind === "run"), peekDate("2026-12-24").dropped.length]`), [false, 0], "taking a run off locks nothing out");
const rk = (await g.ev(`runWeek("2026-12-21").runs`))[0];
if(rk){
  await g.click(`[data-act="drop"][data-key="${rk.key}"]`);
  ok(/Show 1 hidden suggestion/.test(await g.ev(`document.getElementById("app").textContent`)), "a skipped suggestion can be shown again");
  await g.click('[data-act="unhide"]');
  ok((await g.ev(`runWeek("2026-12-21").runs`)).some(r => r.key === rk.key), "...and it's back");
}

/* ---- usual routines ---- */
await g.ev(`go({s:"today", d:"2026-12-21"})`);
const picks = await g.ev(`[...document.querySelectorAll('[data-act="rpick"]')].map(b => b.textContent.trim())`);
eq(picks[0], "Practice day", "Today offers the checklists, the one that fits the day first");
await g.click('[data-act="rpick"][data-id="r-practice"]');
ok(/Practice day/.test(await g.ev(`document.getElementById("app").textContent`)) && await has(g, 'input[data-act="rcheck"]'), "one tap and the day has its checklist");
await setField(g, 'input[data-act="rcheck"][data-id="r-practice-2"]', true);
eq(await g.ev(`[!!peekDay("2026-12-21").checks["r-practice-2"], /1 of 6/.test(document.getElementById("app").textContent)]`), [true, true], "ticking a step sticks, and the card counts");
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, 'input[data-set="rname"][data-id="r-practice"]', "Swim practice day");
ok(await has(g, 'input[data-set="rname"][data-id="r-practice"]'), "renaming doesn't repaint the field away");
await g.click('[data-act="raddi"][data-id="r-practice"]');
await setField(g, 'input[data-set="ritem"][data-id="r-practice"]:last-of-type', "x");
await g.ev(`(() => { const all = document.querySelectorAll('input[data-set="ritem"][data-id="r-practice"]'); const el = all[all.length - 1]; el.value = "Hair dryer"; el.dispatchEvent(new Event("change", {bubbles:true})); })()`);
eq(await g.ev(`[routineOf("r-practice").name, routineOf("r-practice").items.length, routineOf("r-practice").items.slice(-1)[0].text]`), ["Swim practice day", 7, "Hair dryer"], "checklists can be renamed and added to");
await g.click('[data-act="rdelitem"][data-id="r-practice"][data-i="r-practice-1"]');
eq(await g.ev(`routineOf("r-practice").items.length`), 6, "...and a step removed");
await g.click('[data-act="rnew"]');
eq(await g.ev(`state.routines.length`), 6, "a new checklist of her own");
await g.click('[data-act="rdel"][data-id="r-game"]');
ok(await g.ev(`!routineOf("r-game")`), "any checklist can be deleted, starters too");
await g.click('[data-act="rrestore"]');
ok(await g.ev(`!!routineOf("r-game")`), "...and the starters brought back");
await g.ev(`dateRec("2026-12-26").extras.push({id:"m1", type:"meet", act:"swim", start:"08:00", end:"12:00", name:"Meet", one:""}); save(); go({s:"week", ws:"2026-12-21"})`);
await g.click('[data-act="rfill"]');
eq(await g.ev(`weekDays("2026-12-21").map(d => peekDate(d).routine)`), ["r-practice", "r-practice", "r-rest", "r-practice", "r-practice", "r-meet", "r-rest"],
   "Fill in checklists picks one for every day: practice days, the meet, and rest days");
ok(await has(g, '.rchip[data-act="rsheet"]'), "each day shows its checklist, tap to change");
await g.click('.rchip[data-d="2026-12-23"]');
await g.click('[data-act="rpick"][data-d="2026-12-23"][data-id="r-workout"]');
eq(await g.ev(`peekDate("2026-12-23").routine`), "r-workout", "...and changing one is a tap");

/* ---- water ---- */
await g.ev(`go({s:"today", d:"2026-12-21"})`);
await g.click('[data-act="water"][data-n="8"]');
await g.click('[data-act="water"][data-n="20"]');
await g.click('[data-act="water"][data-n="-8"]');
eq(await g.ev(`peekDay("2026-12-21").water`), 20, "water adds up: +8, a bottle, −8");
ok(/20 of 90 oz/.test(await text(g, ".water")), "the card shows progress to the goal");
ok(/12 to 20 oz between 1:00 pm and 2:00 pm, then 6 to 8 oz right before/.test(await text(g, ".water")), "on a practice day it says when to drink before practice");
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, "#wgoal", "100");
await setField(g, "#wbottle", "24");
eq(await g.ev(`[state.prefs.waterGoal, state.prefs.bottle]`), [100, 24], "the goal and bottle size are settings");
await setField(g, "#wgoal", "5");
eq(await g.ev(`state.prefs.waterGoal`), 100, "a silly goal is refused");
const ics3 = await g.ev(`weekIcs("2026-12-21")`);
ok(/Water: drink 12 to 20 oz before Swim\r\nTRIGGER:-PT2H/.test(ics3) && /Time to get ready for Swim\. Fill your water bottle\.\r\nTRIGGER:-PT20M/.test(ics3), "Calendar reminds to drink two hours before practice, and to get ready and fill the bottle");
ok(/carbs and protein within an hour/.test(ics3), "...and after practice, water and a snack");
await setField(g, 'input[data-set="waterOn"]', false);
ok(!/Water:/.test(await g.ev(`weekIcs("2026-12-21")`)), "water reminders can be turned off");
await setField(g, 'input[data-set="waterOn"]', true);
await g.ev(`dayRec("2026-12-20").water = 104; save(); go({s:"progress"})`);
ok(/Water, the last 7 days/.test(await g.ev(`document.getElementById("app").textContent`)) && /Goal met 1 of 7 days/.test(await g.ev(`document.getElementById("app").textContent`)), "Progress shows the week's water");

/* ---- fuel, meals for a day, the grocery list ---- */
eq(await g.ev(`[groceryItem("1/2 cup rolled oats"), groceryItem("1 can black beans"), groceryItem("Salt and pepper"), groceryItem("1/2 apple, chopped"), groceryItem("2 green onions"), groceryItem("1 1/2 cups chocolate milk")]`),
   ["Rolled oats", "Black beans", "Salt and pepper", "Apple", "Green onions", "Chocolate milk"], "ingredients become shopping-list items");
await g.click('[data-act="tab"][data-to="fuel"]');
eq(await g.ev(`document.querySelectorAll(".wgrid .wcard").length`), 20, "Fuel shows the starter recipes, and School lunch");
await g.click('[data-act="fcat"][data-v="dinner"]');
eq(await g.ev(`[...new Set([...document.querySelectorAll(".wgrid .wcard h3")].map(h => state.recipes.find(r => r.name === h.textContent).cat))]`), ["dinner"], "the kind chips filter the list");
await g.click('[data-act="fcat"][data-v="all"]');
await g.click('[data-act="recipe"][data-id="f-oats"]');
ok(/You need/.test(await text(g, ".sheet")) && /rolled oats/.test(await text(g, ".sheet")), "a recipe opens with what you need and how");
await g.click('.sheet [data-act="mealsheet"][data-id="f-oats"]');
await setField(g, "#sh-day", "2026-12-22", "input");
await g.click('[data-act="savemeal"]');
eq(await g.ev(`[peekDate("2026-12-22").meals.map(m => [m.rid, m.slot]), state.groceries.length]`), [[["f-oats", "breakfast"]], 6], "added to a day as breakfast, with its 6 ingredients on the grocery list");
await g.click('[data-act="togroc"][data-id="f-oats"]');
eq(await g.ev(`state.groceries.length`), 6, "sending it again doesn't double the list");
await g.ev(`go({s:"today", d:"2026-12-22"})`);
ok(/Classic overnight oats/.test(await text(g, "#app")) && /Breakfast/.test(await g.ev(`document.getElementById("app").textContent`)), "Today shows the day's meals");
await g.click('[data-act="tab"][data-to="groceries"]');
await setField(g, "#gnew", "Bananas", "input");
await g.click('[data-act="gadd"]');
eq(await g.ev(`state.groceries.slice(-1)[0].text`), "Bananas", "the grocery list takes her own items");
await setField(g, 'input[data-act="gcheck"]', true);
eq(await g.ev(`state.groceries.filter(x => x.done).length`), 1, "...ticks them off");
await g.click('[data-act="greset"]');
eq(await g.ev(`state.groceries.filter(x => x.done).length`), 0, "Reset unticks everything and keeps the list");
await g.click(`[data-act="gdel"]`);
eq(await g.ev(`state.groceries.length`), 6, "an item can be removed");
await g.click('[data-act="gclear"]');
eq(await g.ev(`state.groceries.length`), 0, "...or the whole list cleared");
await g.click('[data-act="tab"][data-to="fuel"]');
await g.click('[data-act="newrecipe"]');
await setField(g, "#fname", "Honey yogurt bowl", "input");
await setField(g, "#fing", "1 cup plain Greek yogurt\n1 tbsp honey\n1/2 cup granola", "input");
await g.click('[data-act="saverecipe"]');
eq(await g.ev(`(() => { const r = state.recipes.find(r => r.name === "Honey yogurt bowl"); return r && [r.cat, r.ing.length]; })()`), ["mine", 3], "she can add her own favorite");
await g.click('[data-act="recipe"][data-id="f-toast"]');
await g.click('[data-act="editrecipe"][data-id="f-toast"]');
await g.click('[data-act="delrecipe"]');
ok(await g.ev(`!recipeOf("f-toast")`), "any recipe can be removed, starters too");
await g.click('[data-act="restorerecipes"]');
ok(await g.ev(`!!recipeOf("f-toast")`), "...and the starters brought back");

/* ---- tips: helpful, or not ---- */
await g.ev(`go({s:"fuel"})`);
await g.click('[data-act="tipsave"][data-k="fuelAfter"]');
ok(await g.ev(`!!state.tips.saved.fuelAfter`), "Helpful saves a tip");
await g.ev(`go({s:"progress"})`);
ok(/Tips you saved/.test(await g.ev(`document.getElementById("app").textContent`)) && /Chocolate milk works/.test(await g.ev(`document.getElementById("app").textContent`)), "...and it shows on Progress");
await g.ev(`go({s:"fuel"})`);
await g.click('[data-act="tiphide"][data-k="foodFirst"]');
ok(!/Protein powders aren't needed/.test(await g.ev(`document.getElementById("app").textContent`)), "Not helpful hides a tip");
await g.click('[data-act="tab"][data-to="settings"]');
ok(/1 tip hidden/.test(await g.ev(`document.getElementById("app").textContent`)), "Settings says how many are hidden");
await g.click('[data-act="tipsunhide"]');
ok(await g.ev(`!Object.keys(state.tips.hidden).length`), "...and brings them back");

/* ---- a clean slate: starters can be hidden ---- */
await g.ev(`go({s:"workouts"})`);
await g.click('[data-act="hidew"][data-id="s-core"]');
ok(await g.ev(`!document.querySelector('[data-act="dow"][data-id="s-core"]') && !suggestWeek("2026-12-28").some(x => x.wid === "s-core")`), "a hidden starter is gone from the list and from suggestions");
await g.click('[data-act="unhidew"]');
ok(await has(g, '[data-act="dow"][data-id="s-core"]'), "...until she shows it again");

/* ---- the mile goal ---- */
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, "#rungoal", "8:30");
await g.ev(`go({s:"progress"})`);
ok(/goal 8:30, 30 s to go/.test(await g.ev(`document.getElementById("app").textContent`)), "a mile goal, and how far off it is");

/* ---- the Sunday sit-down, step by step ---- */
await g.ev(`window.__t = new Date(2026, 11, 27, 10, 0).getTime(); go({s:"week", ws:"2026-12-28"})`);
ok(/Plan the week: \d of 7 done/.test(await text(g, ".plansteps")), "the week being planned shows the steps");
await g.click('[data-act="planok"]');
await g.click('[data-act="rfill"]');
if(await has(g, '[data-act="keepall"]')) await g.click('[data-act="keepall"]');
await g.ev(`dateRec("2026-12-29").meals.push({id:"mz", rid:"f-bowl", slot:"dinner"}); dateRec("2026-12-28").sent = true;
  for(const i of state.reset) dateRec("2026-12-28").reset[i.id] = "x"; state.prefs.lastBackup = new Date(window.__t).toISOString(); save(); render()`);
ok(/This week is planned\. Let it run\./.test(await text(g, ".plansteps")), "every step done: the week is planned");
ok(/getting ready and driving/.test(await text(g, ".glance")), "the glance counts the time getting ready and driving");
await g.ev(`go({s:"today", d:"2026-12-29"})`);
ok(!/ am: a meal by [1-6]:\d\d am/.test(await text(g, "#app")), "the fuel hint never says to eat a meal before dawn");
ok(g.errors.length === 0, "no errors through routines, buffers, water, fuel, groceries, tips and the plan: " + g.errors.join(" | "));
g.close();


/* ===== Sunday reset, goals, ride home, study hall, opponents, skipped practices, the day before competing,
         meet results, lunch, daily habits, workout timers, quick logs, affirmations, backup nudges ===== */

/* ---- data from the build in PR #52 (version 4), exactly as it saved it, comes through ---- */
const v4recipes = JSON.parse(await (async () => { const g0 = await boot(FILE); const r = await g0.ev(`JSON.stringify(starterRecipes().filter(r => r.cat !== "lunch" && r.id !== "f-toast"))`); g0.close(); return r; })());
const ROUND52 = JSON.stringify({v:4, acts:[{id:"swim", name:"Swim", kind:"upper", strength:false, exercises:[], buf:20}, {id:"bball", name:"Basketball", kind:"legs", strength:false, exercises:[], buf:20},
  {id:"dry", name:"Dry land", kind:"whole", strength:true, exercises:[], buf:20}],
  week:TEST_WEEK, prefs:{morningWeekday:"07:00", morningWeekend:"09:00", sound:true, hwMin:0, hwWhen:"pick", hwAt:"16:00", schoolOn:true, schoolStart:"08:00", schoolEnd:"15:00",
    schoolDays:["mon", "tue", "wed", "thu", "fri"], extraPerWeek:2, lastBackup:"", planOn:true, planAt:"10:00", bufExtra:20, waterGoal:90, bottle:20, waterOn:true},
  days:{}, dates:{"2026-12-16":{skip:[], moved:{}, extras:[], planned:[], dropped:[], recovery:false, light:false, school:null, hw:null, routine:"r-practice", meals:[{id:"m1", rid:"f-oats", slot:"breakfast"}], sent:false, ok:false}},
  workouts:[{id:"wcg", name:"My own core", light:false, goals:[], items:[{ex:"plank", sets:2, reps:0, secs:30}], stretch:[]}], exercises:[], stretches:[],
  goals:{swim:[{id:"g1", event:"100 back", goal:"1:10.00", times:[{d:"2026-12-05", t:"1:13.10"}, {d:"2026-12-12", t:"1:12.40"}]}], tests:[]},
  run:{on:false, perWeek:2, mile:"", startMiles:1.5, start:"", goal:""}, seq:40,
  routines:[{id:"r-practice", name:"Practice day", for:"practice", items:[{id:"r-practice-1", text:"Pack the bag"}]}], recipes:v4recipes, groceries:[{id:"g1", text:"Milk", done:true}],
  tips:{saved:{water:"x"}, hidden:{}}, hiddenStarters:[]});
g = await boot(FILE, { storage: { [KEY]: ROUND52 } });
ok(g.errors.length === 0, "boots on version 4 data: " + g.errors.join(" | "));
eq(await g.ev(`[state.v, state.meetTimes.map(m => [m.d, m.event, m.time, m.meet]), state.goals.swim[0].goal, state.goals.swim[0].times.length]`),
   [5, [["2026-12-05", "100 back", "1:13.10", ""], ["2026-12-12", "100 back", "1:12.40", ""]], "1:10.00", 0], "old goal-table times move into meet results; the goal stays");
eq(await g.ev(`[state.recipes.length, !!recipeOf("f-toast"), ["f-bento", "f-pesto", "f-pita"].every(id => !!recipeOf(id)), state.groceries[0].text, !!state.tips.saved.water]`),
   [v4recipes.length + 3, false, true, "Milk", true], "the lunch starters arrive; a starter she'd removed stays removed; groceries and saved tips stay");
eq(await g.ev(`[state.habits.length, state.reset.length, state.goalsLong.length, state.affirmations.length, state.workouts[0].rest, state.dates["2026-12-16"].meals.length]`),
   [4, 6, 0, 0, 30, 1], "habits and the Sunday reset start from plain starters; workouts get a 30-second rest; meals stay");
await g.ev(`window.__t = new Date(2026, 11, 27, 9, 0).getTime(); clock = () => window.__t; window.confirm = () => true; go({s:"today", d:todayKey()})`);

/* ---- the "Gentle stretches 0" bug ---- */
await g.ev(`go({s:"workouts"})`);
ok(!/Gentle stretches\s*0/.test(await text(g, "#app")) && !/stretches 0/.test(await text(g, "#app")), "a workout with no stretches doesn't say \"Gentle stretches 0\"");
ok(/Then 5 gentle stretches/.test(await text(g, "#app")), "...and one with stretches says how many");

/* ---- workout timers: rest between sets, holds, a quick timer ---- */
await g.click('[data-act="editw"][data-id="wcg"]');
await g.click('[data-act="wrest"][data-n="45"]');
await g.click('[data-act="whold"][data-i="0"][data-n="60"]');
await g.click('[data-act="savew"]');
eq(await g.ev(`[workoutOf("wcg").rest, workoutOf("wcg").items[0].secs, workoutSteps(workoutOf("wcg"))[0].gap]`), [45, 60, 45], "a 60-second plank with 45 seconds' rest, saved with the workout");
ok(/45 s rest/.test(await text(g, "#app")), "the card shows the rest");
await g.click('[data-act="qtimer"][data-n="45"]');
ok(/0:45/.test(await text(g, ".sheet")), "the quick timer is set to 45 seconds");
await g.click('[data-act="qgo"]');
await g.ev(`window.__t += 10500; qtTick()`);
eq(await g.ev(`document.getElementById("qnum").textContent`), "0:35", "...and counts down");
await g.click('[data-act="qmore"]');
await g.ev(`window.__t += 60000; qtTick()`);
ok(await g.ev(`!qt.running && qt.left === 0`) && /Done/.test(await text(g, ".sheet")), "+15 s, then it runs out and says Done");
await g.click('[data-act="qclose"]');
await g.click('[data-act="dow"][data-id="wcg"]');
await g.click('[data-act="run"]');
await g.ev(`window.__t += 61000; tick()`);
const left0 = await g.ev(`sess.left`);
await g.click('[data-act="moretime"]');
eq(await g.ev(`sess.left - ${left0}`), 15000, "in a workout, + 15 s adds time to the rest");
await g.ev(`stopSession(); sess = null; go({s:"today", d:todayKey()})`);

/* ---- a quick log: mood and effort, no notes needed ---- */
await g.ev(`go({s:"today", d:"2026-12-28"})`);
await g.click('[data-act="log"]');
ok(await g.ev(`!document.querySelector("details.notes").open`), "the notes are folded away");
await g.click('[data-act="feel"][data-v="Strong"]');
await g.click('[data-act="savelog"]');
ok(await g.ev(`Object.values(peekDay("2026-12-28").logs).some(l => l.feel === "Strong" && l.effort === 75)`), "a mood tap and Save is a whole log");

/* ---- the affirmation and the backup nudge ---- */
await g.ev(`go({s:"today", d:todayKey()})`);
ok(await has(g, ".affirm") && await g.ev(`AFFIRMATIONS.includes(document.querySelector(".affirm span").textContent)`), "Today starts with an affirmation");
ok(/No backup yet/.test(await text(g, ".nudge")), "with things saved and no backup, Today says so");
await g.click('[data-act="tab"][data-to="settings"]');
await g.ev(`(() => { const el = document.getElementById("affirmown"); el.value = "I am ready.\\nI've got this."; el.dispatchEvent(new Event("change", {bubbles:true})); })()`);
ok(await has(g, "#affirmown"), "...her own affirmations, without the box being repainted away");
await g.ev(`go({s:"today", d:todayKey()})`);
ok(["I am ready.", "I've got this."].includes(await text(g, ".affirm span")), "her own replace the built-in ones");
await g.ev(`state.prefs.lastBackup = new Date(window.__t).toISOString(); state.prefs.affirmOn = false; save(); render()`);
ok(!(await has(g, ".nudge")) && !(await has(g, ".affirm")), "a fresh backup hides the nudge; the affirmation can be turned off");
await g.ev(`state.prefs.affirmOn = true; save()`);

/* ---- daily habits ---- */
await g.ev(`render()`);
ok(/Daily habits/.test(await text(g, "#app")), "Today has daily habits beside the sport checklist");
await setField(g, 'input[data-act="hcheck"][data-id="h-1"]', true);
eq(await g.ev(`[!!peekDay(todayKey()).habits["h-1"], /1 of 4/.test(document.getElementById("app").textContent)]`), [true, true], "a habit ticks off for the day");
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, 'input[data-set="litem"][data-list="habits"][data-id="h-4"]', "My own night routine");
ok(await has(g, 'input[data-set="litem"][data-id="h-4"]'), "habits are renamed without a repaint");
await g.click('[data-act="ladd"][data-list="habits"]');
await g.click('[data-act="ldel"][data-list="habits"][data-id="h-2"]');
eq(await g.ev(`[state.habits.length, state.habits.find(h => h.id === "h-4").text]`), [4, "My own night routine"], "habits can be changed, added and removed");
await g.click('[data-act="lrestore"][data-list="habits"]');
ok(await g.ev(`state.habits.some(h => h.id === "h-2")`), "...and the starters brought back");
await g.ev(`go({s:"progress"})`);
ok(/Habits, the last 7 days/.test(await text(g, "#app")), "Progress shows the week of habits");

/* ---- the Sunday reset and goals ---- */
await g.ev(`go({s:"week", ws:"2026-12-28"})`);
ok(await g.ev(`document.querySelector(".resetcard").open`), "the Sunday reset is open while there's something left to do");
await setField(g, 'input[data-act="resetcheck"][data-id="rs-2"]', true);
eq(await g.ev(`!!peekDate("2026-12-28").reset["rs-2"]`), true, "a reset step ticks off for that week");
await setField(g, "#wgoalnew", "Two easy runs", "input");
await g.click('[data-act="wgoaladd"]');
await setField(g, "#lgoalnew", "A made-up goal time", "input");
await g.click('[data-act="lgoaladd"]');
eq(await g.ev(`[peekDate("2026-12-28").goals.map(x => x.text), state.goalsLong.map(x => x.text)]`), [["Two easy runs"], ["A made-up goal time"]], "goals for the week, and long-term ones");
await setField(g, 'input[data-act="wgoalcheck"]', true);
ok(await g.ev(`peekDate("2026-12-28").goals[0].done`), "...ticked when done");
await g.ev(`for(const i of state.reset) dateRec("2026-12-28").reset[i.id] = "x"; save(); render()`);
ok(await g.ev(`!document.querySelector(".resetcard").open`) && /Sunday reset/.test(await text(g, ".plansteps")), "a finished reset folds away and ticks its step");
await g.click('[data-act="tab"][data-to="settings"]');
await setField(g, 'input[data-set="litem"][data-list="reset"][data-id="rs-5"]', "Restock the fridge with my own list");
eq(await g.ev(`state.reset.find(i => i.id === "rs-5").text`), "Restock the fridge with my own list", "the reset list is hers to write");
await g.ev(`go({s:"progress"})`);
ok(/My goals/.test(await text(g, "#app")) && /A made-up goal time/.test(await text(g, "#app")), "Progress shows her goals");

/* ---- the ride home from school, and study hall ---- */
await g.ev(`state.prefs.hwMin = 60; state.prefs.schoolEnd = "15:00"; save(); go({s:"settings"})`);
await setField(g, "#schooltravel", "60");
eq(await g.ev(`state.prefs.schoolTravel`), 60, "the ride home is a setting");
const mon = await g.ev(`planDay("2026-12-28").map(i => [i.type, i.at, i.end || ""])`);
const hw = mon.find(i => i[0] === "hw");
ok(hw && hw[1] >= "18:20", "with a 60-minute ride home and swim at 4 (made-up), homework waits until after practice: " + (hw && hw[1]));
ok(/Ride home · home about 4:00 pm/.test(await g.ev(`go({s:"today", d:"2026-12-28"}); document.getElementById("app").textContent`)), "Today shows the ride home");
await g.ev(`go({s:"settings"})`);
await setField(g, 'input[data-set="studyOn"]', true);
await setField(g, "#studystart", "13:00");
await setField(g, "#studyend", "13:45");
await g.click('[data-act="studyday"][data-v="mon"]');
eq(await g.ev(`planDay("2026-12-28").filter(i => i.type === "study" || i.type === "hw").map(i => [i.type, i.at, i.end, i.label])`),
   [["study", "13:00", "13:45", "Study hall: homework"], ["hw", await g.ev(`planDay("2026-12-28").find(i => i.type === "hw").at`), await g.ev(`hhmm(mins(planDay("2026-12-28").find(i => i.type === "hw").at) + 15)`), "Homework: the rest"]],
   "homework goes in study hall first, and only the rest after school");
await g.ev(`state.prefs.hwMin = 45; save()`);
ok(await g.ev(`!planDay("2026-12-28").some(i => i.type === "hw")`), "...none after school when study hall covers it");
ok(!/Study hall/.test(await g.ev(`weekIcs("2026-12-28")`)), "study hall stays out of the calendar file");
await g.ev(`state.prefs.study.on = false; state.prefs.schoolTravel = 0; state.prefs.hwMin = 0; save()`);

/* ---- opponents, and travel for one game ---- */
await g.ev(`go({s:"week", ws:"2026-12-28"})`);
await g.click('[data-act="additem"][data-d="2026-12-31"]');
await g.click('[data-act="addkind"][data-v="game"]');
await setField(g, "#sh-start", "18:00", "input");
await setField(g, "#sh-end", "19:30", "input");
await setField(g, "#sh-vs", "Hawks", "input");
await setField(g, "#sh-travel", "45", "input");
await g.click('[data-act="saveadd"]');
eq(await g.ev(`(() => { const x = booked("2026-12-31").find(i => i.type === "game"); return [eventTitle(x), x.buf]; })()`), ["Game vs Hawks", 45], "a game says who it's against, with its own travel time");
ok(/Game vs Hawks/.test(await text(g, ".week")), "the week shows the opponent");
ok(/SUMMARY:Game vs Hawks/.test(await g.ev(`weekIcs("2026-12-28")`)), "...and so does the calendar file");

/* ---- the day before a game: no heavy workouts, a morning warmup instead ---- */
const warm = await g.ev(`suggestWeek("2026-12-28").filter(x => x.warm)`);
ok(warm.some(x => x.d === "2026-12-30" && x.wid === "s-warmup"), "the day before the game gets the 15-minute morning warmup");
ok(await g.ev(`!suggestWeek("2026-12-28").some(x => x.d === "2026-12-30" && !x.light)`), "...and nothing heavy");
eq(await g.ev(`workoutMinutes(WARMUP)`), 15, "the warmup takes about 15 minutes");
await g.click('[data-act="additem"][data-d="2026-12-30"]');
await g.click('[data-act="addkind"][data-v="workout"]');
eq(await g.ev(`[[...document.querySelectorAll("#sh-w option")].every(o => workoutOf(o.value).light), document.querySelector("#sh-w").value]`), [true, "s-warmup"], "adding a workout the day before: heavy ones are held back, the warmup comes first");
await g.click('[data-act="addall"]');
ok(await g.ev(`[...document.querySelectorAll("#sh-w option")].some(o => !workoutOf(o.value).light)`), "...unless she asks to see them");
await g.click('[data-act="closesheet"]');
await g.click(`[data-act="keep"][data-key="2026-12-30:s-warmup"]`);
ok(await g.ev(`!planDay("2026-12-30").some(i => i.key === "morning") && planDay("2026-12-30").some(i => i.wid === "s-warmup")`), "kept, the warmup takes the morning stretch's place");

/* ---- skipped practice, or no practice ---- */
const swimId = await g.ev(`booked("2026-12-28").find(i => i.name === "Swim").id`);
await g.click(`[data-act="wpractice"][data-d="2026-12-28"][data-id="${swimId}"]`);
await g.click('[data-act="skipentry"][data-why="skipped"]');
eq(await g.ev(`[peekDate("2026-12-28").skip.includes(${JSON.stringify(swimId)}), peekDate("2026-12-28").skipWhy[${JSON.stringify(swimId)}]]`), [true, "skipped"], "I skipped it");
ok(/Skipped: Swim/.test(await text(g, ".week")), "the day shows it was skipped");
const thuId = await g.ev(`booked("2026-12-31").find(i => i.type === "practice").id`);
await g.click(`[data-act="wpractice"][data-d="2026-12-31"][data-id="${thuId}"]`);
await g.click('[data-act="skipentry"][data-why="none"]');
ok(/No practice: /.test(await text(g, ".week")), "No practice today, shown differently");
await g.ev(`window.__t = new Date(2026, 11, 31, 21, 0).getTime()`);
const ps = await g.ev(`practiceStats()`);
eq([ps.skipped, ps.planned - ps.went], [1, 1], "on Progress, the skipped one counts as missed and the no-practice day doesn't count");
await g.ev(`go({s:"progress"})`);
ok(/Practices this month/.test(await text(g, "#app")) && /1 skipped/.test(await text(g, "#app")), "Progress shows practices kept, and skipped");
await g.ev(`go({s:"week", ws:"2026-12-28"})`);
await g.click(`[data-act="unskip"][data-d="2026-12-28"][data-id="${swimId}"]`);
ok(await g.ev(`booked("2026-12-28").some(i => i.id === ${JSON.stringify(swimId)})`), "tapping it puts the practice back");
await g.click('[data-act="additem"][data-d="2026-12-29"]');
await g.click('[data-act="addkind"][data-v="practice"]');
await setField(g, "#sh-start", "06:00", "input");
await setField(g, "#sh-end", "07:00", "input");
await g.click('[data-act="saveadd"]');
const xid = await g.ev(`peekDate("2026-12-29").extras.find(x => x.type === "practice").id`);
await g.click(`[data-act="editextra"][data-d="2026-12-29"][data-id="${xid}"]`);
ok(await has(g, '[data-act="skipextra"][data-why="skipped"]'), "an extra practice can be skipped too");
await g.click('[data-act="skipextra"][data-why="skipped"]');
ok(await g.ev(`!booked("2026-12-29").some(i => i.id === ${JSON.stringify(xid)}) && peekDate("2026-12-29").extras.find(x => x.id === ${JSON.stringify(xid)}).skip === "skipped"`), "...it comes off the day and is counted as skipped");
await g.click(`[data-act="unskipx"][data-d="2026-12-29"][data-id="${xid}"]`);
ok(await g.ev(`booked("2026-12-29").some(i => i.id === ${JSON.stringify(xid)})`), "...and comes back with a tap");

/* ---- meet day: goal times and results ---- */
await g.ev(`window.__t = new Date(2026, 11, 27, 9, 0).getTime(); dateRec("2027-01-02").extras.push({id:"mt1", type:"meet", act:"swim", start:"08:00", end:"12:00", name:"Made-up invitational", vs:"North and East", one:""}); save(); go({s:"today", d:"2027-01-02"})`);
ok(/Made-up invitational vs North and East/.test(await text(g, "#app")) && /Goal times/.test(await text(g, "#app")), "a meet day shows the meet, who's there, and the goal times");
await g.click('[data-act="addresult"][data-d="2027-01-02"]');
eq(await g.ev(`document.querySelector("#sh-meet").value`), "Made-up invitational vs North and East", "writing a time starts with the meet filled in");
await setField(g, "#sh-event", "100 back", "input");
await setField(g, "#sh-time", "1:11.80", "input");
await g.click('[data-act="saveresult"]');
await g.click('[data-act="closesheet"]');
ok(/Your times today/.test(await text(g, "#app")) && /1:11\.80/.test(await text(g, "#app")), "...and the day's times show on Today");
await g.ev(`go({s:"progress"})`);
ok(/1:11\.80/.test(await text(g, "table")), "the goal table's best comes from meet results");

/* ---- lunch, and school lunch off the grocery list ---- */
await g.ev(`go({s:"fuel"})`);
await g.click('[data-act="fcat"][data-v="lunch"]');
eq(await g.ev(`[...document.querySelectorAll(".wgrid .wcard h3")].map(h => h.textContent)`), ["School lunch", "Turkey and cheese bento box", "Cold pesto pasta with chicken", "Hummus and chicken pita"], "Lunch: School lunch, or a home lunch recipe");
const gn = await g.ev(`state.groceries.length`);
await g.click('[data-act="mealsheet"][data-id="school-lunch"]');
ok(/Nothing to buy/.test(await text(g, ".sheet")), "school lunch has nothing to buy");
await setField(g, "#sh-day", "2026-12-29", "input");
await g.click('[data-act="savemeal"]');
eq(await g.ev(`[peekDate("2026-12-29").meals.some(m => m.rid === "school-lunch" && m.slot === "lunch"), state.groceries.length]`), [true, gn], "school lunch goes on the day as lunch, and nothing onto the grocery list");
await g.click('[data-act="fcat"][data-v="all"]');
ok(await has(g, ".mealplan") && /School lunch/.test(await text(g, ".mealplan")), "the week's meal planner shows it");
eq(await g.ev(`(() => { go({s:"today", d:"2026-12-29"}); const t = document.getElementById("app").textContent; go({s:"fuel"}); return /Fuel today[\\s\\S]*Lunch[\\s\\S]*School lunch/.test(t); })()`), true, "and Today's Fuel card shows School lunch too");
await g.click('[data-act="copymeals"][data-d="2026-12-30"]');
eq(await g.ev(`peekDate("2026-12-30").meals.map(m => m.rid)`), ["school-lunch"], "Copy the day before copies the meals");
await g.click('[data-act="copymeals"][data-d="2026-12-30"]');
eq(await g.ev(`peekDate("2026-12-30").meals.length`), 1, "...and never twice");
await g.click('[data-act="pickmeal"][data-d="2026-12-31"]');
await setField(g, "#sh-slot", "dinner", "input");
await setField(g, "#sh-rid", "f-bowl", "input");
await g.click('[data-act="savepick"]');
eq(await g.ev(`peekDate("2026-12-31").meals.map(m => [m.rid, m.slot])`), [["f-bowl", "dinner"]], "+ Add in the planner picks a meal for that day");
await g.ev(`go({s:"today", d:"2026-12-31"})`);
ok(await has(g, '[data-act="copymeals"][data-d="2026-12-31"]'), "Today offers Copy yesterday's meals too");
ok(g.errors.length === 0, "no errors through this round: " + g.errors.join(" | "));
g.close();

process.exit(report("ribbon") ? 0 : 1);
