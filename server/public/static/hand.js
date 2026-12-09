// A player's own view: join with a name, the lobby (with the host's tools),
// then your tiles. Works on a phone, or in a second window beside the table.
import { connect, store, esc, describe, resultWords, TEAM } from './net.js';
import { boardSVG, tileSVG, lastIndex } from './board.js';

const app = document.getElementById('app');
// Redraw only when something visible changed, so a button never vanishes
// under a finger for an update that changed nothing on this page.
let painted = '';
function paint(html) {
  if (html === painted) return false;
  painted = html;
  app.innerHTML = html;
  return true;
}
const banner = document.getElementById('banner');
const code = ((location.pathname.match(/^\/j\/([A-Za-z]{4})/) || [])[1] || '').toUpperCase();
const seatKey = () => `ffg:seat:${code}`;

let snap = null;
let mode = 'connecting';     // 'name' | 'joined' | 'gone' | 'removed'
let picked = null;           // index of the tile lifted for play
let showBoard = store.get('ffg:show-board') ?? true;
let flash = '';
let pending = false;         // a play was sent and the server has not answered yet

if (!code) {
  askCode();
} else {
  const net = connect({
    hello: () => ({ t: 'hello', role: 'hand', code, member: store.get(seatKey()) || undefined }),
    onStatus: (s) => { banner.hidden = s === 'open' || s === 'connecting'; banner.textContent = 'Reconnecting…'; },
    onMessage: (m) => {
      if (m.t === 'welcome') {
        if (m.member?.secret) store.set(seatKey(), m.member);
        mode = 'joined';
      } else if (m.t === 'need-name') {
        mode = 'name';
      } else if (m.t === 'removed') {
        store.del(seatKey()); mode = 'removed';
      } else if (m.t === 'error') {
        if (m.code === 'no-room') { mode = 'gone'; }
        else { pending = false; flash = m.message || 'That did not work.'; setTimeout(() => { flash = ''; render(); }, 2500); }
      } else if (m.t === 'snap') {
        if (snap && snap.v !== m.v) { picked = null; pending = false; }
        snap = m;
      }
      render();
    },
  });
  window.ffgSend = (m) => net.send(m);
  window.ffgHello = () => net.hello();
}

const send = (m) => window.ffgSend?.(m);
const host = (action, extra = {}) => send({ t: 'host', action, ...extra });

function askCode(msg = '') {
  if (!paint(`<div class="hand"><div class="form-card card"><h1>Join a game</h1>
    <p class="muted">Type the four letters on the table's screen.</p>
    <form id="cf"><input type="text" id="cc" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="CODE" aria-label="Room code" style="text-transform:uppercase;letter-spacing:.3em;font-weight:800">
    <button class="btn">Join</button></form><p class="error-line">${esc(msg)}</p></div></div>`)) return;
  const input = document.getElementById('cc');
  input.focus();
  document.getElementById('cf').onsubmit = (e) => {
    e.preventDefault();
    const c = input.value.toUpperCase().replace(/[^A-Z]/g, '');
    if (c.length === 4) location.href = `/j/${c}`;
  };
}

function render() {
  if (mode === 'gone') return askCode(`There is no table with the code ${code}. Check the screen and try again.`);
  if (mode === 'removed') {
    if (!paint(`<div class="hand"><div class="form-card card"><h1>You left the table</h1>
      <p class="muted">The host took you off the player list.</p>
      <p><button class="btn" id="again">Join again</button></p></div></div>`)) return;
    document.getElementById('again').onclick = () => { mode = 'connecting'; window.ffgHello(); };
    return;
  }
  if (mode === 'name') return renderName();
  if (!snap || !snap.you) return;
  if (snap.phase === 'lobby') return renderLobby();
  return renderGame();
}

function renderName() {
  const playing = snap && snap.phase === 'game';
  if (!paint(`<div class="hand"><div class="form-card card"><h1>What's your name?</h1>
    <p class="muted">Table <span class="code">${esc(code)}</span>${playing ? ' · a game is on: you can watch and play in the next one' : ''}</p>
    <form id="nf"><input type="text" id="nn" maxlength="16" autocomplete="nickname" value="${esc(store.get('ffg:name') || '')}" placeholder="Name" aria-label="Your name">
    <button class="btn">Join</button></form></div></div>`)) return;
  const input = document.getElementById('nn');
  input.focus(); input.select();
  document.getElementById('nf').onsubmit = (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    store.set('ffg:name', name);
    send({ t: 'join', name });
  };
}

function top() {
  const me = snap.you;
  return `<div class="h-top"><span class="me">${esc(me.name)}</span>${me.host ? '<span class="chip host">host</span>' : ''}
    <span class="spacer"></span><span class="muted">Table <span class="code">${esc(snap.code)}</span></span>
    <a href="/s/${esc(snap.code)}" target="_blank" rel="noopener">Open the table view</a></div>
    ${flash ? `<p class="error-line">${esc(flash)}</p>` : ''}`;
}

