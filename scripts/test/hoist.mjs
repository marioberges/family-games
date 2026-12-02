import { boot, ok, eq, report } from "./harness.mjs";
import { checkZoomLock } from "./zoomlock.mjs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const GAMES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "games");
const FILE = path.join(GAMES, "hoist", "index.html");

/* Hoist had no suite of its own. This one is small: it boots, draws a card,
   takes an answer, and carries the shared zoom-lock and orientation checks.
   Hoist's script is top level, not an IIFE; the rig probes it all the same. */
const g = await boot(FILE);
await g.ev(`new Promise(r => setTimeout(r, 50))`);    /* init() awaits load() */
ok(g.errors.length === 0, "boots without error: " + g.errors.join(" | "));
eq(await g.ev(`COUNTRIES.length`), 197, "197 countries in the deck");
eq(await g.ev(`document.querySelectorAll(".choice").length`), 4, "four names to choose from");
const right = await g.ev(`current.answer.code`);
await g.click(`.choice[data-code="${right}"]`);
eq(await g.ev(`[answered, state.score > 0]`), [true, true], "the right name scores");
await checkZoomLock(g, path.dirname(FILE), {ok, eq});
g.close();
process.exit(report("hoist") ? 0 : 1);
