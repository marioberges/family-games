# Game server — prior art

Looked up on 7 Dec 2026, before anything was built, so that the server in
`notes/game-server-plan.md` borrows what others have already worked out.
Three pages were read in full (game-night, OpenPartyGames, boardgame.io); the
rest is from search summaries, and none of the code was run. Most of these are
small hobby projects: read them for ideas, do not depend on them.

## Projects with the same shape (a shared screen, phones as hands)

| Project | Worth knowing |
|---|---|
| [game-night](https://github.com/jeremybeutler/game-night) | Node, Express, Socket.IO. The best engineering write-up; most of the ideas below come from it. No licence stated. |
| [OpenPartyGames](https://github.com/asaf-shitrit/openpartygames) | Closest to our rules: the host screen makes the room and shows a code, QR and invite link; the first player to join runs the game from their phone. Daily room cap and per-IP limits on creating and joining. Cloudflare Workers and Durable Objects. **AGPL-3.0: read, do not copy.** |
| [lobby](https://github.com/immannino/lobby) | Go. Room codes use consonants only, so a code cannot spell a word. Create and join are rate-limited per IP because codes are guessable by design. |
| [Party Box](https://github.com/robertsdkyle/vulgarium) | The phone looks a room up over plain HTTP before opening a socket; the reconnect secret travels in the first message, never in the URL; refusals carry a code and clients retry only after an accidental drop. (Page not read in full.) |
| [Party Hall](https://github.com/JonasMerrell/Partygames) | A different split: the server only relays, and all game logic runs in the host screen's browser. Simple, but the screen then knows every hand, so it does not fit tiles and cards. |
| [partyframe](https://github.com/bazimazi/partyframe), [rumpus](https://github.com/rodwilco/rumpus), [KoPlay](https://github.com/alexanderbailey/koplay), [party-pack](https://github.com/CJGCW/party-pack) | More of the same pattern: an authoritative server, a host page, a phone page, a room code. |

## Ideas taken into the plan

1. **Snapshots, not event replay.** The server sends each page a complete,
   versioned snapshot of what it should show. A page that joins late or
   reconnects needs no history.
2. **Deadlines, not ticking timers.** A timer is sent once, as the moment it
   ends. Pages count down on their own; the server sends nothing per second.
3. **A view per seat, made on the server.** Each game has one function that
   turns the full state into what a given seat may see (boardgame.io calls it
   `playerView`). Private data never reaches another player's page.
4. **Reconnect cases to handle from the start:** a grace window that holds a
   seat; a page that rejoins before the server noticed it left (the new
   socket replaces the old one); a phone whose tab was thrown away by iOS and
   comes back as a fresh page with the same stored identity.
5. **A broken game must not break the room.** Transport, room and game are
   separate layers that do not reach into each other; a game that throws ends
   its round and returns everyone to the lobby.
6. **Secrets stay out of URLs.** URLs end up in logs and histories. The seat's
   reconnect secret and the Pi's screen key are sent in the first message, or
   stored by the page after first use, not left in the address.
7. **Room codes without vowels,** so they cannot spell words, and rate limits
   on creating and joining rooms.

## Frameworks considered, and not adopted

- **[boardgame.io](https://github.com/boardgameio/boardgame.io)** (MIT, about
  12.5k stars): turn-based games as plain functions, with hidden state built
  in. Its lobby assumes players only, with no shared screen and no host, and
  it brings its own server stack. We copy the shape of `playerView` and of
  moves as functions, without the dependency.
- **[Colyseus](https://docs.colyseus.io/)**: rooms, seat-holding reconnection
  and per-client state views. Built for real-time action games; more than
  tiles and cards need.
- **PartyKit / PartyServer on Cloudflare Durable Objects**: considered as the
  host instead of Fly.io, and declined (7 Dec 2026). Hosted PartyKit shut down
  on 23 Oct 2026; its successor is a library over Durable Objects in one's own
  Cloudflare account. For: probably free at family scale, each room is its own
  small server that sleeps when idle, no machine or volume to run. Against:
  the server would be written to Cloudflare's interfaces and could not run
  unchanged on a laptop, the Pi or another host; sleeping rooms lose their
  memory, which constrains how state and timers are written; the free plan
  stops hard at its daily limits. We stay with a plain Node program on Fly.io
  because it is the version that survives a change of host. The layering in
  idea 5 keeps a later move to one adapter.

## Controllers and phones as controllers (for `notes/controller-games-plan.md`)

- Browser gamepad support: guides report that Chrome gives PS5 and Switch Pro
  controllers the standard button mapping, including on Linux. Nothing found
  that is specific to a Raspberry Pi, so it still has to be tested there.
- [HappyFunTimes](https://greggman.github.io/hft-gamepad-api) made phones
  appear to a web game as standard gamepads. It is no longer maintained, but
  it shows that "games ask for actions, not buttons" works: the same game can
  take a controller or a phone.
- [AirConsole's guidance](https://developers2.airconsole.com/smartphones-as-controllers)
  for phone controls: do not imitate a d-pad or joystick on glass; make
  buttons as large as possible, label them with what they do, and change the
  layout to fit the moment in the game.