function renderLobby() {
  const me = snap.you;
  const people = snap.members;
  const hostName = people.find((p) => p.host)?.name;
  const rows = people.map((p, i) => {
    const tools = me.host && p.id !== me.id
      ? `<span class="tools">${i > 0 ? `<button class="btn ghost small" data-move="${p.id}" aria-label="Move ${esc(p.name)} up">↑</button>` : ''}
         ${!p.bot ? `<button class="btn ghost small" data-host="${p.id}">Make host</button>` : ''}
         <button class="btn ghost small" data-remove="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button></span>`
      : (me.host && i > 0 ? `<span class="tools"><button class="btn ghost small" data-move="${p.id}" aria-label="Move ${esc(p.name)} up">↑</button></span>` : '');
    return `<li class="card"><span class="status-dot ${p.here ? 'on' : ''}"></span><span class="name">${esc(p.name)}${p.id === me.id ? ' (you)' : ''}</span>
      ${p.host ? '<span class="chip host">host</span>' : ''}${p.bot ? '<span class="chip">computer</span>' : ''}${tools}</li>`;
  }).join('');
  // Dominoes seats follow this order: 1st and 3rd against 2nd and 4th.
  const seated = people.slice(0, 4);
  const filled = [...seated.map((p) => p.name)];
  while (filled.length < 4) filled.push('computer');
  const teams = [0, 1].map((t) => `<div class="card t${t + 1}"><b>${TEAM[t]}</b><br>${esc(filled[t])} &amp; ${esc(filled[t + 2])}</div>`).join('');
  const games = snap.games.map((g) => `<div class="game-pick card"><h3>${esc(g.name)}</h3><p class="muted" style="margin:0">${esc(g.blurb)}</p>
    ${me.host ? `<button class="btn" data-start="${g.id}">Start ${esc(g.name)}</button>` : ''}</div>`).join('');
  if (!paint(`<div class="hand">${top()}
    ${snap.notice ? `<p class="error-line">${esc(snap.notice)}</p>` : ''}
    <div class="h-status">${me.host ? 'You are the host. Pick a game when everyone is in.' : `Waiting for ${esc(hostName || 'the host')} to start a game.`}</div>
    <div class="section"><h2>Players</h2><ul class="members">${rows}</ul>
      ${me.host ? '<button class="btn ghost small" id="addbot">Add a computer player</button> <button class="btn ghost small" id="shuffle">Shuffle seats</button>' : ''}</div>
    <div class="section"><h2>Teams for dominoes</h2><div class="teams">${teams}</div>
      <p class="muted" style="font-size:.85rem">Empty seats get computer players.${me.host ? ' Use ↑ to change who sits where.' : ''}</p></div>
    <div class="section"><h2>Games</h2>${games}</div></div>`)) return;
  app.querySelectorAll('[data-start]').forEach((b) => { b.onclick = () => host('start', { game: b.dataset.start }); });
  app.querySelectorAll('[data-move]').forEach((b) => { b.onclick = () => host('move', { id: b.dataset.move }); });
  app.querySelectorAll('[data-remove]').forEach((b) => { b.onclick = () => host('remove', { id: b.dataset.remove }); });
  app.querySelectorAll('[data-host]').forEach((b) => { b.onclick = () => { if (confirm('Hand the host role over?')) host('make-host', { id: b.dataset.host }); }; });
  document.getElementById('addbot')?.addEventListener('click', () => host('add-bot'));
  document.getElementById('shuffle')?.addEventListener('click', () => host('shuffle'));
}

