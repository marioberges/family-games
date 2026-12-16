# Game server — planned change

Status: **skeleton built, not yet proven** (7 Dec 2026). `server/` runs rooms
over WebSockets with Dominican dominoes as the first game, and `pi/` has the
kiosk script. It has only run on a laptop and in tests: not on Fly.io, a real
Pi or a real phone, and nobody has played a game on it yet. Decided with Mario on
7 Dec 2026.
Full setup and design: "Family game server — setup and design" (Claude doc),
<https://claude.ai/artifact/2XNM3zdRExXnvvZ9NktmJK>. This note is the repo's
copy of the plan: what will be added, where it goes, and in what order.

## What it is

A second kind of game, beside the offline iPad PWAs in `games/`. A screen is
the shared table and each phone is a private hand (tiles, cards), so the game
needs a live server. One small Node program in the cloud holds every room's
state and talks to each page over a WebSocket. A Raspberry Pi behind the TV is
an always-on screen for it; phones join by QR code or link, at home or from
anywhere.

## Decisions

- **Server in the cloud, on Fly.io**, at `play.funfamily.games`, so the bare
  domain stays free for a landing page or other things later. Join links read
  `play.funfamily.games/j/CODE`.
  One machine, never stopped when idle, state saved to a volume.
- **The Pi is only a screen**: Chromium in kiosk mode on the server's screen
  page. It runs no server.
- **Rooms** with a short code in the QR code and join link. The home screen
  holds a key that opens a room; any other screen needs the family passcode;
  joining needs only the code.
