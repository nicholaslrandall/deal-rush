// Deal Rush client
const COLORS = {
  brown: { label: 'Brown', hex: '#8a5a32', size: 2, rent: [1, 2] },
  lightblue: { label: 'Light Blue', hex: '#8fd3f4', size: 3, rent: [1, 2, 3], dark: 1 },
  pink: { label: 'Pink', hex: '#d6409a', size: 3, rent: [1, 2, 4] },
  orange: { label: 'Orange', hex: '#f28c1e', size: 3, rent: [1, 3, 5] },
  red: { label: 'Red', hex: '#e03131', size: 3, rent: [2, 3, 6] },
  yellow: { label: 'Yellow', hex: '#f5cf1b', size: 3, rent: [2, 4, 6], dark: 1 },
  green: { label: 'Green', hex: '#21a35a', size: 3, rent: [2, 4, 7] },
  darkblue: { label: 'Dark Blue', hex: '#1d4ea8', size: 2, rent: [3, 8] },
  rail: { label: 'Railroad', hex: '#2b2b2b', size: 4, rent: [1, 2, 3, 4] },
  utility: { label: 'Utility', hex: '#a8d08d', size: 2, rent: [1, 2], dark: 1 },
};
const ORDER = Object.keys(COLORS);
const ACT = {
  dealbreaker: { a: '#1d4ea8', a2: '#1d4ea8', d: 'Steal a complete set from any player (incl. buildings).' },
  nope: { a: '#e03131', a2: '#c21f1f', d: 'Cancel an action played against you.' },
  sly: { a: '#21a35a', a2: '#16793f', d: 'Steal a property that is not part of a full set.' },
  forced: { a: '#f28c1e', a2: '#c46a0b', d: 'Swap one of your properties for one of theirs (not in a full set).' },
  debt: { a: '#7444a8', a2: '#5b2f8c', d: 'Force any one player to pay you 5M.' },
  birthday: { a: '#d6409a', a2: '#b02777', d: "It's your party! Every player pays you 2M." },
  passgo: { a: '#2c6aa6', a2: '#1f5287', d: 'Draw 2 extra cards.' },
  house: { a: '#3f8a3a', a2: '#2f6b2b', d: 'Add to a full set: +3M rent. Not railroads/utilities.' },
  hotel: { a: '#b3261e', a2: '#8f1c15', d: 'Add to a full set with a House: +4M rent.' },
  doublerent: { a: '#c99a06', a2: '#9b7604', d: 'Play with a Rent card to double the rent.' },
};
const sum = a => a.reduce((s, c) => s + (c ? c.value || 0 : 0), 0);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const S = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const roomParam = (new URLSearchParams(location.search).get('room') || '').toUpperCase();

let clockOff = 0, sortHand = S.get('dr_sort') !== false;
let seen = new Set(), seenNext = new Set(), firstPaint = true, lastSeq = 0, lastTurn = null, lastWinner = null, prevBank = {};
let ws, lobby = null, V = null, myId = null, botCount = S.get('dr_bots') || 2, sel = new Set(), paySel = new Set(), payKey = '';

// click handler registry: m = main screen, d = modal
const REG = { m: [], d: [] }; let cur = 'm';
function on(fn) { REG[cur].push(fn); return `data-h="${cur}${REG[cur].length - 1}"`; }
document.addEventListener('click', e => {
  const el = e.target.closest('[data-h]'); if (!el) return;
  const k = el.dataset.h, fn = REG[k[0]][+k.slice(1)]; if (fn) { e.preventDefault(); SFX.play(el.classList.contains('card') ? 'flip' : 'tap'); fn(e); }
});

// ---------- networking ----------
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => {
    const s = S.get('dr_session');
    if (s && (!roomParam || roomParam === s.code)) send({ t: 'join', code: s.code, token: s.token, name: S.get('dr_name') || 'Player' });
  };
  ws.onmessage = e => handle(JSON.parse(e.data));
  ws.onclose = () => setTimeout(connect, 1200);
}
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); else toast('Reconnecting…'); }
const move = m => send({ t: 'act', move: m });
function handle(m) {
  if (m.t === 'joined') { myId = m.id; S.set('dr_session', { code: m.code, token: m.token }); history.replaceState(null, '', '?room=' + m.code); }
  else if (m.t === 'state') {
    const wasTurn = V && V.needs === myId;
    lobby = m.room; V = m.game; clockOff = (m.now || Date.now()) - Date.now();
    if (V && V.needs === myId && !wasTurn && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(30);
    render();
  }
  else if (m.t === 'error') {
    toast(m.msg);
    if (m.fatal) { S.set('dr_session', null); lobby = null; V = null; history.replaceState(null, '', location.pathname); render(); }
  }
}
let toastT; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }

