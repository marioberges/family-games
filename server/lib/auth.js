// Who may open a room. The home screen (the Pi) holds SCREEN_KEY. Anyone else
// types HOST_PASSCODE once and gets a token their screen keeps. Joining an
// existing room needs only its code, so none of this applies to players.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function eq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
}

export function makeAuth({ screenKey = '', passcode = '' } = {}) {
  // Tokens are signed with a secret derived from both settings, so changing
  // the passcode or the key signs everyone out.
  const secret = createHash('sha256').update(`ffg-token\0${passcode}\0${screenKey}`).digest();
  const sign = (id) => createHmac('sha256', secret).update(id).digest('base64url');
  const newToken = () => { const id = randomBytes(12).toString('base64url'); return `${id}.${sign(id)}`; };
  const validToken = (t) => {
    if (typeof t !== 'string' || t.length > 100) return false;
    const [id, sig] = t.split('.');
    return !!id && !!sig && eq(sig, sign(id));
  };
  const open = !screenKey && !passcode;

  return {
    open,
    // m: the screen's hello message. Returns { ok, home?, token?, error? }.
    check(m) {
      if (screenKey && eq(m.key, screenKey)) return { ok: true, home: true };
      if (validToken(m.token)) return { ok: true };
      if (passcode && typeof m.passcode === 'string') {
        return eq(m.passcode.trim(), passcode) ? { ok: true, token: newToken() } : { ok: false, error: 'wrong-passcode' };
      }
      if (open) return { ok: true };   // local development only: nothing configured
      return { ok: false, error: 'need-passcode' };
    },
  };
}
