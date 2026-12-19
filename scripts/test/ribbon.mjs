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
const brief = d => `planDay(${JSON.stringify(d)}).map(i => i.type === "practice" ? "P " + i.name + " " + i.at : "S " + i.key + " " + i.at)`;

/* ---- boot ---- */
let g = await boot(FILE);
ok(g.errors.length === 0, "boots without error: " + g.errors.join(" | "));
ok(await has(g, ".brand") && await has(g, ".tl"), "Today renders: brand and the day's plan");
await checkZoomLock(g, GAME, { ok, eq });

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
ok(await g.ev(`!Object.values(KINDS).some(k => k.ids.includes("warmup"))`), "after practice there's no warm-up step: she's warm already");
ok(await g.ev(`!Object.values(STRETCHES).some(s => /cross-body|(arm|pull)[^.]* across|elbow overhead|overhead tricep/i.test(s.name + " " + s.how))`),
   "no stretch pulls the arm across the chest or the elbow overhead");
ok(/cross-body|across the chest/i.test(NOTES) && /Left out on purpose/.test(NOTES), "the notes say which shoulder stretches were left out, and why");

/* ---- her week, as she told it on 19 Dec 2026 (21–27 Dec 2026 is Mon–Sun) ---- */
eq(await g.ev(brief("2026-12-21")), ["P Dry land 06:15", "S after-07:15 07:30", "P Swim 17:00", "S after-19:30 19:45"],
   "Monday: dry land and swim, a stretch after each, no morning stretch");
eq(await g.ev(brief("2026-12-22")), ["S morning 07:00", "P Basketball 15:30", "P Swim 17:30", "S after-19:30 19:45"],
   "Tuesday: a free morning gets a stretch; basketball then swim share one after");
eq(await g.ev(brief("2026-12-23")), ["P Basketball 07:15", "S after-08:20 08:35", "P Swim 17:00", "S after-19:30 19:45"],
   "Wednesday: morning basketball, so no morning stretch");
eq(await g.ev(brief("2026-12-24")), ["S morning 07:00", "P Basketball 15:30", "P Dry land 18:00", "S after-19:00 19:15"],
   "Thursday: basketball and dry land an hour apart share one stretch");
eq(await g.ev(brief("2026-12-25")), ["S morning 07:00", "P Starts and turns 17:00", "S after-18:00 18:15"], "Friday: starts and turns");
eq(await g.ev(brief("2026-12-26")), ["S morning 09:00"], "Saturday: free, a later morning stretch");
eq(await g.ev(brief("2026-12-27")), ["S morning 09:00"], "Sunday: free");
eq(await g.ev(`planDay("2026-12-21").find(i => i.key === "after-19:30").ids`), ["latreach", "doorway", "uppertrap"], "after swimming: chest, back and neck");
eq(await g.ev(`planDay("2026-12-22").find(i => i.key === "after-19:30").ids`),
   ["latreach", "doorway", "uppertrap", "calf", "hamstring", "quad", "hipflexor", "pigeon"], "basketball then swim: legs and upper body, in order, no repeats");
eq(await g.ev(`planDay("2026-12-22").find(i => i.key === "after-19:30").label`), "Stretch: legs and hips + chest, back and neck", "the combined stretch says what it covers");
ok(await g.ev(`minutesOf(MORNING) >= 5 && minutesOf(MORNING) <= 12`), "the morning stretch is about 5–12 minutes");