// ---------- card rendering ----------
function rentTable(color, compact) {
  const k = COLORS[color];
  return `<div class="rents" style="--b:${k.hex}">${k.rent.map((r, i) => `<div class="rr ${i === k.rent.length - 1 ? 'full' : ''}"><span class="n">${compact ? `<i></i>×${i + 1}` : '<i></i>'.repeat(i + 1)}</span><span class="dl"></span><b class="${k.dark ? 'dark' : ''}">${r}M</b></div>`).join('')}</div>`;
}
function cardHTML(c, cls = '', attrs = '') {
  if (c.id) { if (!firstPaint && !seen.has(c.id) && !/sel/.test(cls)) cls += ' fresh'; seenNext.add(c.id); }
  const v = c.value ? `<div class="cv">${c.value}M</div>` : '';
  if (c.type === 'money')
    return `<div class="card money m${c.value} ${cls}" ${attrs}><div class="inner"><div class="cv">${c.value}M</div><div class="mcirc"><b>${c.value}</b><small>M</small></div><div class="cv br">${c.value}M</div></div></div>`;
  if (c.type === 'prop') {
    const k = COLORS[c.colors[0]];
    return `<div class="card prop ${cls}" ${attrs}><div class="inner">${v}<div class="band ${k.dark ? 'dark' : ''}" style="--b:${k.hex}">${esc(c.name)}</div>${rentTable(c.colors[0])}<div class="rl">Rent</div></div></div>`;
  }
  if (c.type === 'wild') {
    const placed = c.color && !c.any ? `<span class="placedtag">${COLORS[c.color].label}</span>` : '';
    if (c.any) return `<div class="card wild ${cls}" ${attrs}><div class="inner"><div class="band rainbow" style="padding-left:.2em;text-shadow:0 1px 2px #000">Wild</div><div class="desc" style="margin:auto">Property wild card. Use as any color.<br><br>No cash value.</div>${c.color ? `<span class="placedtag">${COLORS[c.color].label}</span>` : ''}</div></div>`;
    const [a, b] = c.colors, A = COLORS[a], B = COLORS[b];
    return `<div class="card wild ${cls}" ${attrs}><div class="inner">${v}<div class="band" style="--b:linear-gradient(100deg,${A.hex} 50%,${B.hex} 50%);text-shadow:0 1px 2px rgba(0,0,0,.6)">Wild</div><div class="wildbody">${rentTable(a, 1)}${rentTable(b, 1)}</div><div class="wildtag">PROPERTY WILD</div>${placed}</div></div>`;
  }
  if (c.type === 'rent') {
    const bg = c.any ? 'class="circ rainbow"' : `class="circ" style="background:linear-gradient(135deg,${COLORS[c.colors[0]].hex} 50%,${COLORS[c.colors[1]].hex} 50%)"`;
    return `<div class="card rent ${cls}" ${attrs}><div class="inner">${v}<div class="actlbl" style="color:#999">ACTION</div><div ${bg}><b>RENT</b></div><div class="desc">${c.any ? 'One player pays you rent for any color you own.' : 'All players pay rent for one of these colors.'}</div></div></div>`;
  }
  const k = ACT[c.action] || ACT.passgo;
  return `<div class="card action ${cls}" ${attrs} style="--a:${k.a};--a2:${k.a2}"><div class="inner">${v}<div class="actlbl">ACTION</div><div class="circ"><b>${esc(c.name)}</b><small>${c.value}M</small></div><div class="desc">${k.d}</div></div></div>`;
}
const backHTML = () => `<div class="card back"><div class="inner"><b>DEAL<br>RUSH</b></div></div>`;
function miniSet(o, color) {
  const g = o.sets[color], k = COLORS[color], full = o.complete.includes(color);
  const cards = g.cards.map(c => { const bg = c.type === 'wild' && !c.any ? `linear-gradient(100deg,${COLORS[c.colors[0]].hex} 50%,${COLORS[c.colors[1]].hex} 50%)` : c.any ? 'conic-gradient(#e03131,#f5cf1b,#21a35a,#1d4ea8,#d6409a,#e03131)' : k.hex;
    return `<i class="${seen.has(c.id) || firstPaint ? '' : 'fresh'}" style="--bg:${bg}" title="${esc(cname(c))}"></i>`; });
  g.cards.forEach(c => seenNext.add(c.id));
  return `<div class="ms ${full ? 'full' : ''}" title="${k.label}">${cards.join('')}${g.house ? '<em>🏠</em>' : ''}${g.hotel ? '<em>🏨</em>' : ''}<span>${Math.min(g.cards.length, k.size)}/${k.size}</span></div>`;
}
function bump(o) { const v = sum(o.bank), was = prevBank[o.id]; prevBank[o.id] = v; return was !== undefined && was !== v ? (v > was ? 'up' : 'down') : ''; }
function stackHTML(p, color, clickable) {
  const g = p.sets[color], k = COLORS[color], full = p.complete.includes(color);
  const items = [...g.cards, g.house, g.hotel].filter(Boolean);
  const off = 0.3, h = `calc(var(--mw)*1.45 + var(--mw)*${off}*${items.length - 1})`;
  return `<div class="stack ${full ? 'full' : ''}" style="height:${h}">${items.map((c, i) => {
    const cl = clickable && c.type === 'wild' && !c.any ? on(() => moveWild(c, color)) : clickable && c.type === 'wild' ? on(() => moveWild(c, color)) : '';
    return cardHTML(c, '', `style="top:calc(var(--mw)*${off}*${i});z-index:${i}" ${cl}`);
  }).join('')}<span class="badge ${full ? 'full' : ''}">${full ? '★ ' : ''}${Math.min(g.cards.length, k.size)}/${k.size}</span></div>`;
}

