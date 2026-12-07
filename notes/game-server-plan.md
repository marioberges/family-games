# Game server — planned change

Status: **skeleton built, not deployed** (7 Dec 2026). `server/` runs rooms
over WebSockets with Dominican dominoes as the first game; `pi/` has the kiosk
script. Neither has run on Fly.io or a real Pi yet. Decided with Mario on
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

- **Server in the cloud, on Fly.io**, at a domain of Mario's (not chosen yet).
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
- **The offline games do not move.** Saved progress and home-screen installs
  are tied to `marioberges.github.io`, so `games/` stays on Pages as it is.
- **Same repository**, with a hard boundary (below).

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
games/<name>/            offline PWAs — unchanged, every existing rule applies
server/                  the game server (see server/README.md)
  server.js              HTTP, pages, the socket, saving, timers
  lib/                   ws.js (WebSocket protocol), rooms.js, auth.js, ratelimit.js
  games/<name>/          one module per server game: rules, state, what each seat may see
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

- Nothing under `games/` may depend on the server, load from it, or stop
  working without it.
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
- Pages will serve the files in `server/` and `pi/` as plain text. That is
  harmless (the repo is public) and nothing links to them.
- A push that touches only `games/` deploys Pages as today and does not
  redeploy the server; a push that touches `server/` does both.
- The catalog links to the server's games from their own section, marked as
  needing a connection, apart from the offline games.

## Build order

1. **Server skeleton.** `/health`, rooms, the lobby, the screen page, the phone
   page, seats that survive a reconnect, the host rules, and both links
   working side by side in one browser. Proven with four-player Dominican
   dominoes in place of a throwaway game (built 7 Dec 2026).
2. **Deploy to Fly.io** and attach the domain. Check from a phone on mobile data.
3. **The Pi**: flash, kiosk script, read-only card. Check the power-cut path.
4. **The next game: Squiggle at the table** (chosen by Mario, 7 Dec 2026; not
   started). Romp's Squiggle already has a pass-it-on mode, so it moves over
   most easily: everyone finishes the same squiggle on their own device at
   once, and the TV reveals them all together. Other candidates, roughly in
   order: Lark's Play together (Telephone and Copy the leader, with each
   turn on its own phone and the reveal on the TV), quiz-show versions of
   Oath and Hoist (clue on the TV, private answers, then the reveal), and
   Hopper's "You be the machine". Romp is the one candidate for controller
   play. The offline games stay as they are; a table version is a new game
   in `server/games/`.
5. **Deploy on push** (the GitHub Action) and the catalog section.
6. Later, only if wanted: an export/import step for saved progress, which is
   what would have to exist before the offline games could move to the
   server's address.

## Open

- Which domain.
- The first game.
- Whether a child who scans first can be bumped as host (a take-over the host
  approves, or the family passcode).
- Whether the TV remote reaches the Pi over HDMI-CEC (a backup, not a dependency).
