# Controller games on the TV — planned affordance

Status: **an idea to design for, nothing built.** Raised by Mario on 7 Dec 2026,
alongside the game server (`notes/game-server-plan.md`, PR #22). No game is
planned for it yet; this note is here so the infrastructure is built with it
in mind.

## What it is

A third way to play, beside the offline iPad games and the screen-plus-phones
games: the game runs entirely on the screen's own browser (the Raspberry Pi
behind the TV), and players hold Bluetooth controllers — PS5 or Nintendo
Switch controllers — paired to the Pi. No phones, and no hidden information:
everything is on the one screen.

| | Offline iPad game | Table game | Couch game |
|---|---|---|---|
| Where the game runs | The iPad | The cloud server | The screen's browser |
| Shared screen | none | TV, or any browser | TV |
| What players hold | the iPad, passed around | a phone each (or a second window) | a controller each |
| Hidden information | pass-the-iPad screens | yes, per phone | no |
| Needs the server to play | no | yes | no |
| Lives in | `games/` | a mode inside a game in `games/`, or a new game in `server/` | a mode inside a game in `games/` |

Table and couch are **modes of existing games that reuse the game's own
code, never copies of it** (Mario, 7 Dec 2026; see "Modes, not copies" in
`notes/game-server-plan.md`). Romp's couch mode may be its own file, but it
runs the same physics, characters and places as the iPad's Romp, so a fix
reaches both.

## How it fits

- **Couch mode lives in the game's folder in `games/`.** It reads
  controllers through the browser's Gamepad API and keeps its state in the
  page, so it stays static under the usual rules, served with the rest of the
  games from `play.funfamily.games`. It also runs on a laptop with a controller or a
  keyboard, which is how it gets tested.
- **The Pi's lobby launches it.** The screen page lists couch games beside the
  table games. Choosing one sends the Pi's browser to the game's
  address; holding one button for a few seconds returns to the lobby.
- **The lobby itself must work from a controller** (d-pad and one button), so
  a couch game can be started with no phone in the room.
- **Games ask for actions, not buttons.** One small input block, identical in
  every couch game (the zoom-lock block is the precedent, with a test that
  fails if copies differ), turns controllers and keys into actions such as
  move, confirm and back, per player. A later source for the same actions is a
  phone page that sends them through the server, so a couch game could be
  played without controllers.
- **Mixed games stay possible:** controllers for what happens on the table,
  phones for private hands.

## What it asks of the infrastructure now

- The screen page's lobby is built to take input from a controller as well as
  from the host's phone.
- The lobby's list of games has a kind per game (table or couch) and, for
  couch games, an address to open.
- The Pi's screen key is remembered by the screen page after the first load,
  so returning from a couch game to the lobby needs no key in the address.
- `pi/` gains the controller pairing steps.

## On the Pi (to be tested, none of it has been run)

- Controllers are paired once over SSH with `bluetoothctl` (pair, trust,
  connect) and reconnect on their own when switched on.
- **Pair with the read-only overlay turned off.** Pairings are saved on the
  card; with the overlay on they are forgotten at the next reboot.
- The browser reports a controller only after a button is pressed on it.
- To measure: input delay over Bluetooth, four controllers at once, Joy-Cons
  used singly, and how smoothly a Pi 4 or 5 draws a 2D game at TV resolution.

## Open

- Which controllers the family will actually use, and how many.
- Whether couch games should also be listed in the iPad catalog (they would
  need a controller or keyboard there).
- The first couch game.
