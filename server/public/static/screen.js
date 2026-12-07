// The shared screen: the lobby with its QR code, then the table.
// /screen opens a room (the Pi's home room with its key, or any room after
// the family passcode); /s/CODE shows an existing room, nothing private.
import { connect, store, esc, describe, resultWords, TEAM } from './net.js';
import { qrSVG } from './qr.js';
import { boardSVG, backSVG, tileSVG, lastIndex } from './board.js';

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
const pathCode = (location.pathname.match(/^\/s\/([A-Za-z]{4})/) || [])[1];
let creating = !pathCode;

// The home screen's key arrives once in the address's #fragment (which never
// reaches the server or its logs), is kept, and is wiped from the address.
const frag = new URLSearchParams(location.hash.slice(1));
if (frag.get('key')) { store.set('ffg:screen-key', frag.get('key')); history.replaceState(null, '', location.pathname); }
if (frag.has('kiosk') || store.get('ffg:screen-key')) document.body.classList.add('kiosk');

let code = pathCode ? pathCode.toUpperCase() : null;
let snap = null;
let passcode = null;
let gate = null;          // 'need' | 'wrong' | 'gone'

const net = connect({
  hello: () => (creating
    ? { t: 'hello', role: 'screen', create: true, key: store.get('ffg:screen-key') || undefined,
        token: store.get('ffg:screen-token') || undefined, passcode: passcode ?? undefined }
    : { t: 'hello', role: 'screen', code }),
  onStatus: (s) => { banner.hidden = s === 'open' || s === 'connecting'; banner.textContent = 'Reconnecting…'; },
  onMessage: (m) => {
    if (m.t === 'welcome') {
      code = m.code; gate = null; passcode = null;
      if (m.token) store.set('ffg:screen-token', m.token);
      // A room opened with the passcode: keep its address, so a reload shows
      // the same room instead of opening another.
      if (creating && !store.get('ffg:screen-key')) { creating = false; history.replaceState(null, '', `/s/${code}`); }
      else if (!creating && pathCode !== code) history.replaceState(null, '', `/s/${code}`);
    } else if (m.t === 'snap') {
      snap = m; render();
    } else if (m.t === 'error') {
      if (m.code === 'need-passcode' || m.code === 'wrong-passcode') { gate = m.code === 'wrong-passcode' ? 'wrong' : 'need'; store.del('ffg:screen-token'); renderGate(); }
      if (m.code === 'no-room') { gate = 'gone'; renderGate(); }
    }
  },
});

try { navigator.wakeLock?.request('screen').catch(() => {}); } catch { /* not offered */ }
document.addEventListener('visibilitychange', () => {
  try { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}); } catch { /* fine */ }
});

const joinURL = () => `${location.origin}/j/${code}`;
const prettyURL = () => `${location.host}/j/<span class="code">${esc(code)}</span>`;

function renderGate() {
  if (gate === 'gone') {
    if (!paint(`<div class="gate card"><h1>This table has closed</h1>
      <p class="muted">There is no room with the code ${esc(code)} any more.</p>
      <p><a class="btn" href="/screen">Open a new table</a></p></div>`)) return;
    return;
  }
  if (!paint(`<div class="gate card"><h1>Open a table</h1>
    <p class="muted">Type the family passcode once. This screen remembers it.</p>
    <form id="pf"><input type="text" id="pc" autocomplete="off" placeholder="Passcode" aria-label="Family passcode">
    <button class="btn">Open</button></form>
    <p class="error-line">${gate === 'wrong' ? 'That passcode is not right.' : ''}</p></div>`)) return;
  document.getElementById('pf').onsubmit = (e) => {
    e.preventDefault();
    passcode = document.getElementById('pc').value;
    net.hello();
  };
}

function render() {
  if (!snap) return;
  if (snap.phase === 'lobby' || !snap.view) return renderLobby();
  return renderTable();
}

function renderLobby() {
  const people = snap.members;
  const host = people.find((p) => p.host);
  const list = people.map((p) => `<li class="card"><span class="status-dot ${p.here ? 'on' : ''}"></span>${esc(p.name)}${p.host ? ' <span class="chip host">host</span>' : ''}${p.bot ? ' <span class="chip">computer</span>' : ''}</li>`).join('');
  if (!paint(`<div class="screen"><div class="s-top"><div class="s-brand">Fun Family Games</div></div>
    <div class="lobby">
      <div class="qr-big">${qrSVG(joinURL())}</div>
      <div>
        <h1>${people.length ? 'Who else is playing?' : 'Scan to play'}</h1>
        <p class="url">or go to ${prettyURL()}</p>
        ${people.length ? `<ul>${list}</ul>` : ''}
        <p class="hint muted">${host ? `${esc(host.name)} is the host and picks the game on their phone.` : 'The first person to join picks the game.'}</p>
        ${snap.notice ? `<p class="notice">${esc(snap.notice)}</p>` : ''}
      </div>
    </div></div>`)) return;
}

