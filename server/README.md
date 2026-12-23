# The family game server

Rooms for games played on a shared screen with everyone's own phone as a
private hand. Lives at `play.funfamily.games` (Fly.io). The plan and the
reasons behind it: `../notes/game-server-plan.md`.

**No dependencies.** Node 22 and its standard library only: the WebSocket
server (`lib/ws.js`) and the QR code (`public/static/qr.js`) are written here.
Nothing to install, nothing to update, no lockfile.

## Run it on a laptop

```sh
cd server
npm start                 # http://localhost:3000
npm test                  # rules, rooms, and whole games over real sockets
```

With no `SCREEN_KEY` or `HOST_PASSCODE` set, any screen may open a room (it
says so in the log). Open `http://localhost:3000/screen` in one window and the
link it shows in another, or on a phone on the same Wi-Fi (use the laptop's
address instead of `localhost`).

## Pages

| Address | What it is |
| --- | --- |
| `/` | Join with a code, or open a table |
| `/screen` | Opens a room: the Pi's home room with its key, or a new room after the family passcode |
| `/s/CODE` | The table for room CODE: board and lobby, nothing private |
| `/j/CODE` | One player's hand for room CODE (phone, or a second window) |
| `/health` | `{"ok":true,...}` once the server is up |
| `/ws` | The WebSocket every page uses |

## Settings

| Variable | Meaning |
| --- | --- |
| `PORT` | Default 3000 |
| `DATA_DIR` | Where rooms are saved; `/data` (the volume) on Fly.io |
| `SCREEN_KEY` | Held by the Pi; opens the home room. Set as a Fly secret |
| `HOST_PASSCODE` | Lets any other screen open a room. Set as a Fly secret |

Neither secret is ever committed: this repository is the public Pages site.

## Deploy to Fly.io

First time, from this folder:

```sh
fly launch --no-deploy --copy-config      # keep fly.toml; pick the app name
fly volumes create data --size 1
fly secrets set HOST_PASSCODE='...' SCREEN_KEY="$(openssl rand -base64 24)"
fly deploy
fly scale count 1                         # rooms live in one machine
fly certs add play.funfamily.games        # then add the DNS records it prints
```

After that, `fly deploy` from this folder. A deploy drops every connection for
a few seconds; pages reconnect and games resume from the saved state.

## How it is put together

```
server.js          HTTP, pages, the socket, saving to DATA_DIR, timers
lib/ws.js          WebSocket protocol (text frames, pings, size limit, origin check)
lib/rooms.js       rooms, codes, seats, host rules, reconnects, snapshots, computer players
lib/auth.js        screen key, family passcode, screen tokens
lib/ratelimit.js   per-address limits on opening and joining rooms
games/index.js     the game interface, and the list of games
games/dominoes/    Dominican dominoes: rules.js (pure functions over plain JSON)
public/            the pages: screen, hand, front page; static/ holds their scripts
test/              node --test suites
```

The ideas behind it (snapshots not event replay, a view per seat made on the
server, a broken game cannot break the room, secrets out of URLs, codes
without vowels) are explained in `../notes/game-server-prior-art.md`.

### Adding a game

Write `games/<name>/` with the functions listed in `games/index.js`, add it to
the list there, and give the screen and hand pages a view for it. Rules are
pure functions on plain JSON, so they test without a server (see
`test/dominoes.test.js`).

## Dominoes: the rules as built

From [dobleseis.com's Dominican rules](https://www.dobleseis.com/guides/dominican-dominoes-rules),
with [rdomino.com](https://rdomino.com/reglas) for details that page leaves open.

- Four players, partners opposite; play goes counterclockwise.
- Double-six set, seven tiles each, no boneyard. You must play if you can;
  players who cannot play pass automatically.
- The match's first hand opens with the double six. Later hands are opened by
  the last hand's winner, with any tile.
- **Domino:** the winners score every pip left in the other three hands,
  partner included.
- **Tranque** (blocked): the team holding fewer pips wins; a tie goes to the
  team that blocked. Scored the same way.
- **Capicú:** going out with a non-double that fits both ends (which show
  different numbers) adds 25.
- First team to 200 wins the match.

House options, set when a game starts (`options` in the start message; no
screen for them yet): `target`, `tranque: 'locker'` (rdomino's rule: only the
blocker and the rival on their right are compared), `capicu` points, and
`pasoCorrido` points (off by default).