// ---------- screens ----------
function render() {
  cur = 'm'; REG.m = [];
  const app = $('#app');
  seenNext = new Set(seen);
  app.innerHTML = !lobby ? homeHTML() : !V ? lobbyHTML() : gameHTML();
  seen = seenNext; firstPaint = !V;
  cur = 'd';
  if (V) effects();
}
function getName() { const el = $('#name'); const n = (el ? el.value : S.get('dr_name') || '').trim().slice(0, 16) || 'Player'; S.set('dr_name', n); return n; }
function homeHTML() {
  const fan = [{ type: 'action', action: 'dealbreaker', name: 'Heist', value: 5 }, { type: 'prop', colors: ['darkblue'], name: 'Midnight Bay', value: 4 }, { type: 'money', value: 10 }, { type: 'action', action: 'nope', name: 'Nope!', value: 4 }, { type: 'wild', colors: ['red', 'yellow'], value: 3 }];
  const nameInput = `<input id="name" class="txt" maxlength="16" placeholder="Your name" value="${esc(S.get('dr_name') || '')}" autocomplete="off">`;
  if (roomParam) return `<div class="home"><div class="logo">DEAL<span>RUSH</span></div>
    <div class="panel"><h3>Join room ${esc(roomParam)}</h3>${nameInput}
    <button class="btn primary" ${on(() => send({ t: 'join', code: roomParam, name: getName() }))}>Join game</button>
    <button class="btn" ${on(() => { history.replaceState(null, '', location.pathname); location.reload(); })}>Back</button></div></div>`;
  return `<div class="home">
    <div class="logo">DEAL<span>RUSH</span></div>
    <div class="tag">The fast property card game</div>
    <div class="fan">${fan.map((c, i) => cardHTML(c, '', `style="transform:rotate(${(i - 2) * 9}deg) translateY(${Math.abs(i - 2) * 8}px)"`)).join('')}</div>
    <div class="panel"><h3>Your name</h3>${nameInput}</div>
    <div class="panel"><h3>Play vs bots</h3>
      <div class="chips">${[1, 2, 3, 4].map(n => `<button class="chipbtn ${n === botCount ? 'on' : ''}" ${on(() => { botCount = n; S.set('dr_bots', n); const nm = $('#name').value; render(); $('#name').value = nm; })}>${n}</button>`).join('')}</div>
      <button class="btn primary" ${on(() => send({ t: 'create', name: getName(), bots: botCount, start: true }))}>Play now</button></div>
    <div class="panel"><h3>Play with friends</h3>
      <button class="btn red" ${on(() => send({ t: 'create', name: getName(), bots: 0 }))}>Create a room</button>
      <div class="row"><input id="code" class="txt" maxlength="4" placeholder="CODE" style="text-transform:uppercase;text-align:center;letter-spacing:.2em">
      <button class="btn" ${on(() => { const c = $('#code').value.trim().toUpperCase(); if (c.length === 4) send({ t: 'join', code: c, name: getName() }); else toast('Enter the 4-letter code'); })}>Join</button></div>
      <div class="hint">Create a room, send the link, and add bots to fill empty seats.</div></div>
    <button class="btn" style="background:none;color:var(--muted)" ${on(showRules)}>How to play</button>
  </div>`;
}
function lobbyHTML() {
  const host = lobby.host === myId, url = location.origin + location.pathname + '?room=' + lobby.code;
  const nb = lobby.members.filter(m => m.bot).length;
  return `<div class="home"><div class="logo" style="font-size:34px">DEAL<span style="font-size:40px">RUSH</span></div>
    <div class="panel"><h3>Room code</h3><div class="code">${lobby.code}</div>
      <button class="btn primary" ${on(() => shareLink(url))}>Share invite link</button>
      <div class="hint">${esc(url)}</div></div>
    ${settingsHTML(host)}
    <div class="panel"><h3>Players (${lobby.members.length}/5)</h3>
      ${lobby.members.map(m => `<div class="member"><span class="dot ${m.online ? '' : 'off'}"></span>${m.bot ? '🤖 ' : ''}${esc(m.name)}${m.id === lobby.host ? ' 👑' : ''}<span class="you">${m.id === myId ? 'you' : host && !m.bot ? `<button class="btn small" ${on(() => send({ t: 'kick', id: m.id }))}>Remove</button>` : ''}</span></div>`).join('')}
      ${host ? `<div class="row"><button class="btn small" ${lobby.members.length >= 5 ? 'disabled' : ''} ${on(() => send({ t: 'addBot' }))}>+ Add bot</button><button class="btn small" ${nb ? '' : 'disabled'} ${on(() => send({ t: 'removeBot' }))}>− Remove bot</button></div>
      <button class="btn primary" ${lobby.members.length < 2 ? 'disabled' : ''} ${on(() => send({ t: 'start' }))}>Start game</button>` : `<div class="hint">Waiting for the host to start…</div>`}
    </div>
    <button class="btn" style="background:none;color:var(--muted)" ${on(leave)}>Leave room</button></div>`;
}
async function shareLink(url) {
  try { if (navigator.share) { await navigator.share({ title: 'Deal Rush', text: 'Join my Deal Rush game!', url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied!'); } catch { prompt('Copy this link', url); }
}
function leave() { S.set('dr_session', null); history.replaceState(null, '', location.pathname); location.reload(); }

const nameOf = id => (V.players.find(p => p.id === id) || { name: '?' }).name;
function findCard(id) { for (const p of V.players) for (const c of Object.keys(p.sets)) { const x = p.sets[c].cards.find(k => k.id === id); if (x) return x; } return null; }
const cname = c => !c ? 'a card' : c.type === 'wild' ? `Wild (${COLORS[c.color].label})` : c.name;

function gameHTML() {
  const me = V.players.find(p => p.id === myId);
  const i = V.players.indexOf(me), opps = [...V.players.slice(i + 1), ...V.players.slice(0, i)];
  const myTurn = V.turn === myId, pd = V.pending, canPlay = myTurn && V.phase === 'play' && !pd;
  const stars = n => `<span class="stars">${[0, 1, 2].map(k => `<i class="${k < n ? 'on' : ''}">★</i>`).join('')}</span>`;
  let h = `<div class="game"><div class="opps">${opps.map(o => `<div class="opp ${V.turn === o.id ? 'active' : ''}" ${on(() => showPlayer(o))}>
      <div class="oname">${o.bot ? '🤖 ' : ''}${esc(o.name)}</div>
      <div class="ometa"><span class="backs">${'<i></i>'.repeat(Math.min(o.handCount, 8))}<b>${o.handCount}</b></span><span class="cash ${bump(o)}">$<b>${sum(o.bank)}M</b></span>${stars(o.complete.length)}</div>
      <div class="osets">${ORDER.filter(c => o.sets[c]).map(c => miniSet(o, c)).join('') || '<span class="nothing" style="font-size:11px">No properties yet</span>'}</div>
      <div class="obank">${o.bank.slice().sort((a, b) => b.value - a.value).map(c => `<span class="coin m${c.value}">${c.value}</span>`).join('')}</div>
    </div>`).join('')}</div>`;
  h += `<div class="status"><div class="turnpill ${myTurn ? 'me' : ''}">${myTurn ? 'Your turn' : esc(nameOf(V.turn)) + "'s turn"}${V.phase === 'play' ? ` <span class="plays">${[0, 1, 2].map(k => `<i class="${k < V.playsLeft ? 'on' : ''}"></i>`).join('')}</span>` : ''}</div>
    ${V.deadline ? `<div class="clock ${V.needs === myId ? 'mine' : ''}"><span data-clock>${secsLeft()}</span>s</div>` : ''}
    <div class="logline" ${on(showLog)}>${esc((V.log[V.log.length - 1] || {}).s || '')}</div>
    <button class="mute" ${on(() => { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); if (!SFX.muted) SFX.play('tap'); render(); })}>${SFX.muted ? '🔇' : '🔊'}</button>
    <button class="mute" aria-label="Menu" ${on(showMenu)}>☰</button></div>
    ${V.deadline && V.needs === myId ? `<div class="timebar"><i data-bar></i></div>` : ''}`;
  h += `<div class="table">
    <div class="center"><div class="pile">${V.deckCount ? backHTML() : '<div class="empty"></div>'}<div>${V.deckCount} left</div></div>
      <div class="pile">${V.discardTop ? cardHTML(V.discardTop) : '<div class="empty"></div>'}<div>Discard</div></div></div>
    <div class="mine-h"><span>Your properties ${stars(me.complete.length)}</span><b>${me.complete.length}/3 sets</b></div>
    <div class="sets">${ORDER.filter(c => me.sets[c]).map(c => stackHTML(me, c, canPlay)).join('') || '<span class="nothing">Play property cards to build sets</span>'}</div>
    <div class="mine-h"><span>Your bank</span><b>${sum(me.bank)}M</b></div>
    <div class="bankpile" ${on(() => showCards('Your bank', me.bank))}><div class="amt ${bump(me)}">${sum(me.bank)}M</div><div class="bankmini">${me.bank.map(c => `<span>${c.value}M</span>`).join('') || '<span class="nothing" style="background:none">Empty</span>'}</div></div>
    <div class="mine-h"><span>Turn log</span><button class="linkbtn" ${on(showLog)}>Full log ›</button></div>
    <div class="tlog" ${on(showLog)}>${logHTML(V.log.slice(-10), true)}</div>
  </div>`;
  // waiting / discard bars
  let bar = '';
  if (V.phase === 'discard' && myTurn) {
    const need = V.hand.length - 7;
    bar = `<div class="discardbar"><span>Too many cards — pick ${need} to discard (${sel.size}/${need})</span><button class="btn small" style="background:#fff;color:#222" ${sel.size === need ? '' : 'disabled'} ${on(() => { move({ type: 'discard', cards: [...sel] }); sel.clear(); })}>Discard</button></div>`;
  } else if (pd && V.needs !== myId) {
    bar = `<div class="waitbar"><span class="spin"></span>Waiting for ${esc(nameOf(V.needs))} to ${pd.stage === 'pay' ? 'pay' : 'respond'}…</div>`;
  }
  if (V.phase !== 'discard') sel.clear();
  const hand = sortHand ? V.hand.slice().sort((a, b) => handRank(a) - handRank(b)) : V.hand;
  h += `<div class="handwrap">${bar}<div class="handbar"><span class="lbl">Your hand · ${V.hand.length}</span>
    <button class="btn small ghost" ${on(() => { sortHand = !sortHand; S.set('dr_sort', sortHand); render(); })}>${sortHand ? 'Sorted ✓' : 'Sort'}</button>
    ${canPlay ? `<button class="btn small primary" ${on(endTurn)}>End turn${V.playsLeft ? ` · ${V.playsLeft} left` : ''}</button>` : ''}</div>
    <div class="hand ${canPlay ? '' : 'dim'}">${hand.map(c => cardHTML(c, sel.has(c.id) ? 'sel' : '', on(() => tapHand(c)))).join('')}</div></div></div>`;
  h += promptHTML(me);
  return h;
}

function whoPanel(id, label) {
  const o = V.players.find(p => p.id === id); if (!o) return '';
  return `<div class="who"><div class="who-h"><span>${label}</span><b>${o.bot ? '🤖 ' : ''}${esc(o.name)}</b>
    <span class="backs">${'<i></i>'.repeat(Math.min(o.handCount, 8))}<b>${o.handCount}</b></span><span>$<b>${sum(o.bank)}M</b></span>
    <span class="stars">${[0, 1, 2].map(k => `<i class="${k < o.complete.length ? 'on' : ''}">★</i>`).join('')}</span></div>
    <div class="osets">${ORDER.filter(c => o.sets[c]).map(c => miniSet(o, c)).join('') || '<span class="nothing" style="font-size:12px">No properties yet</span>'}</div>
    <div class="obank">${o.bank.slice().sort((a, b) => b.value - a.value).map(c => `<span class="coin m${c.value}">${c.value}</span>`).join('')}</div>
    <button class="who-more" ${on(() => showPlayer(o))}>See all their cards ›</button></div>`;
}
function promptHTML(me) {
  const pd = V.pending;
  if (V.winner) {
    const host = lobby.host === myId, w = V.winner === myId;
    return `<div class="prompt"><div class="sheet winner"><div class="trophy">${w ? '🏆' : '🎲'}</div><h2>${w ? 'You win!' : esc(nameOf(V.winner)) + ' wins!'}</h2>
      <div class="sub">Three complete property sets.</div><div class="opts">
      ${host ? `<button class="opt primary" ${on(() => send({ t: 'rematch' }))}>Play again</button><button class="opt" ${on(() => send({ t: 'lobby' }))}>Back to lobby</button>` : '<div class="hint">Waiting for the host…</div>'}
      <button class="opt" ${on(leave)}>Leave</button></div></div></div>`;
  }
  if (!pd) return '';
  const actor = nameOf(pd.actor), target = pd.targets[pd.idx];
  const what = pd.kind === 'pay' ? `wants <b>${pd.amount}M</b> from you${pd.reason === 'rent' ? ' in rent' : pd.reason === 'party' ? ' — party time!' : ''}`
    : pd.kind === 'sly' ? `is swiping <b>${esc(cname(findCard(pd.take)))}</b> from you`
    : pd.kind === 'forced' ? `wants to swap your <b>${esc(cname(findCard(pd.take)))}</b> for their <b>${esc(cname(findCard(pd.give)))}</b>`
    : `is pulling a <b>Heist</b> on your <b>${COLORS[pd.color].label}</b> set!`;
  if (pd.stage === 'respond' && pd.responder === myId) {
    const counter = myId !== target;
    const nope = V.hand.find(c => c.action === 'nope');
    return `<div class="prompt"><div class="sheet"><h2>${counter ? `${esc(nameOf(target))} said Nope!` : `${esc(actor)} ${what}`}</h2>
      <div class="sub">${counter ? 'Play your own Nope! to push your action through?' : 'You have a Nope! card. Use it?'}</div>
      ${whoPanel(counter ? target : pd.actor, counter ? 'Blocking you' : 'Coming for you')}
      <div class="big" style="--cw:120px">${cardHTML(nope)}</div>
      <div class="opts"><button class="opt primary" ${on(() => move({ type: 'respond', nope: true }))}>Play Nope!</button>
      <button class="opt" ${on(() => move({ type: 'respond', nope: false }))}>${counter ? 'Let it go' : 'Accept'}</button></div></div></div>`;
  }
  if (pd.stage === 'pay' && target === myId) {
    const key = pd.uid + '-' + pd.idx; if (key !== payKey) { payKey = key; paySel = new Set(); }
    const items = [...me.bank.map(c => ({ c, g: 'Bank' }))];
    for (const col of ORDER) if (me.sets[col]) { const g = me.sets[col]; [...g.cards, g.house, g.hotel].filter(Boolean).forEach(c => items.push({ c, g: COLORS[col].label + (me.complete.includes(col) ? ' ★' : '') })); }
    const pay = items.filter(x => x.c.value > 0), tot = sum(pay.filter(x => paySel.has(x.c.id)).map(x => x.c)), ok = tot >= pd.amount || paySel.size === pay.length;
    const groups = {}; pay.forEach(x => (groups[x.g] = groups[x.g] || []).push(x.c));
    return `<div class="prompt"><div class="sheet"><h2>${esc(actor)} ${what}</h2><div class="sub">Tap cards to pay. No change is given.</div>${whoPanel(pd.actor, 'Paying')}
      ${Object.entries(groups).map(([g, cs]) => `<div class="pgroup"><h4>${esc(g)}</h4><div class="pickgrid">${cs.map(c => cardHTML(c, paySel.has(c.id) ? 'sel' : '', on(() => { paySel.has(c.id) ? paySel.delete(c.id) : paySel.add(c.id); render(); }))).join('')}</div></div>`).join('')}
      <div class="paytotal ${ok ? 'ok' : ''}">${tot}M / ${pd.amount}M</div>
      <div class="opts"><button class="opt primary" ${ok ? '' : 'disabled style="opacity:.4"'} ${on(() => ok && move({ type: 'pay', cards: [...paySel].filter(id => pay.some(x => x.c.id === id)) }))}>Pay ${tot}M</button></div></div></div>`;
  }
  return '';
}

// ---------- modals ----------
function openModal(fn) {
  cur = 'd'; REG.d = [];
  const m = $('#modal'); m.innerHTML = `<div class="backdrop" ${on(closeModal)}></div><div class="sheet">${fn()}</div>`; m.classList.add('open');
}
function closeModal() { const m = $('#modal'); m.classList.remove('open'); m.innerHTML = ''; }
function sheet(title, sub, big, opts) {
  openModal(() => `<h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}${big ? `<div class="big">${big}</div>` : ''}
    <div class="opts">${opts.map(o => `<button class="opt ${o.primary ? 'primary' : ''}" ${on(() => { closeModal(); o.fn(); })}>${o.sw ? `<span class="sw" style="background:${o.sw}"></span>` : ''}${o.label}${o.r ? `<span class="r">${o.r}</span>` : ''}</button>`).join('')}
    <button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Cancel</button></div>`);
}
function showCards(title, cards) {
  openModal(() => `<h2>${esc(title)}</h2><div class="pickgrid" style="margin-top:12px">${cards.map(c => cardHTML(c)).join('') || '<div class="hint">Nothing here.</div>'}</div>
    <div class="opts" style="margin-top:14px"><button class="opt" style="justify-content:center" ${on(closeModal)}>Close</button></div>`);
}
function showPlayer(o) {
  openModal(() => `<h2>${o.bot ? '🤖 ' : ''}${esc(o.name)}</h2><div class="sub">${o.handCount} cards in hand · ${o.complete.length}/3 full sets</div>
    <div class="pgroup"><h4>Properties</h4><div class="sets" style="--mw:70px">${ORDER.filter(c => o.sets[c]).map(c => stackHTML(o, c, false)).join('') || '<div class="hint">None yet</div>'}</div></div>
    <div class="pgroup"><h4>Bank · ${sum(o.bank)}M</h4><div class="pickgrid" style="--cw:56px">${o.bank.map(c => cardHTML(c)).join('') || '<div class="hint">Empty</div>'}</div></div>
    <div class="opts"><button class="opt" style="justify-content:center" ${on(closeModal)}>Close</button></div>`);
}
function showLog() { openModal(() => `<h2>Turn log</h2><div class="tlog full">${logHTML(V.log, false)}</div><div class="opts" style="margin-top:12px"><button class="opt" style="justify-content:center" ${on(closeModal)}>Close</button></div>`); }
function showRules() {
  openModal(() => `<h2>How to play</h2><div class="sub" style="line-height:1.55;color:#dfeee8">
    <b>Goal:</b> be first to collect <b>3 complete property sets</b> of different colors.<br><br>
    <b>Your turn:</b> draw 2 cards (5 if your hand is empty), then play up to <b>3 cards</b>:<br>
    • Put money or action cards in your <b>bank</b><br>• Lay down <b>properties</b><br>• Play <b>actions</b> (Rent, Heist, Swipe…)<br><br>
    End with 7 or fewer cards in hand.<br><br>
    <b>Paying:</b> pay from your bank or properties. No change is given. If you can't cover it, you pay everything you have.<br><br>
    <b>Nope!</b> cancels an action against you, and can be countered by another Nope!<br><br>
    <b>Wilds:</b> tap a wild in your sets on your turn to move it (free).</div>
    <div class="opts"><button class="opt primary" style="justify-content:center" ${on(closeModal)}>Got it</button></div>`);
}
function pick(title, sub, groups, cb) { // groups: [{label, cards:[{card, data}]}]
  openModal(() => `<h2>${title}</h2><div class="sub">${sub}</div>${groups.map(g => `<div class="pgroup"><h4>${esc(g.label)}</h4><div class="pickgrid">${g.cards.map(x => cardHTML(x.card, '', on(() => { closeModal(); cb(x.data); }))).join('')}</div></div>`).join('') || '<div class="hint">Nothing to pick.</div>'}
    <div class="opts"><button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Cancel</button></div>`);
}

// ---------- playing cards ----------
function tapHand(c) {
  const myTurn = V.turn === myId;
  if (V.phase === 'discard' && myTurn) { sel.has(c.id) ? sel.delete(c.id) : (sel.size < V.hand.length - 7 && sel.add(c.id)); render(); return; }
  const big = cardHTML(c);
  if (!myTurn || V.pending || V.phase !== 'play') return sheet(cname(c) === 'Wild' ? 'Wild card' : esc(c.type === 'money' ? c.value + 'M' : c.name), "It's not your turn to play.", big, []);
  const opts = [];
  const bank = { label: `Put in bank`, r: `${c.value}M`, fn: () => move({ type: 'bank', card: c.id }) };
  if (c.type === 'money') opts.push({ ...bank, primary: true });
  else if (c.type === 'prop') opts.push({ label: 'Play property', primary: true, sw: COLORS[c.colors[0]].hex, fn: () => move({ type: 'prop', card: c.id, color: c.colors[0] }) });
  else if (c.type === 'wild') c.colors.forEach((col, i) => opts.push({ label: `Play as ${COLORS[col].label}`, primary: !c.any && i === 0, sw: COLORS[col].hex, fn: () => move({ type: 'prop', card: c.id, color: col }) }));
  else if (c.type === 'rent') { opts.push({ label: 'Charge rent', primary: true, fn: () => playRent(c) }); opts.push(bank); }
  else if (c.action === 'nope' || c.action === 'doublerent') { opts.push({ ...bank, primary: true }); }
  else { opts.push({ label: `Play ${esc(c.name)}`, primary: true, fn: () => playAction(c) }); opts.push(bank); }
  const sub = c.action === 'nope' ? 'Kept in hand, it auto-prompts when someone targets you. Or bank it.' : c.action === 'doublerent' ? 'Use it from the Rent card menu, or bank it.' : `${V.playsLeft} play${V.playsLeft === 1 ? '' : 's'} left this turn`;
  sheet(c.type === 'money' ? `${c.value}M` : c.type === 'wild' ? 'Wild property' : esc(c.name), sub, big, opts);
}
function others() { return V.players.filter(p => p.id !== myId); }
function choosePlayer(title, cb) {
  sheet(title, '', '', others().map(o => ({ label: `${o.bot ? '🤖 ' : ''}${esc(o.name)}`, r: `💰 ${sum(o.bank)}M · ${Object.values(o.sets).reduce((s, g) => s + g.cards.length, 0)} props`, fn: () => cb(o) })));
}
function playAction(c) {
  const me = V.players.find(p => p.id === myId), id = c.id;
  switch (c.action) {
    case 'passgo': case 'birthday': return move({ type: 'play', card: id });
    case 'debt': return choosePlayer('Collect 5M from…', o => move({ type: 'play', card: id, target: o.id }));
    case 'sly': case 'forced': {
      const groups = others().map(o => ({ label: o.name, cards: ORDER.filter(col => o.sets[col] && !o.complete.includes(col)).flatMap(col => o.sets[col].cards.map(card => ({ card, data: { o, card } }))) })).filter(g => g.cards.length);
      if (!groups.length) return toast('No properties available to take');
      return pick(c.action === 'sly' ? 'Swipe which property?' : 'Take which property?', 'Properties in full sets are protected.', groups, ({ o, card }) => {
        if (c.action === 'sly') return move({ type: 'play', card: id, target: o.id, take: card.id });
        const mine = ORDER.filter(col => me.sets[col]).map(col => ({ label: COLORS[col].label, cards: me.sets[col].cards.map(k => ({ card: k, data: k })) }));
        if (!mine.length) return toast("You don't have a property to give");
        pick('Give which of yours?', `In exchange for ${esc(cname(card))}`, mine, give => move({ type: 'play', card: id, target: o.id, take: card.id, give: give.id }));
      });
    }
    case 'dealbreaker': {
      const opts = []; others().forEach(o => o.complete.forEach(col => opts.push({ label: `${esc(o.name)}'s ${COLORS[col].label} set`, sw: COLORS[col].hex, fn: () => move({ type: 'play', card: id, target: o.id, color: col }) })));
      if (!opts.length) return toast('Nobody has a complete set yet');
      return sheet('Heist which set?', 'Steal a complete set, buildings included.', '', opts);
    }
    case 'house': case 'hotel': {
      const ok = me.complete.filter(col => col !== 'rail' && col !== 'utility' && (c.action === 'house' ? !me.sets[col].house : me.sets[col].house && !me.sets[col].hotel));
      if (!ok.length) return toast(c.action === 'house' ? 'Needs a complete set (not railroad/utility)' : 'Needs a complete set with a House');
      if (ok.length === 1) return move({ type: 'play', card: id, color: ok[0] });
      return sheet(`Build ${c.name} on…`, '', '', ok.map(col => ({ label: COLORS[col].label, sw: COLORS[col].hex, fn: () => move({ type: 'play', card: id, color: col }) })));
    }
  }
}
function rentOf(p, col) {
  const g = p.sets[col]; if (!g || !g.cards.length) return 0; const k = COLORS[col];
  let r = k.rent[Math.min(g.cards.length, k.size) - 1]; if (p.complete.includes(col)) { if (g.house) r += 3; if (g.hotel) r += 4; } return r;
}
function playRent(c) {
  const me = V.players.find(p => p.id === myId);
  const cols = c.colors.filter(col => rentOf(me, col) > 0);
  if (!cols.length) return toast("You don't own any properties of these colors");
  const dbl = V.hand.find(x => x.action === 'doublerent') && V.playsLeft >= 2 ? V.hand.find(x => x.action === 'doublerent') : null;
  const fire = (col, target) => {
    const amt = rentOf(me, col), base = { type: 'play', card: c.id, color: col, target };
    if (!dbl) return move(base);
    sheet(`Charge ${amt}M rent`, 'You have a Double Up card (uses 1 extra play).', '', [
      { label: `Double it: ${amt * 2}M`, primary: true, fn: () => move({ ...base, double: dbl.id }) },
      { label: `Just ${amt}M`, fn: () => move(base) }]);
  };
  const afterColor = col => c.any ? choosePlayer(`Who pays ${rentOf(me, col)}M?`, o => fire(col, o.id)) : fire(col);
  if (cols.length === 1) return afterColor(cols[0]);
  sheet('Charge rent for…', c.any ? 'One player pays.' : 'Every other player pays.', '', cols.map(col => ({ label: COLORS[col].label, sw: COLORS[col].hex, r: `${rentOf(me, col)}M`, fn: () => afterColor(col) })));
}
function moveWild(c, from) {
  if (c.type !== 'wild') return;
  sheet('Move wild card', 'Moving a wild is free and doesn\'t use a play.', cardHTML(c), c.colors.filter(col => col !== from).map(col => ({ label: `Move to ${COLORS[col].label}`, sw: COLORS[col].hex, fn: () => move({ type: 'move', card: c.id, color: col }) })));
}

render();
connect();

function effects() {
  const lp = V.lastPlay;
  if (lp && lp.seq > lastSeq) {
    const fresh = lastSeq !== 0; lastSeq = lp.seq;
    if (fresh && !(lp.by === myId && lp.how !== 'play')) spotlight(lp);
    if (fresh) SFX.forPlay(lp);
  }
  const me = V.players.find(p => p.id === myId), bank = me ? sum(me.bank) : 0;
  if (SFX.lastBank !== undefined && bank < SFX.lastBank) SFX.play('lose');
  SFX.lastBank = bank;
  const ask = V.pending && V.needs === myId ? V.pending.uid + V.pending.stage + V.pending.responder : '';
  if (ask && ask !== SFX.lastAsk) SFX.play('alert');
  SFX.lastAsk = ask;
  if (V.hand.length > (SFX.lastHand ?? 99)) SFX.play('deal', V.hand.length - SFX.lastHand);
  SFX.lastHand = V.hand.length;
  if (V.turn !== lastTurn) { const was = lastTurn; lastTurn = V.turn; if (was !== null && V.turn === myId && !V.winner) { const sp = document.getElementById('spot'), busy = sp && sp.classList.contains('show'); setTimeout(() => { if (sp) sp.className = ''; banner('Your turn'); SFX.play('turn'); }, busy ? 1400 : 0); } }
  if (V.winner && V.winner !== lastWinner) { lastWinner = V.winner; confetti(V.winner === myId ? 160 : 60); SFX.play(V.winner === myId ? 'win' : 'lose_game'); }
  if (!V.winner) lastWinner = null;
}
function spotlight(lp) {
  const el = document.getElementById('spot') || Object.assign(document.body.appendChild(document.createElement('div')), { id: 'spot' });
  const who = lp.by === myId ? 'You' : nameOf(lp.by), c = lp.card;
  const verb = lp.how === 'bank' ? `banked ${c.value}M` : lp.how === 'prop' ? 'played a property' : c.action === 'nope' ? 'said NOPE!' : `played ${c.type === 'rent' ? 'Rent' : c.name}`;
  el.innerHTML = `<div class="spotcard">${cardHTML({ ...c, id: undefined })}</div><div class="spotcap"><b>${esc(who)}</b> ${esc(verb)}</div>`;
  el.className = 'show ' + (c.action === 'dealbreaker' || c.action === 'nope' ? 'big' : '') + (lp.how === 'play' ? '' : ' quick');
  el.onclick = () => { el.className = ''; }; clearTimeout(el._t); el._t = setTimeout(() => el.className = '', (lp.how === 'play' ? 2400 : 1300) * (lobby.settings && lobby.settings.speed === 'fast' ? .65 : 1));
}
function banner(text) {
  const el = Object.assign(document.createElement('div'), { className: 'banner', innerHTML: `<span>${text}</span>` });
  document.body.appendChild(el); setTimeout(() => el.remove(), 1600);
}
function confetti(n) {
  const box = Object.assign(document.createElement('div'), { className: 'confetti' });
  const cols = Object.values(COLORS).map(c => c.hex);
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-delay:${Math.random() * .6}s;animation-duration:${2.2 + Math.random() * 1.6}s;--dx:${(Math.random() - .5) * 200}px;--r:${Math.random() * 720}deg`;
    box.appendChild(p);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 4800);
}

// ---------- sound: all synthesized with Web Audio, no files ----------
const SFX = {
  muted: !!S.get('dr_muted'), ctx: null,
  ac() {
    if (!this.ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; this.ctx = new A(); this.master = this.ctx.createGain(); this.master.gain.value = .5; this.master.connect(this.ctx.destination); }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(f, t0, dur, { type = 'sine', vol = .3, to = null, attack = .005 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0;
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + .05);
  },
  noise(t0, dur, { vol = .25, freq = 2000, q = 1, type = 'bandpass', to = null } = {}) {
    const c = this.ctx, n = c.sampleRate * dur, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + t0;
    src.buffer = b; f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = q; g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master); src.start(t);
  },
  play(name, n = 1) {
    if (this.muted || !this.ac()) return;
    const T = this.tone.bind(this), N = this.noise.bind(this);
    switch (name) {
      case 'tap': T(900, 0, .05, { type: 'triangle', vol: .12 }); break;
      case 'tick': T(1400, 0, .06, { type: 'square', vol: .06 }); break;
      case 'flip': N(0, .07, { freq: 3500, q: .8, vol: .35 }); break;
      case 'deal': for (let i = 0; i < Math.min(n, 5); i++) N(i * .09, .08, { freq: 2600 + i * 300, q: .7, vol: .3 }); break;
      case 'place': N(0, .06, { freq: 1200, vol: .35 }); T(180, 0, .12, { vol: .25, to: 90 }); break;
      case 'bank': [1568, 2093].forEach((f, i) => T(f, i * .07, .25, { type: 'triangle', vol: .18 })); N(0, .05, { freq: 6000, vol: .15 }); break;
      case 'cash': [1319, 1568, 2093, 2637].forEach((f, i) => T(f, i * .06, .3, { type: 'triangle', vol: .16 })); N(0, .08, { freq: 5000, vol: .2 }); break;
      case 'lose': T(440, 0, .18, { type: 'square', vol: .07, to: 300 }); T(300, .15, .25, { type: 'square', vol: .07, to: 200 }); break;
      case 'action': T(520, 0, .1, { type: 'sawtooth', vol: .09 }); T(780, .08, .18, { type: 'sawtooth', vol: .09 }); N(0, .15, { freq: 800, to: 4000, vol: .12 }); break;
      case 'rent': [392, 494, 587].forEach((f, i) => T(f, i * .08, .2, { type: 'square', vol: .07 })); break;
      case 'heist': T(110, 0, .7, { type: 'sawtooth', vol: .2, to: 55 }); T(165, 0, .7, { type: 'sawtooth', vol: .12, to: 82 }); N(0, .5, { freq: 300, type: 'lowpass', vol: .5 }); N(.1, .4, { freq: 6000, to: 800, vol: .15 }); break;
      case 'nope': T(150, 0, .35, { type: 'square', vol: .14 }); T(155, 0, .35, { type: 'square', vol: .14 }); T(120, .3, .3, { type: 'square', vol: .12 }); break;
      case 'build': [0, .12].forEach(t => { N(t, .05, { freq: 900, q: 3, vol: .5 }); T(220, t, .08, { vol: .2, to: 120 }); }); T(988, .28, .3, { type: 'triangle', vol: .12 }); break;
      case 'alert': T(880, 0, .12, { type: 'triangle', vol: .18 }); T(880, .16, .12, { type: 'triangle', vol: .18 }); break;
      case 'turn': [523, 659, 784, 1047].forEach((f, i) => T(f, i * .07, .35, { type: 'triangle', vol: .14 })); break;
      case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => T(f, i * .11, .4, { type: 'triangle', vol: .16 })); [262, 392].forEach(f => T(f, .55, 1.2, { type: 'sine', vol: .15 })); break;
      case 'lose_game': [392, 370, 349, 294].forEach((f, i) => T(f, i * .25, .4, { type: 'triangle', vol: .14 })); break;
    }
  },
  forPlay(lp) {
    const c = lp.card;
    if (lp.how === 'bank') return this.play('bank');
    if (lp.how === 'prop') return this.play('place');
    if (c.type === 'rent') return this.play('rent');
    this.play({ dealbreaker: 'heist', nope: 'nope', house: 'build', hotel: 'build', passgo: 'deal', debt: 'cash', birthday: 'cash' }[c.action] || 'action');
  },
};

// ---------- quality of life ----------
const RANK = { money: 0, prop: 1, wild: 2, rent: 3, action: 4 };
function handRank(c) { return RANK[c.type] * 1000 + (c.type === 'prop' || c.type === 'wild' ? ORDER.indexOf(c.colors[0]) * 10 : 0) + (c.type === 'action' ? Object.keys(ACT).indexOf(c.action) * 10 : 0) + (c.value || 0); }
function endTurn() {
  if (V.playsLeft > 0 && V.hand.length) return sheet('End turn?', `You still have ${V.playsLeft} play${V.playsLeft > 1 ? 's' : ''} left.`, '', [{ label: 'End turn', primary: true, fn: () => move({ type: 'end' }) }]);
  move({ type: 'end' });
}
function secsLeft() { return V && V.deadline ? Math.max(0, Math.ceil((V.deadline - (Date.now() + clockOff)) / 1000)) : 0; }
let lastTick = null;
setInterval(() => {
  if (!V || !V.deadline) return;
  const left = secsLeft(), total = (lobby.settings && lobby.settings.timer) || 40;
  document.querySelectorAll('[data-clock]').forEach(e => { e.textContent = left; e.parentElement.classList.toggle('low', left <= 10); });
  document.querySelectorAll('[data-bar]').forEach(e => { e.style.width = Math.max(0, (V.deadline - (Date.now() + clockOff)) / (total * 10)) + '%'; e.classList.toggle('low', left <= 10); });
  if (V.needs === myId && left <= 5 && left > 0 && left !== lastTick) { lastTick = left; SFX.play('tick'); }
}, 200);
const KIND_ICON = { turn: '▶', big: '' };
function logHTML(entries, compact) {
  let out = '', cur = null;
  for (const e of entries) {
    if (e.k === 'turn') { out += `<div class="lt">${compact ? '' : `<span>T${e.n}</span>`}${esc(e.s)}</div>`; cur = e.n; continue; }
    out += `<div class="le ${e.k}">${esc(e.s)}</div>`;
  }
  return out || '<div class="le">Nothing yet.</div>';
}
function settingsHTML(host) {
  const st = lobby.settings || { timer: 40, speed: 'normal' };
  const row = (label, key, opts) => `<div class="setrow"><span>${label}</span><div class="seg">${opts.map(([v, t]) => `<button class="${st[key] === v ? 'on' : ''}" ${host ? on(() => send({ t: 'settings', [key]: v })) : 'disabled'}>${t}</button>`).join('')}</div></div>`;
  return `<div class="panel"><h3>Game settings${host ? '' : ' (host)'}</h3>
    ${row('Turn timer', 'timer', [[0, 'Off'], [30, '30s'], [40, '40s'], [60, '60s'], [90, '90s']])}
    ${row('Bot speed', 'speed', [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast']])}</div>`;
}
function showMenu() {
  const host = lobby.host === myId;
  openModal(() => `<h2>Menu</h2><div class="sub">Room ${esc(lobby.code)} · Turn ${V.turnNo || 1}</div>
    ${settingsHTML(host).replace('class="panel"', 'class="panel flat"')}
    <div class="opts" style="margin-top:12px">
      <button class="opt" ${on(() => { closeModal(); showLog(); })}>📜 Turn log</button>
      <button class="opt" ${on(() => { closeModal(); showRules(); })}>❓ How to play</button>
      <button class="opt" ${on(() => { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); closeModal(); render(); })}>${SFX.muted ? '🔊 Turn sound on' : '🔇 Mute sound'}</button>
      <button class="opt" ${on(() => { closeModal(); shareLink(location.origin + location.pathname + '?room=' + lobby.code); })}>🔗 Share room link</button>
      ${host ? `<button class="opt" ${on(() => { closeModal(); confirmSheet('Restart the game?', 'Everyone gets a fresh deal. The current game is lost.', 'Restart game', () => send({ t: 'rematch' })); })}>🔄 Restart game</button>
      <button class="opt" ${on(() => { closeModal(); confirmSheet('Back to lobby?', 'Ends this game so you can change players or bots.', 'Back to lobby', () => send({ t: 'lobby' })); })}>🏠 Back to lobby</button>` : ''}
      <button class="opt danger" ${on(() => { closeModal(); confirmSheet('Leave the game?', 'You can rejoin from the same device with the room link.', 'Leave', leave); })}>🚪 Leave game</button>
      <button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Close</button></div>`);
}
function confirmSheet(title, sub, label, fn) { sheet(title, sub, '', [{ label, primary: true, fn }]); }