- **Two links per room, so one device is enough.** Every room has a screen
  link (`/s/CODE`: the board, nothing private) and a hand link (`/j/CODE`: one
  seat's private view). A group with a TV opens the screen there and hands on
  phones. A player with a single device opens both links in two windows or
  tabs and arranges them however they like. The phone page also carries a
  Board view for devices that cannot show two windows. No setup is assumed
  beyond a browser.
- **Host and lobby**: the first phone to join a room is host (picks the game,
  starts, ends, can pass host). The lobby closes when the host taps Start, not
  on a timer. Host gone 60 s promotes the earliest player.
- **Every game is also served from `play.funfamily.games`** (Mario,
  7–8 Dec 2026), by the same server, so the games, their table and couch
  modes, and the server's pages share one address. GitHub Pages keeps
  serving the same games as before (see "Two addresses" below).
- **Same repository**, with a hard boundary (below).

## Modes, not copies

An existing game is never forked to reach the TV. Squiggle, Romp, Lark and the
rest each **gain a table mode, a couch mode, or both** (Mario, 7 Dec 2026).
The point is code reuse: a fix to a game must reach every mode of it, so the
modes can never drift apart and need merging later.

- **One copy of each game's code.** Rules, generators, drawing and saved-data
  handling exist once, in the game's own folder, and every mode uses that
  copy. Squiggle's squiggle-maker, for instance, is not rewritten for the TV.
- **A mode may be its own file.** Table and couch modes can be separate pages
  or scripts beside the offline game (say `games/romp/table.html`) when that
  keeps the offline page simpler, as long as they load the shared code
  instead of copying it. The shared code then moves from inline script into
  a file in the game's folder, precached like Romp's `planck.min.js`. A
  small mode can also stay inside the existing page behind a switch.
- **The offline game stays the default** and keeps working exactly as now,
  with no connection. Its address, install and saved progress don't change.

| Mode | What changes | Needs the server |
|---|---|---|
| Offline (as today) | nothing | no |
| Table | the game joins a room: the TV shows the shared view, each device keeps its private part | yes |
| Couch | the game runs on the TV's browser and reads Bluetooth controllers | no |

What that asks of the games and the server:

- **One shared client block** in every game that offers table mode: joining a
  room, keeping the seat's identity, reconnecting. Identical in every game,
  with a test that fails if copies differ (the zoom-lock block is the
  precedent). Couch mode has its own shared block, for controller input.
- **The game's own folder draws both sides.** In table mode the TV opens the
  game's table page with the room code (screen side), and each
  player's device opens its hand side. Nothing about the game is rewritten in
  `server/`.
- **The server's part is generic for these games**, not one module per game.
  The candidates so far all follow one pattern: each seat sends something
  privately (a drawing, a hum, an answer, a secret rule), the server holds it
  out of everyone else's sight, and the host reveals all of them together or
  passes one on to the next seat. That one room type should cover Squiggle,
  Lark's Telephone and Copy the leader, quiz-show Oath and Hoist, and Hopper's
  "You be the machine". Games built new for the table, such as dominoes, can
  still keep their rules on the server.
- **One address for everything.** Because the games will be served from
  `play.funfamily.games` too, a game's table mode talks to the server on its
  own site: no cross-site connections, and a seat's identity is in the same
  storage the game already uses (namespaced per game, as now).
- **Data that lives on one device travels through the room**, never through
  shared storage: an iPad's doodles reach the TV's Romp by being sent, as
  Squiggle already sends drawings to Romp within one device.
- **Offline first still holds.** A mode's files ship in the game's folder,
  precached as usual; a service worker does not touch WebSocket traffic. If the server cannot be reached, table mode says so and
  the rest of the game carries on.

## Two addresses

Every game will be served from `play.funfamily.games/games/<name>/` by the
same server, and GitHub Pages keeps serving it at `marioberges.github.io`
too (Mario, 7–8 Dec 2026). Both come from the same files in `games/` on
`main`; the repo's "everything relative" rule means nothing in a game changes
to live at either address.

- **No transfer of saved progress.** Mario does not need what is saved at
  the old address carried over. A browser keeps each address's saved data
  and home-screen install separately, so progress made at one never shows at
  the other; the family should pick one icon per game, the new address for
  anyone playing at the table.
- **Table and couch modes work only at `play.funfamily.games`.** A game
  shows the mode buttons only when it is served from there, and hides them
  on Pages, where they would need connections to another site. The game's
  offline play is identical at both addresses. This keeps the server's
  connections same-site only, with no allowlist.
- **One push deploys both.** Pages rebuilds from `main` as today; a GitHub
  Action runs `fly deploy` on the same push, and the image copies `games/`
  beside the server. The two can be a minute or so apart; each game's
  service worker already handles picking up a new build, at either address.
  `CLAUDE.md`'s "Deploying" section gains the Fly.io half when this lands.
- **What Fly.io carries.** First loads and updates at the new address come
  from the Fly.io machine; once a game is installed it still plays offline,
  as now. If the machine is down, installed games keep working, and Pages is
  still there.
- **The catalog** is rendered for both: at Pages as today, and as the
  server's front page at the new address (join a table, open a table, and
  every game), from the same `templates/catalog.html`.

## How the server is written

Borrowed from similar projects; sources and reasons are in
`notes/game-server-prior-art.md`.

- The server sends each page a complete, versioned **snapshot** of what it
  should show. A late or reconnecting page needs no history.
- A timer is sent once, as **the moment it ends**; nothing is sent per second.
- Each game has one function that turns the full state into **what one seat
  may see**. Private data never reaches another player's page.
- Reconnects cover three cases from the start: a grace window that holds the
  seat, a page that rejoins before the server noticed it left, and a phone
  whose tab iOS threw away.
- **Transport, room and game are separate layers.** A game that throws ends
  its round and returns everyone to the lobby; it cannot corrupt the room.
- **Secrets stay out of URLs**: the seat's reconnect secret and the Pi's
  screen key go in the first message, not the address.
- Room codes have **no vowels**, and creating and joining rooms is rate-limited.

Cloudflare Durable Objects (what PartyKit became) was considered as the host
and declined; the server stays a plain Node program on Fly.io so that it can
run anywhere.

## Where it goes