function renderGame() {
  const me = snap.you;
  const v = snap.view;
  const names = snap.seats.map((s) => s.name);
  const hostName = snap.members.find((p) => p.host)?.name || 'the host';
  const mySeat = me.seat;
  const watching = mySeat < 0 || !v.you;
  const myTeam = watching ? -1 : mySeat % 2;
  const scores = [0, 1].map((t) => `<div class="s t${t + 1}"><small>${TEAM[t]}${t === myTeam ? ' (you)' : ''}</small>${v.scores[t]} <span class="muted" style="font-weight:600;font-size:.8rem">/ ${v.opts.target}</span></div>`).join('');
  const board = v.line.length ? boardSVG(v.line, v.root, { last: lastIndex(v), half: 6.5 }) : `<span class="muted">${v.phase === 'play' ? 'No tiles down yet' : ''}</span>`;
  let body = '';

  if (v.phase === 'play') {
    const myTurn = !watching && v.turn === mySeat && !pending;
    const lastEv = [...v.events].reverse().find((e) => e.k !== 'bonus');
    const status = watching ? `You're watching. You'll play in the next game.`
      : pending ? 'Playing…'
      : myTurn ? (v.line.length ? 'Your turn!' : `Your turn: you start${v.firstHand ? ' with the double six' : ''}!`)
        : `${esc(names[v.turn])}'s turn${lastEv ? ` · ${esc(describe(lastEv, names))}` : ''}`;
    body += `<div class="h-status ${myTurn ? 'go' : ''}">${status}</div>`;
    if (v.ends) body += `<div class="h-ends">Ends <b>${v.ends[0]}</b> and <b>${v.ends[1]}</b></div>`;
    body += `<div><button class="btn ghost small" id="tb">${showBoard ? 'Hide the table' : 'Show the table'}</button></div>`;
    if (showBoard) body += `<div class="h-board">${board}</div>`;
    if (!watching) {
      const legal = v.you.legal;
      const fits = (t) => legal.find((m) => m.tile[0] === t[0] && m.tile[1] === t[1]);
      body += `<div class="h-tiles ${myTurn ? 'myturn' : ''}">${v.you.hand.map((t, i) => {
        const ok = myTurn && fits(t);
        return `<button class="${ok ? 'ok' : ''} ${picked === i ? 'picked' : ''}" data-i="${i}" ${ok ? '' : 'aria-disabled="true"'}>${tileSVG(t[0], t[1])}</button>`;
      }).join('')}</div>`;
      if (myTurn && picked != null && v.you.hand[picked]) {
        const t = v.you.hand[picked];
        const m = fits(t);
        if (m) {
          const label = (e) => (!v.ends ? `Play ${t[0]}–${t[1]}` : `Play on the ${e === 'L' ? v.ends[0] : v.ends[1]}`);
          body += `<div class="h-play">${m.ends.map((e) => `<button class="btn" data-end="${e}">${label(e)}</button>`).join('')}
            <button class="btn ghost" id="unpick">Back</button></div>`;
        }
      }
    }
  } else {
    const r = v.result;
    const w = resultWords(r, names, v.opts);
    const won = r.team === myTeam;
    if (v.phase === 'matchOver') {
      const t = r.matchWinner;
      body += `<div class="result card t${t + 1}"><h2>${TEAM[t]} wins the match!</h2>
        <p class="big-score" style="font-size:2.6rem">${v.scores[t]} – ${v.scores[1 - t]}</p>
        <p class="muted">${t === myTeam ? 'Well played!' : (watching ? '' : 'Good game!')}</p></div>`;
      body += me.host ? `<div class="h-play"><button class="btn" id="next">Play again</button><button class="btn ghost" id="lobby">Back to the lobby</button></div>`
        : `<div class="h-status">Waiting for ${esc(hostName)}.</div>`;
    } else {
      const bonus = r.bonuses.map((b) => ` and capicú +${b.pts}`).join('');
      body += `<div class="result card"><h2>${esc(w.head)}</h2><p>${esc(w.why)} ${TEAM[r.team]}${won ? ' (you)' : ''} scores <b>${r.points}</b>${bonus}.</p></div>`;
      body += me.host ? `<div class="h-play"><button class="btn" id="next">Next hand</button></div>`
        : `<div class="h-status">Waiting for ${esc(hostName)} to deal the next hand.</div>`;
    }
    body += `<div class="h-board">${board}</div>`;
  }

  if (!paint(`<div class="hand">${top()}<div class="h-scores">${scores}</div>${body}</div>
    ${me.host && v.phase === 'play' ? '<div class="hostbar"><button class="btn ghost small" id="endgame">End this game</button></div>' : ''}`)) return;

  app.querySelectorAll('.h-tiles button.ok').forEach((b) => {
    b.onclick = () => {
      const i = Number(b.dataset.i);
      picked = picked === i ? null : i;      // tap to lift, tap again to put back
      render();
    };
  });
  app.querySelectorAll('[data-end]').forEach((b) => {
    b.onclick = () => {
      const t = v.you.hand[picked];
      picked = null;
      if (send({ t: 'act', action: { type: 'play', tile: t, end: b.dataset.end } })) pending = true;
      render();
    };
  });
  document.getElementById('unpick')?.addEventListener('click', () => { picked = null; render(); });
  document.getElementById('tb')?.addEventListener('click', () => { showBoard = !showBoard; store.set('ffg:show-board', showBoard); render(); });
  document.getElementById('next')?.addEventListener('click', () => host('control', { control: { type: 'next' } }));
  document.getElementById('lobby')?.addEventListener('click', () => host('end'));
  document.getElementById('endgame')?.addEventListener('click', () => { if (confirm('End this game for everyone?')) host('end'); });
}