/* ---- Today, on a fixed day ---- */
await g.ev(`go({s:"today", d:"2026-12-22"})`);
eq(await g.ev(`document.querySelectorAll(".slot").length`), 4, "Tuesday shows four slots");
ok(/Tuesday/.test(await text(g, ".daynav")) && /December 22/.test(await text(g, ".daynav")), "the day and date are shown");
ok(/This morning's stretch/.test(await g.ev(`document.body.textContent`)) && /Doorway chest stretch/.test(await g.ev(`document.body.textContent`)), "the next stretch and its list are shown");
await g.click('[data-act="day"][data-n="1"]');
ok(/Wednesday/.test(await text(g, ".daynav")), "the arrow steps to the next day");
await g.click('[data-act="day"][data-n="-1"]');

await g.click('[data-act="did"][data-key="morning"]');
ok(await g.ev(`!!state.days["2026-12-22"].done.morning`), "I did it marks a stretch done");
ok(await has(g, '[data-act="undo"][data-key="morning"]'), "...and it shows as done");
await g.click('[data-act="undo"][data-key="morning"]');
ok(await g.ev(`!state.days["2026-12-22"].done.morning`), "...and can be undone");

/* ---- a stretch session, on a clock the test moves ---- */
await g.ev(`window.__t = 1e12; clock = () => window.__t`);
await g.click('[data-act="start"][data-key="after-19:30"]');
eq(await g.ev(`view.s`), "stretch", "Start opens the session");
eq(await g.ev(`sess.steps.length`), 16, "eight stretches, each side: sixteen holds");
eq(await text(g, ".sess h2"), "Child's pose reach", "it starts with the first stretch");
eq(await text(g, ".sess .side"), "Left side", "...on the left side");
eq(await g.ev(`sess.phase`), "ready", "nothing runs until she taps Start");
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
ok(await g.ev(`!!state.days["2026-12-22"].done["after-19:30"]`), "a finished session marks the stretch done");
ok(/That counts/.test(await text(g, ".sess")), "the finish screen says it counts");
await g.click('[data-act="tab"][data-to="today"]');
ok(await has(g, '[data-act="undo"][data-key="after-19:30"]'), "Today shows it done");
eq(await g.ev(`tickTimer`), 0, "no timer left running after the session");

/* a session stopped halfway leaves nothing behind */
await g.click('[data-act="start"][data-key="morning"]');
await g.click('[data-act="run"]');
await g.click('[data-act="tab"][data-to="today"]');
eq(await g.ev(`[tickTimer, sess, !!state.days["2026-12-22"].done.morning]`), [0, null, false], "Stop for now leaves no timer and no done mark");

/* ---- the log, after a practice ---- */
await g.click('[data-act="log"][data-id="e4"]');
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
eq(await g.ev(`document.querySelector("#hardest").value`), "The 200 kick set", "tapping a feeling doesn't lose what she typed");
await g.click('[data-act="savelog"]');
eq(await g.ev(`(({name, start, end, feel, feelNote, hardest, how, effort}) => ({name, start, end, feel, feelNote, hardest, how, effort}))(state.days["2026-12-22"].logs.e4)`),
   {name:"Swim", start:"17:30", end:"19:30", feel:"Tired", feelNote:"Legs heavy after the game", hardest:"The 200 kick set", how:"Good turns", effort:80},
   "the log saves everything she wrote, with the practice's name and times");
eq(await g.ev(`view.s`), "today", "saving goes back to Today");
ok(/80% effort/.test(await text(g, ".tl")), "Today shows the effort she logged");
await g.click('[data-act="log"][data-id="e4"]');
eq(await g.ev(`[document.querySelector('[data-v="Tired"]').getAttribute("aria-pressed"), document.querySelector("#effort").value]`), ["true", "80"],
   "opening it again shows what she saved");
await g.click('[data-act="tab"][data-to="today"]');
await g.click('[data-act="log"][data-id="e3"]');
ok(/Swim/.test(await text(g, ".hist")) && /80%/.test(await text(g, ".hist")), "the log shows her last sessions");
await g.click('[data-act="tab"][data-to="today"]');

/* ---- it all survives a relaunch ---- */
const saved = await g.ev(`localStorage.getItem(KEY)`);
ok(saved && JSON.parse(saved).v === 1, "saved under ribbon:state:v1 with a version");
g.close();
g = await boot(FILE, { storage: { [KEY]: saved } });
ok(g.errors.length === 0, "boots from saved data: " + g.errors.join(" | "));
eq(await g.ev(`[state.days["2026-12-22"].logs.e4.effort, !!state.days["2026-12-22"].done["after-19:30"]]`), [80, true], "the log and the done stretch are still there");

/* ---- Settings: everything about her week is hers to change ---- */
await g.ev(`go({s:"settings"})`);
eq(await g.ev(`document.querySelectorAll(".entry").length`), 9, "her nine usual practices are listed");
await setField(g, 'input[data-set="estart"][data-id="e4"]', "18:00");
eq(await g.ev(`state.week.tue.find(e => e.id === "e4").start`), "18:00", "a start time can change");
ok((await g.ev(brief("2026-12-22"))).includes("P Swim 18:00"), "...and the plan follows it");
await setField(g, 'input[data-set="estart"][data-id="e4"]', "20:00");
eq(await g.ev(`state.week.tue.find(e => e.id === "e4").end`), "21:00", "a start after the end pushes the end out an hour");
await setField(g, 'input[data-set="actname"][data-id="swim"]', "Swimming");
eq(await g.ev(`state.acts.find(a => a.id === "swim").name`), "Swimming", "an activity can be renamed");
ok(await g.ev(`[...document.querySelectorAll('select[data-set="eact"] option[value="swim"]')].every(o => o.textContent === "Swimming")`),
   "...and the week shows the new name without a repaint");
await setField(g, 'select[data-set="actkind"][data-id="bball"]', "whole");
eq(await g.ev(`state.acts.find(a => a.id === "bball").kind`), "whole", "which stretches follow an activity can change");
await g.click('[data-act="addact"]');
eq(await g.ev(`[state.acts.length, state.acts[4].name, state.acts[4].kind]`), [5, "New activity", "whole"], "a new sport can be added");
await setField(g, 'input[data-set="actname"][data-id="' + await g.ev(`state.acts[4].id`) + '"]', "Volleyball");
await g.click('[data-act="addentry"][data-day="sat"]');
eq(await g.ev(`state.week.sat.length`), 1, "a practice can be added to a free day");
await setField(g, 'select[data-set="eact"][data-day="sat"]', await g.ev(`state.acts[4].id`));
eq(await g.ev(brief("2026-12-26")), ["S morning 09:00", "P Volleyball 16:00", "S after-17:00 17:15"], "the new sport shows up in the plan, with a stretch after");
await g.ev(`window.confirm = () => true`);
await g.click('[data-act="delact"][data-id="dry"]');
eq(await g.ev(`[state.acts.some(a => a.id === "dry"), [...state.week.mon, ...state.week.thu].some(e => e.act === "dry")]`), [false, false],
   "removing an activity takes it out of the week too");
await g.ev(`window.confirm = () => false`);
await g.click('[data-act="delact"][data-id="bball"]');
ok(await g.ev(`state.acts.some(a => a.id === "bball")`), "...but only if she says yes");
await g.click('[data-act="delentry"][data-day="sat"]');
eq(await g.ev(`state.week.sat.length`), 0, "a practice can be removed");
await setField(g, "#mw", "06:45");
eq(await g.ev(`planDay("2026-12-25").find(i => i.key === "morning").at`), "06:45", "the morning stretch time can change");
await setField(g, 'input[data-set="sound"]', false);
eq(await g.ev(`state.prefs.sound`), false, "the beep can be turned off");
const after = JSON.parse(await g.ev(`localStorage.getItem(KEY)`));
eq([after.acts.length, after.prefs.morningWeekday], [4, "06:45"], "settings are saved");
g.close();

/* ---- newer or broken data ---- */
const newer = JSON.stringify({v: 2, acts: [{id:"swim", name:"Swim", kind:"upper"}], week: {}, days: {}, future: {x: 1}});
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

process.exit(report("ribbon") ? 0 : 1);
