// The page's connection to the server: reconnects on its own, with jittered
// back-off, and notices a dead connection that never said goodbye.

export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: fine */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* fine */ } },
};

export function connect({ hello, onMessage, onStatus = () => {} }) {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  let ws = null, attempt = 0, retryTimer = null, pingTimer = null, pongTimer = null;

  function open() {
    clearTimeout(retryTimer); retryTimer = null;
    if (ws && ws.readyState <= 1) return;
    onStatus(attempt ? 'reconnecting' : 'connecting');
    ws = new WebSocket(url);
    ws.onopen = () => {
      attempt = 0;
      onStatus('open');
      ws.send(JSON.stringify(hello()));
      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (ws.readyState !== 1) return;
        ws.send('{"t":"ping"}');
        clearTimeout(pongTimer);
        pongTimer = setTimeout(() => ws.close(), 8000);   // no answer: start again
      }, 20000);
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pong') { clearTimeout(pongTimer); return; }
      onMessage(m);
    };
    ws.onclose = () => {
      clearInterval(pingTimer); clearTimeout(pongTimer);
      onStatus('closed');
      const cap = Math.min(8000, 400 * 2 ** attempt++);
      retryTimer = setTimeout(open, 250 + Math.random() * cap);
    };
    ws.onerror = () => {};
  }

  // A phone waking up: don't wait out the back-off.
  const wake = () => { if (document.visibilityState === 'visible' && (!ws || ws.readyState > 1)) { attempt = 0; open(); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pageshow', wake);
  window.addEventListener('online', wake);

  open();
  return {
    send(m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; },
    hello() { if (ws && ws.readyState === 1) ws.send(JSON.stringify(hello())); },
  };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const TEAM = ['Team 1', 'Team 2'];

// Words for what just happened, shared by the screen and the hands.
export function describe(ev, names) {
  const who = names[ev.s] ?? `Seat ${ev.s + 1}`;
  if (ev.k === 'play') return `${who} played ${ev.t[0]}–${ev.t[1]}`;
  if (ev.k === 'pass') return `${who} passed`;
  if (ev.k === 'bonus') return `${who}: paso corrido! +${ev.pts}`;
  return '';
}

export function resultWords(r, names, opts = {}) {
  const who = names[r.winner] ?? `Seat ${r.winner + 1}`;
  if (r.reason === 'domino') return { head: `Domino! ${who} went out.`, why: '', points: r.points, bonuses: r.bonuses };
  let why;
  if (opts.tranque === 'locker') {
    const locker = names[r.locker], rival = names[(r.locker + 1) % 4];
    why = `${locker} blocked it. ${who} has fewer pips (${r.pips[r.locker]} against ${r.pips[(r.locker + 1) % 4]} for ${locker === who ? rival : locker}).`;
    if (r.pips[r.locker] === r.pips[(r.locker + 1) % 4]) why = `${locker} blocked it; a tie goes to the blocker.`;
  } else {
    const [a, b] = r.teamPips;
    why = a === b ? `Both teams hold ${a} pips; a tie goes to the team that blocked.`
      : `${TEAM[r.team]} holds fewer pips (${r.teamPips[r.team]} against ${r.teamPips[1 - r.team]}).`;
  }
  return { head: 'Tranque! The game is blocked.', why, points: r.points, bonuses: r.bonuses };
}