// Seats around the table: seat 0 at the bottom, then counterclockwise.
function renderTable() {
  const v = snap.view;
  const names = snap.seats.map((s) => s.name);
  const lastPlayAt = v.events.map((e) => e.k).lastIndexOf('play');
  const passed = new Set(v.events.slice(lastPlayAt + 1).filter((e) => e.k === 'pass').map((e) => e.s));
  const seats = snap.seats.map((s, i) => {
    const backs = Array.from({ length: v.counts[i] }, backSVG).join('');
    const tag = passed.has(i) && v.phase === 'play' ? '<div class="tag pass">passed</div>'
      : `<div class="tag">${s.bot ? 'computer' : (s.here ? '' : 'away')}</div>`;
    return `<div class="seat t${(i % 2) + 1} ${v.turn === i ? 'turn' : ''}" data-pos="${i}">
      <div class="who">${esc(s.name)}</div><div class="backs">${backs}</div>${tag}</div>`;
  }).join('');
  const lastEv = [...v.events].reverse().find((e) => e.k !== 'bonus') || null;
  const ticker = v.phase === 'play' && lastEv ? `<div class="ticker">${esc(describe(lastEv, names))}</div>`
    : (v.phase === 'play' && !v.line.length ? `<div class="ticker">${esc(names[v.turn])} starts${v.firstHand ? ' with the double six' : ''}</div>` : '');
  const board = v.line.length ? boardSVG(v.line, v.root, { last: lastIndex(v), half: 13 })
    : `<div class="empty">Hand ${v.handNo}</div>`;
  if (!paint(`<div class="screen"><div class="s-top">
      <div class="s-brand">Dominoes</div>
      <div class="s-scores">${[0, 1].map((t) => `<div class="s-score t${t + 1}">${v.scores[t]}<small>${TEAM[t]} · to ${v.opts.target}</small></div>`).join('')}</div>
      <div class="s-join"><div class="qr">${qrSVG(joinURL())}</div><div>Watch or join next game<br>${prettyURL()}</div></div>
    </div>
    <div class="table">${seats}<div class="board-wrap">${board}</div>${ticker}${overlay(v, names)}</div></div>`)) return;
}

function overlay(v, names) {
  if (v.phase === 'play' || !v.result) return '';
  const r = v.result;
  const host = snap.members.find((p) => p.host);
  const w = resultWords(r, names, v.opts);
  if (v.phase === 'matchOver') {
    const t = r.matchWinner;
    const who = snap.seats.map((s, i) => (i % 2 === t ? s.name : null)).filter(Boolean).join(' and ');
    return `<div class="overlay"><div class="panel card t${t + 1}" style="text-align:center">
      <h2>${TEAM[t]} wins!</h2><p class="sub">${esc(who)}</p>
      <div class="big-score">${v.scores[t]} – ${v.scores[1 - t]}</div>
      <p class="foot muted">${host ? `${esc(host.name)} can start a new match or go back to the lobby.` : ''}</p></div></div>`;
  }
  const rows = r.hands.map((h, i) => `<div class="row t${(i % 2) + 1}">
      <div><span class="chip team">${TEAM[i % 2]}</span> ${esc(names[i])}${i === r.winner ? ' ★' : ''}</div>
      <div class="tiles">${h.map((t) => tileSVG(t[0], t[1])).join('') || '<span class="muted">out</span>'}</div>
      <div class="pts">${r.pips[i]}</div></div>`).join('');
  const bonus = r.bonuses.map((b) => ` + capicú ${b.pts}`).join('');
  return `<div class="overlay"><div class="panel card">
    <h2>${esc(w.head)}</h2>
    <p class="sub">${esc(w.why)} ${TEAM[r.team]} scores <b>${r.points}</b>${bonus}.</p>
    <div class="rows">${rows}</div>
    <p class="foot muted">${host ? `Waiting for ${esc(host.name)} to deal the next hand.` : ''}</p></div></div>`;
}