```
games/<name>/            the games — every existing rule applies; table and
                         couch modes are options inside them
server/                  the game server (see server/README.md)
  server.js              HTTP, pages, the socket, saving, timers
  lib/                   ws.js (WebSocket protocol), rooms.js, auth.js, ratelimit.js
  games/<name>/          rule modules for games built new for the table (dominoes),
                         plus the generic room type that existing games' modes use
  public/                the screen page (/s/CODE) and the hand page (/j/CODE)
  test/                  node --test suites
  package.json           scripts only: the server has no dependencies
  Dockerfile, fly.toml   how Fly.io builds and runs it
pi/                      kiosk.sh and the Pi setup steps
.github/workflows/       deploy-server.yml: `fly deploy` on pushes that touch server/
```

## The boundary

The promise in CLAUDE.md — no build step, no dependencies, no server code —
keeps holding for everything under `games/`. The server is the one exception,
and it stays inside `server/`:

- Every game under `games/` works fully without the server. Its table mode
  is an option that needs a connection; choosing it never changes or risks
  the offline game, and the game loads nothing from the server.
- **The server has no dependencies either.** Package installs were not
  available where it was written, and a server built only on Node's standard
  library matches the "still works in five years" rule: the WebSocket protocol
  (`server/lib/ws.js`) and the QR code (`server/public/static/qr.js`) are
  written in the repo and tested (against Node's own WebSocket client, Chrome,
  and an independent QR decoder). If a dependency is ever added,
  `server/node_modules/` must be gitignored: anything committed is published.
- Saved rooms go to `server/data/` when run on a laptop; it is gitignored.
- **No secret is ever committed.** The family passcode and the screen key live
  in Fly.io secrets; the deploy token lives in GitHub Actions secrets. The
  Pi's copy of the screen key is typed onto the Pi, not kept in `pi/`.
- Pages serves the files in `server/` and `pi/` as plain text. That is
  harmless (the repo is public) and nothing links to them.
- The server serves only `games/`, its own `public/` pages and the catalog,
  never the rest of the repo.

## Build order

1. **Server skeleton.** `/health`, rooms, the lobby, the screen page, the phone
   page, seats that survive a reconnect, the host rules, and both links
   working side by side in one browser. Built with four-player Dominican
   dominoes in place of a throwaway game (7 Dec 2026). **Proven only once the
   family has played it**; Mario is trying it first.
2. **Deploy to Fly.io** and attach `play.funfamily.games`. Check from a phone on mobile data.
3. **The Pi**: flash, kiosk script, read-only card. Check the power-cut path.
4. **Deploy on push, and serve the games from `play.funfamily.games` too**
   (see "Two addresses"). Check a few games install and play offline from the
   new address on the iPad. Comes before Squiggle, so table modes are built
   for the address they will run at.
5. **Next game: a table mode for Squiggle, inside Romp** (chosen by Mario,
   7 Dec 2026; not started). **Waits until #24 and #25 are merged** and
   dominoes has been played on the server, and step 4 is done. Everyone finishes the same
   squiggle on their own device at once, and the TV reveals them all
   together. It is the first use of "Modes, not copies" above, so it also
   moves Squiggle's shared code out of Romp's page into a file both modes
   load, and brings the generic room type and the shared client block. Later
   candidates follow.
6. **Then: Lark's Studio at the table** (Mario, 9 Dec 2026; an idea, not
   started). One beat built together: the TV plays it, the host sets tempo
   and song sections, each player adds and edits their own instruments, and
   players either play along live or record onto the song. It also tests
   song sections and keeping time across devices; see
   `notes/lark-studio-together-plan.md`. Song mode in solo Studio comes
   first, as its own PR that needs no server (Mario, 9 Dec 2026). Other candidates, roughly in order:
   Lark's Play together (Telephone and Copy the leader), quiz-show modes for
   Oath and Hoist, and Hopper's "You be the machine". Romp is the one
   candidate for a couch mode.

## Open

- Whether a child who scans first can be bumped as host (a take-over the host
  approves, or the family passcode).
- Whether the TV remote reaches the Pi over HDMI-CEC (a backup, not a dependency).
