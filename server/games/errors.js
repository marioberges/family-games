// A move the rules refuse. The room sends it back to the one player who
// tried it; anything else a game throws is treated as a bug.
export class GameError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}
