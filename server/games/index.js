// Every game the server can run, by id. A game is a set of pure functions
// over plain JSON state:
//   setup(ctx) -> state                      ctx: { rng(n), options }
//   act(state, seat, action, ctx) -> state   a player's move
//   control(state, action, ctx) -> state     the host's moves (e.g. next hand)
//   turn(state) -> seat | null               whose move it is, for computer players
//   bot(state, seat) -> action | null        a computer player's move
//   view(state, seat | null) -> object       what one seat (or the shared screen) may see
// Throw GameError for a move the rules refuse; anything else counts as a bug.
import dominoes from './dominoes/index.js';

export const games = { [dominoes.id]: dominoes };
