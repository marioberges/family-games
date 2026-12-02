/* Checks shared by every suite: the zoom lock and orientation. Not a suite of
   its own (test.sh skips it); each game's suite calls checkZoomLock(g, dir).

   The zoom lock is one block of CSS and one of script, the same text in every
   game, so these checks are the same for each. What they cannot tell you is
   whether a real pinch or double-tap zooms: that is only true on the iPad.
   Layout-dependent checks (computed styles) run only where something is laid
   out, i.e. a browser-backed rig, and are skipped under jsdom.
   Every call is awaited, so this works under the jsdom rig and a browser one. */
import fs from "node:fs";
import path from "node:path";

const BLOCK = /\/\* ---- zoom lock: this block is identical in every game ----[\s\S]*?\/\* ---- end zoom lock ---- \*\//g;
const blocks = html => html.match(BLOCK) || [];

export async function checkZoomLock(g, dir, { ok, eq }) {
  const name = path.basename(dir);
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const man = JSON.parse(fs.readFileSync(path.join(dir, "manifest.webmanifest"), "utf8"));

  /* ---- orientation: rotation stays unlocked ---- */
  ok(man.orientation === undefined || man.orientation === "any", `${name}: the manifest does not lock orientation`);
  ok(/<meta name="viewport" content="[^"]*width=device-width[^"]*viewport-fit=cover/.test(html),
     `${name}: viewport is device-width and covers the safe areas`);

  /* ---- the block is there, and is the same text as in every other game ---- */
  const mine = blocks(html);
  eq(mine.length, 2, `${name}: has the zoom-lock CSS and script`);
  const games = path.dirname(dir);
  const odd = fs.readdirSync(games).filter(d => fs.existsSync(path.join(games, d, "index.html"))).filter(d => {
    const theirs = blocks(fs.readFileSync(path.join(games, d, "index.html"), "utf8"));
    return theirs.length && theirs.join("\n") !== mine.join("\n");
  });
  eq(odd, [], `${name}: the zoom-lock block matches every other game's`);

  /* ---- pinch: Safari's gesture events and a scaling two-finger touchmove are
     cancelled; a one-finger touchmove, two fingers not scaling, or the Pencil
     with a hand resting beside it, are not ---- */
  const r = await g.ev(`(() => {
    const host = document.createElement("div"); document.body.appendChild(host);
    const fire = (type, touches, scale) => {
      const e = new Event(type, {bubbles:true, cancelable:true});
      if(touches) Object.defineProperty(e, "touches", {value: [].concat(touches).map(t => typeof t === "string" ? {touchType: t} : {})});
      if(scale !== undefined) Object.defineProperty(e, "scale", {value: scale});
      host.dispatchEvent(e); return e.defaultPrevented;
    };
    const out = {start: fire("gesturestart"), change: fire("gesturechange"), end: fire("gestureend"),
                 pinch: fire("touchmove", [0, 0], 1.4), oneFinger: fire("touchmove", [0], 1), twoStill: fire("touchmove", [0, 0], 1),
                 pencilAndHand: fire("touchmove", ["stylus", "direct"], 1.4)};
    host.remove(); return out; })()`);
  eq(r, {start: true, change: true, end: true, pinch: true, oneFinger: false, twoStill: false, pencilAndHand: false},
     `${name}: pinch is cancelled; one finger, and the Pencil with a hand down, are left alone`);

  /* ---- computed styles: only where there is layout ---- */
  const laid = await g.ev(`document.documentElement.getBoundingClientRect().width > 0`);
  if (laid) {
    eq(await g.ev(`[getComputedStyle(document.documentElement).touchAction, getComputedStyle(document.body).touchAction]`),
       ["manipulation", "manipulation"], `${name}: no double-tap zoom on the page`);
    eq(await g.ev(`[...document.querySelectorAll("input, textarea, select")]
        .filter(el => !/^(range|checkbox|radio|button|submit|reset|color|file|hidden)$/.test(el.type))
        .filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.id || el.className || el.tagName)`),
       [], `${name}: text fields on screen are 16px or more, so focusing one doesn't zoom`);
  }
}

/* For screens a suite opens later: the text fields now on screen are 16px or
   more. A no-op under jsdom. */
export async function checkFieldSizes(g, what, { eq }) {
  if (!(await g.ev(`document.documentElement.getBoundingClientRect().width > 0`))) return;
  eq(await g.ev(`[...document.querySelectorAll("input, textarea, select")]
      .filter(el => !/^(range|checkbox|radio|button|submit|reset|color|file|hidden)$/.test(el.type))
      .filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.id || el.className || el.tagName)`),
     [], `${what}: text fields are 16px or more`);
}
