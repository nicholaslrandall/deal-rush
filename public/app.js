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
const SHORT_COLOR = {
  brown: 'Brown', lightblue: 'Lt Blue', pink: 'Pink', orange: 'Orange', red: 'Red',
  yellow: 'Yellow', green: 'Green', darkblue: 'Dk Blue', rail: 'Rail', utility: 'Util'
};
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
// Bank cards grouped by what they're worth, biggest first: [[10, [card]], [5, [card, card]], ...]
const byValue = cs => [...new Set(cs.map(c => c.value))].sort((a, b) => b - a).map(v => [v, sortCards(cs.filter(c => c.value === v))]);
const sum = a => a.reduce((s, c) => s + (c ? c.value || 0 : 0), 0);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const S = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const TABLE_STYLES = { classic: 'Classic', stars: 'Galaxy', realms: 'Realms', magic: 'Wizardry' };
function applyStyle(id) {
  document.documentElement.dataset.theme = id;
  document.querySelectorAll('[data-style-id]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.styleId === id));
  });
}
const savedStyle = S.get('dr_style');
applyStyle(typeof savedStyle === 'string' && Object.hasOwn(TABLE_STYLES, savedStyle) ? savedStyle : 'classic');

function stylePicker() {
  return `<fieldset class="table-styles"><legend>Deck &amp; table</legend><div>
    ${Object.entries(TABLE_STYLES).map(([id, label]) =>
      `<button type="button" data-style-id="${id}" aria-pressed="${document.documentElement.dataset.theme === id}" ${on(() => {
        applyStyle(id);
        S.set('dr_style', id);
        keepName(render);
      })}>${label}</button>`).join('')}
  </div></fieldset>`;
}

let roomParam = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
// A saved game never gets in the way when the page opens. If the server says it's still going (see onopen), the home page
// shows a Rejoin card; if not, it's forgotten. Invite and create links always go where they say.
// (Reconnecting after a dropped connection, while the game is on screen, still happens automatically.)
let askResume = (() => { try { const s = JSON.parse(localStorage.getItem('dr_session')); return !!(s && s.code); } catch { return false; } })(), inGame = false;
// A refresh of the tab you were playing in (same tab, same room) reconnects straight away; only old links and new tabs ask.
try { const s = JSON.parse(localStorage.getItem('dr_session')), live = sessionStorage.getItem('dr_live'); if (s && s.code && live === s.code && (!roomParam || roomParam === s.code) && !/mode=/.test(location.search)) { askResume = false; inGame = true; roomParam = ''; } } catch { }
// A shared link says where to go, so it never asks: your own table opens straight away, any other table shows its Join screen.
let savedLive = false, linkFrom = null; // the saved game you still have while joining another table from a link
if (askResume && roomParam) {
  const s = JSON.parse(localStorage.getItem('dr_session')); askResume = false;
  if (s.code === roomParam) { inGame = true; roomParam = ''; } else linkFrom = s;
}

// ---------- Nick's Nexus link: ?nx=<token>&nxname=<name>&nxhub=<url>&mode=bots|create ----------
const NXQ = window.NexusParams || new URLSearchParams(location.search), NEXUS_HUB = 'https://nicks-nexus.com';
// Only our own hub may be named in a link: it receives your sign-in token and is where Home goes.
const okHub = h => /^(https:\/\/((www\.)?nicks-nexus\.com|nicks-nexus[\w-]*\.vercel\.app)|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(h || '') ? h : '';
let startMode = NXQ.get('mode') === 'create' ? NXQ.get('mode') : null, nxCard = S.get('dr_card');
const LEARN = NXQ.get('mode') === 'learn' && !roomParam; // offline "Learn to play" tutorial
const LEVELS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], levelName = d => (LEVELS.find(x => x[0] === d) || [, 'Normal'])[1];
let botDiff = LEVELS.some(x => x[0] === S.get('dr_diff')) ? S.get('dr_diff') : 'normal';
(() => {
  const t = NXQ.get('nx'), nm = NXQ.get('nxname'), d = NXQ.get('diff'), hub = okHub(NXQ.get('nxhub'));
  if (hub) S.set('dr_hub', hub);
  if (d && LEVELS.some(x => x[0] === d)) { botDiff = d; S.set('dr_diff', d); }
  if (t && hub) { S.set('dr_nx', { t, hub }); if (nm) S.set('dr_name', nm.slice(0, 16)); }
  if (t || startMode || ['bots','menu'].includes(NXQ.get('mode'))) history.replaceState(null, '', location.pathname + (roomParam ? '?room=' + roomParam : ''));
})();
// back to the hub: the nxhub we were sent from, else the public hub
const hubUrl = () => (okHub((S.get('dr_nx') || {}).hub) || okHub(S.get('dr_hub')) || NEXUS_HUB) + '/';
const hubBtn = () => `<a class="nx-home" href="${esc(hubUrl())}">🏠 Nexus</a>`;
const diffTag = id => { const m = lobby && lobby.members.find(x => x.id === id); return m && m.bot && m.diff ? `<span class="dtag ${m.diff}">${levelName(m.diff)}</span>` : ''; };
async function loadCard() {
  const nx = S.get('dr_nx'); if (!nx || !okHub(nx.hub)) return;
  try {
    const r = await fetch(nx.hub + '/api/card?t=' + encodeURIComponent(nx.t), { signal: AbortSignal.timeout(3000) });
    if (r.ok) { nxCard = await r.json(); S.set('dr_card', nxCard); S.set('dr_name', nxCard.name.slice(0, 16)); if (!lobby) render(); }
    else if (r.status === 404) { S.set('dr_nx', null); S.set('dr_card', null); nxCard = null; }
  } catch { }
}
// a member's hero picture + level badge
function face(id) {
  const m = lobby && lobby.members.find(x => x.id === id), c = m && m.card;
  if (!c) return '';
  return `<img class="nx-av" src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer"><span class="nx-lv" title="Level ${c.level}">${c.level}</span>`;
}
const lvTag = id => { const m = lobby && lobby.members.find(x => x.id === id); return m && m.card ? `<span class="nx-lvl" title="Nexus level">LV${m.card.level}</span>` : ''; };

let clockOff = 0, sortHand = S.get('dr_sort') !== false, fanDealt = false;
let seen = new Set(), seenNext = new Set(), firstPaint = true, lastSeq = 0, lastTurn = null, wasPassing = false, lastWinner = null, prevBank = {};
let ws, lobby = null, V = null, myId = null, botCount = S.get('dr_bots') || 2, sel = new Set(), paySel = new Set(), payKey = '';

// Click handlers live in a list per screen region, so a region can be left alone when its HTML hasn't changed.
// d = modal, p = raised card, app = home and lobby, the rest are parts of the table (see render)
const REG = { d: [] }; let cur = 'd';
function on(fn) { REG[cur].push(fn); return `data-h="${cur}:${REG[cur].length - 1}"`; }
document.addEventListener('click', e => {
  const el = e.target.closest('[data-h]'); if (!el) return;
  const [r, i] = el.dataset.h.split(':'), fn = REG[r] && REG[r][i]; if (fn) { e.preventDefault(); SFX.play(el.classList.contains('card') ? 'flip' : 'tap'); fn(e); }
});

// ---------- networking ----------
function connect() {
  // Served through nicks-nexus.com/deal-rush (a proxy that can't carry sockets): talk to the game server directly
  const wsHost = location.pathname.startsWith('/deal-rush') ? 'deal-rush.onrender.com' : location.host;
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + wsHost + '/ws');
  ws.onopen = () => {
    const s = S.get('dr_session');
    if (inGame && s) return send({ t: 'join', code: s.code, token: s.token, name: S.get('dr_name') || 'Player' }); // connection dropped mid-game
    if ((askResume || linkFrom) && !savedLive && s && !LEARN) return send({ t: 'check', code: s.code, token: s.token, snap: savedSnap(s) }); // is the saved game still going?
    ready();
  };
  const ready = () => {
    if (startMode && savedLive) { // a Create link while another game is still going: bot games are kept for later, live ones need a yes
      const s = S.get('dr_session'), snap = S.get('dr_snap');
      if (!okToLeave()) { startMode = null; return render(); }
      if (!S.get('dr_competitive') && snap && snap.code === s.code) { S.set('dr_parked', { session: s, snapshot: snap }); S.set('dr_session', null); }
      return startFromHub();
    }
    if (startMode && !S.get('dr_parked')) return startFromHub();
    if (S.get('dr_parked')) render();
  };
  ws.onmessage = e => {
    const m = JSON.parse(e.data); if (m.t !== 'check') return handle(m);
    savedLive = m.alive;
    if (!m.alive) { askResume = false; linkFrom = null; S.set('dr_session', null); S.set('dr_competitive', false); S.set('dr_snap', null); } // over or abandoned: forget it
    ready(); if (!lobby) keepName(render);
  };
  ws.onclose = () => setTimeout(connect, 1200);
}
function send(m) {
  if (LEARN) return tutSend(m);
  if(['create','join','restore','leave','check'].includes(m.t))m.access=window.NexusAccess;
  if ((m.t === 'create' || m.t === 'join') && S.get('dr_nx')) { m.nx = S.get('dr_nx').t; if (nxCard) m.card = { name: nxCard.name, level: nxCard.level, avatar: nxCard.avatar }; }
  if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; }
  toast('Reconnecting…'); return false;
}
const move = m => send({ t: 'act', move: m });
let restoring = false, snapT = 0, snapNew = null;
// Writing storage blocks the page, so keep only the newest snapshot and save it once the table has been drawn.
function saveSnap() { clearTimeout(snapT); snapT = 0; if (snapNew) { try { localStorage.setItem('dr_snap', JSON.stringify(snapNew)); } catch { } snapNew = null; } }
addEventListener('pagehide', saveSnap);
function handle(m) {
  if (m.t === 'joined') { if (linkFrom) leaveOldTable(m.code); if(S.get('dr_parked')?.session?.code===m.code)S.set('dr_parked',null); restoring = false; askResume = false; inGame = true; myId = m.id; S.set('dr_session', { code: m.code, token: m.token }); try { sessionStorage.setItem('dr_live', m.code); } catch { } history.replaceState(null, '', '?room=' + m.code); }
  else if (m.t === 'state') {
    if (m.snap) { snapNew = { code: m.room.code, snap: m.snap }; snapT ||= setTimeout(saveSnap, 150); }
    const wasTurn = V && V.needs === myId;
    lobby = m.room; V = m.game;
    if(!LEARN) S.set('dr_competitive',!!(V && !V.winner && !soloWithBots())); clockOff = (m.now || Date.now()) - Date.now();
    if (V && V.needs === myId && !wasTurn && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(30);
    render();
  }
  else if (m.t === 'error' && linkFrom) toast(m.msg); // that link didn't work: the saved game is untouched, and Back returns to it
  else if (m.t === 'error') {
    if (sent) { sent = null; marks(); } // that play was refused: the card goes back
    // server restarted (e.g. an update): bring our game back from the sealed snapshot
    saveSnap(); const s = S.get('dr_session'), snap = savedSnap(s);
    if (m.msg === 'Room not found' && s && snap && !restoring) { restoring = true; toast('Restoring your game…'); return send({ t: 'restore', snap, token: s.token }); }
    restoring = false;
    toast(m.msg);
    if (m.fatal) { if (s && S.get('dr_parked')?.session?.code === s.code) S.set('dr_parked', null); S.set('dr_session', null); lobby = null; V = null; history.replaceState(null, '', location.pathname); render(); }
  }
}
function savedSnap(s) { const x = S.get('dr_snap'); return s && x && x.code === s.code ? x.snap : null; }
let toastT; function toast(s, ms = 2400) { const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }

// ---------- card rendering ----------
function rentTable(color, compact) {
  const k = COLORS[color];
  return `<div class="rents" role="group" aria-label="${esc(k.label)} rent" style="--b:${k.hex}">${k.rent.map((r, i) => `<div class="rr ${i === k.rent.length - 1 ? 'full' : ''}"><span class="n">${compact ? `<i></i>×${i + 1}` : '<i></i>'.repeat(i + 1)}</span><span class="dl"></span><b class="${k.dark ? 'dark' : ''}">${r}M</b></div>`).join('')}</div>`;
}
function cardTitle(c) {
  const theme = document.documentElement.dataset.theme;
  if (c.type === 'money') return currencies[theme] || c.name;
  if (LEARN && c.type === 'prop') return c.name; // the coach calls cards by these names
  return deckTitles[theme]?.[cardSlot(c)] || c.name;
}
// One illustration per kind of card (see ART_CHOICE in decks.js).
const cardSlot = c => pickedSlot(c, ART_CHOICE[document.documentElement.dataset.theme]);
function deckArt(c, named = true) {
  const theme = document.documentElement.dataset.theme;
  if (!deckTitles[theme]) return '';
  const slot = cardSlot(c);
  const caption = named && c.type !== 'prop' ? cardTitle(c) : '';
  const tile = slot % 16;
  const style = `--scene:url(decks/${theme}-${Math.floor(slot / 16)}.webp?v=6);--x:${tile % 4};--y:${Math.floor(tile / 4)}`;
  return `<div class="deck-art" style="${style}">${caption ? `<span>${esc(caption)}</span>` : ''}</div>`;
}
function cardHTML(c, cls = '', attrs = '') {
  if (c.id) { if (!firstPaint && !seen.has(c.id) && !/sel/.test(cls)) cls += ' fresh'; seenNext.add(c.id); CARDS.set(c.id, c); if (!/data-cid/.test(attrs)) attrs += ` data-cid="${esc(c.id)}"`; }
  const v = c.value ? `<div class="cv">${c.value}M</div>` : '';
  if (c.type === 'money')
    return `<div class="card money m${c.value} ${cls}" ${attrs}><div class="inner"><div class="cv">${c.value}M</div>${deckArt(c)}<div class="mcirc"><b>${c.value}</b><small>M</small></div><div class="cv br">${c.value}M</div></div></div>`;
  if (c.type === 'prop') {
    const k = COLORS[c.colors[0]];
    return `<div class="card prop ${cls}" ${attrs}><div class="inner">${v}<div class="band ${k.dark ? 'dark' : ''}" style="--b:${k.hex};font-size:${fitName(cardTitle(c))}em">${esc(cardTitle(c))}</div>${deckArt(c)}${rentTable(c.colors[0])}<div class="rl">Rent</div></div></div>`;
  }
  if (c.type === 'wild') {
    if (c.any) return `<div class="card wild ${cls}" ${attrs}><div class="inner"><div class="band rainbow" style="padding-left:.2em;text-shadow:0 1px 2px #000">${c.color ? `Wild · ${esc(SHORT_COLOR[c.color])}` : 'Wild'}</div>${deckArt(c)}<div class="desc" style="margin:auto">Property wild card. Use as any color.<br><br>No cash value.</div>${c.color ? `<span class="placedtag">${COLORS[c.color].label}</span>` : ''}</div></div>`;
    const [a, b] = c.colors, A = COLORS[a], B = COLORS[b];
    return `<div class="card wild ${cls}" ${attrs}><div class="inner">${v}<div class="band" style="--b:linear-gradient(100deg,${A.hex} 50%,${B.hex} 50%);text-shadow:0 1px 2px rgba(0,0,0,.6)">${c.color ? `Wild · ${esc(SHORT_COLOR[c.color])}` : 'Wild'}</div>${deckArt(c)}<div class="wildbody">${rentTable(a, true)}${rentTable(b, true)}</div><div class="wildtag">${c.color ? esc(COLORS[c.color].label) : 'PROPERTY WILD'}</div></div></div>`;
  }
  if (c.type === 'rent') {
    const themed = !!deckTitles[document.documentElement.dataset.theme];
    const bg = c.any ? 'class="circ rainbow"' : `class="circ" style="background:linear-gradient(135deg,${COLORS[c.colors[0]].hex} 50%,${COLORS[c.colors[1]].hex} 50%)"`;
    return `<div class="card rent ${c.any ? 'any' : ''} ${cls}" ${attrs}><div class="inner">${v}<div class="actlbl" style="color:#999">ACTION</div>${themed ? '' : deckArt(c)}<div ${bg}><b>RENT</b></div><div class="desc">${c.any ? 'One player pays you rent for any color you own.' : 'All players pay rent for one of these colors.'}</div></div></div>`;
  }
  const k = ACT[c.action] || ACT.passgo;
  return `<div class="card action ${cls}" ${attrs} style="--a:${k.a};--a2:${k.a2}"><div class="inner">${v}<div class="actlbl">ACTION</div>${deckArt(c)}<div class="circ"><b>${esc(c.name)}</b><small>${c.value}M</small></div><div class="desc">${k.d}</div></div></div>`;
}
function fitName(n) { const w = Math.max(...n.split(/\s+/).map(x => x.length)); return Math.min(.86, 5.6 / Math.max(w, 1)).toFixed(3); }
const CARDS = new Map(); // every card drawn on screen, by id, for the zoom preview
const backHTML = () => `<div class="card back"><div class="inner"><b>DEAL<br>RUSH</b></div></div>`;

// ---------- property sets: one look everywhere ----------
const WILD_ANY = 'conic-gradient(from 90deg,#e03131,#f5cf1b,#21a35a,#1d4ea8,#d6409a,#e03131)';
const wildBg = c => c.any ? WILD_ANY : `linear-gradient(135deg,${COLORS[c.colors[0]].hex} 50%,${COLORS[c.colors[1]].hex} 50%)`;
const setCount = (p, color) => `${Math.min(p.sets[color].cards.length, COLORS[color].size)}/${COLORS[color].size}`;
const setColors = p => ORDER.filter(c => p.sets[c]);
// A set is one tile: its color, how many it has, the card names, and the rent it earns.
function setHTML(p, color, { move, hit } = {}) {
  const g = p.sets[color], k = COLORS[color], full = p.complete.includes(color);
  const row = c => {
    const fresh = seen.has(c.id) || firstPaint ? '' : 'fresh', wild = c.type === 'wild', can = move && wild; seenNext.add(c.id); CARDS.set(c.id, c);
    const bonus = c.action === 'house' ? '+3M' : c.action === 'hotel' ? '+4M' : '';
    return `<div data-cid="${esc(c.id)}" class="set-r ${fresh} ${hit === c.id ? 'hit' : ''}" ${can ? `${on(() => raise(c, color))} role="button" tabindex="0" aria-label="Move your Wild out of ${esc(k.label)}"` : ''}>${deckArt(c, false)}${wild ? `<i style="background:${wildBg(c)}"></i>` : ''}<span>${esc(wild ? 'Wild' : cardTitle(c))}</span>${can ? '<b>⇄</b>' : bonus ? `<b>${bonus}</b>` : ''}</div>`;
  };
  return `<div class="set ${full ? 'full' : ''} ${k.dark ? 'dark' : ''} ${hit === color ? 'hit' : ''}" style="--c:${k.hex}">
    <div class="set-h"><span>${esc(SHORT_COLOR[color])}</span><b>${setCount(p, color)}</b></div>
    <div class="set-b">${[...g.cards, g.house, g.hotel].filter(Boolean).map(row).join('')}</div>
    <div class="set-f"><span>Rent</span><b>${rentOf(p, color)}M</b></div></div>`;
}
// Rivals on a phone get just the color and the count. Tap the rival for the rest.
const chipHTML = (p, color) => `<span class="set-chip ${p.complete.includes(color) ? 'full' : ''} ${COLORS[color].dark ? 'dark' : ''}" style="--c:${COLORS[color].hex}" aria-label="${esc(COLORS[color].label)} ${setCount(p, color)}">${setCount(p, color)}</span>`;
const billsHTML = p => byValue(p.bank).map(([v, same]) => `<span class="bill m${v}">${v}${same.length > 1 ? `<small>×${same.length}</small>` : ''}</span>`).join('');
const cashHTML = (p, label) => `<div class="cash ${sum(p.bank) ? '' : 'zero'}">${label ? `<small>${label}</small>` : ''}<b>${sum(p.bank)}M</b></div>`;
// Everything one player has on the table, for the rival and holdings sheets
function holdings(p) {
  return `<section class="hold"><div class="hold-h"><b>${esc(p.name)}</b>${lvTag(p.id)}${diffTag(p.id)}<span>★ ${p.complete.length}/3</span><span>${p.handCount} card${p.handCount === 1 ? '' : 's'} in hand</span></div>
    <div class="sets">${setColors(p).map(c => setHTML(p, c)).join('') || '<div class="t-empty">No properties yet</div>'}</div>
    <div class="hold-b">${cashHTML(p, 'Bank')}${billsHTML(p)}</div></section>`;
}

// ---------- drawing ----------
const PHONE = () => innerWidth < 860, CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const painted = {}; // the HTML each region shows now
// Draw one region of the screen, but only touch the page when its HTML really changed.
function paint(el, name, fn) {
  const was = cur; cur = name; REG[name] = [];
  const html = fn(), key = html.replace(/ fresh\b/g, ''); cur = was;
  if (painted[name] === key) return false;
  painted[name] = key;
  const keep = [...el.querySelectorAll('[data-keep]')].map(e => [e.scrollTop, e.scrollHeight - e.scrollTop - e.clientHeight < 40]);
  const f = el.contains(document.activeElement) ? document.activeElement : null, caret = f && f.id === 'chatin' ? f.selectionStart : null;
  const again = f && (f.id ? '#' + f.id : f.dataset.cid ? `[data-cid="${f.dataset.cid}"]` : f.dataset.h ? `[data-h="${f.dataset.h}"]` : '');
  el.innerHTML = html;
  el.querySelectorAll('[data-keep]').forEach((e, i) => { e.scrollTop = e.dataset.keep === 'end' && (!keep[i] || keep[i][1]) ? e.scrollHeight : keep[i] ? keep[i][0] : 0; });
  const back = again && el.querySelector(again); if (back) { back.focus({ preventScroll: true }); if (caret !== null) try { back.setSelectionRange(caret, caret); } catch { } }
  return true;
}
const REGIONS = ['top', 'seats', 'mid', 'mine', 'dock', 'hand', 'side', 'prompt'];
let shell = '';
function render() {
  const app = $('#app');
  if (!V) {
    shell = ''; for (const k in painted) delete painted[k];
    if (pend) lower(true);
    seenNext = new Set(seen); cur = 'app'; REG.app = [];
    const ae = document.activeElement, focus = ae && ae.id;
    app.innerHTML = lobby ? lobbyHTML() : LEARN ? '<div class="home"><div class="logo">DEAL<span>RUSH</span></div><div class="tag">Setting up the table…</div></div>' : homeHTML();
    cur = 'd'; seen = seenNext; firstPaint = true;
    if (focus) document.getElementById(focus)?.focus();
    return;
  }
  const mode = SIDE() + (PHONE() ? ' phone' : '');
  if (shell !== mode) {
    shell = mode; for (const k in painted) delete painted[k];
    app.innerHTML = `<div class="t-wrap ${mode}"><div class="tb"><header class="t-top"></header><section class="t-seats"></section><section class="t-mid"></section><section class="t-mine" data-pid="${esc(myId)}"></section><section class="t-hand"><div class="dock"></div><div class="t-held"></div></section></div><aside class="t-side"></aside></div><div class="t-prompt"></div>`;
  }
  seenNext = new Set(seen);
  if (!picking()) sel.clear();
  else if (firstPaint && !sel.size) { const kept = S.get('dr_picks'); if (kept && kept.hand === handKey()) sel = new Set(kept.ids); } // phones reload the page when you leave the browser: your picks come back
  const el = { top: '.t-top', seats: '.t-seats', mid: '.t-mid', mine: '.t-mine', dock: '.dock', hand: '.t-held', side: '.t-side', prompt: '.t-prompt' };
  let moved = false, tall = false;
  for (const r of REGIONS) if (paint($(el[r]), r, DRAW[r])) { moved = true; if (r !== 'top' && r !== 'mid' && r !== 'prompt') tall = true; if (r === 'prompt') delete painted.paybar; }
  if ($('.paybar')) paint($('.paybar'), 'paybar', payBar);
  seen = seenNext; firstPaint = false; prevGone();
  pendSync();
  marks();
  if (tall) fit();
  if (moved) zoomSync();
  app.classList.toggle('busy', !!app.querySelector('.prompt, .ask, .pause'));
  tick();
  effects();
  if (LEARN) tutPaint();
}
// forget remembered cards that left the screen, so a card coming back to your hand is dealt in again
function prevGone() { const on = new Set([...document.querySelectorAll('#app [data-cid]')].map(e => e.dataset.cid)); for (const id of seen) if (!on.has(id)) seen.delete(id); }
// Which cards are picked, raised or blocked is shown with classes, so choosing one never redraws the row.
function marks() {
  const pay = V.pending && V.pending.stage === 'pay', up = pend && !pend.from ? pend.card.id : sent;
  if (picking() && !LEARN) S.set('dr_picks', { hand: handKey(), ids: [...sel] });
  document.querySelectorAll('.t-held .card').forEach(k => {
    const id = k.dataset.cid; k.classList.toggle('sel', sel.has(id)); k.classList.toggle('up', id === up);
    if (picking()) k.setAttribute('aria-pressed', sel.has(id)); else k.removeAttribute('aria-pressed');
  });
  if (pay) document.querySelectorAll('.prompt .card').forEach(k => { const x = paySel.has(k.dataset.cid); k.classList.toggle('sel', x); k.setAttribute('aria-pressed', x); });
}
// Share the height out: every set stays readable first, then the hand opens up, then the deck grows.
function fit() {
  if (!V) return;
  const tb = $('.tb'), sets = $('.t-mine .sets'); if (!tb) return;
  const levels = ['', 'slim', 'slim four', 'tight', 'bare'], set = (b, l) => { b.classList.remove('slim', 'four', 'three'); if (l) b.classList.add(...l.split(' ')); };
  if (!PHONE()) { // laptops: card names wherever they fit
    const over = b => b.scrollHeight > b.clientHeight + 1, seats = [...document.querySelectorAll('.t-seat .sets')];
    set(sets, ''); if (over(sets)) set(sets, 'slim');
    for (const l of ['', 'three', 'slim']) for (const b of seats) if (!l || (over(b) && (l !== 'three' || b.clientWidth > 280))) set(b, l);
    return;
  }
  const n = V.hand.length, rows = Math.max(1, Math.ceil(n / 4)), k = Math.max(3, Math.ceil(n / rows)), held = $('.t-held');
  const cw = Math.min(116, Math.floor((innerWidth - 20 - 6 * (k - 1)) / k)), full = Math.round(cw * 1.45) + 8;
  let peek = 62, last = 86, pile = 48;
  tb.classList.remove('tight', 'bare'); sets.style.maxHeight = '';
  const used = () => $('.t-top').offsetHeight + $('.t-seats').offsetHeight + $('.dock').offsetHeight + $('.t-myhead').offsetHeight + 46;
  const left = () => tb.clientHeight - used() - (rows - 1) * peek - last - pile * 1.45;
  let need = 0, room = 0;
  for (const l of levels) { if (l === 'tight') { tb.classList.add(l); last = 64; pile = 40; } else if (l === 'bare') { tb.classList.add(l); peek = 55; last = 60; pile = 16; } else set(sets, l); need = sets.scrollHeight; room = left(); if (need <= room) break; }
  if (need > room) sets.style.maxHeight = Math.max(46, room) + 'px'; // a table this full scrolls
  let spare = Math.max(0, room - need - 6);
  const grow = (from, to, each) => { const by = Math.min(to - from, spare / each); spare -= by * each; return Math.floor(from + by); };
  last = grow(last, full, 1); if (rows > 1) peek = grow(peek, full, rows - 1); pile = grow(pile, 84, 1.45);
  held.style.cssText = `--cw:${cw}px;--peek:${peek}px;--last:${last}px`;
  $('.t-mid').style.setProperty('--cw', pile + 'px');
}
let fitFrame;
addEventListener('resize', () => { cancelAnimationFrame(fitFrame); fitFrame = requestAnimationFrame(() => { if (!V) return; const mode = SIDE() + (PHONE() ? ' phone' : ''); if (shell !== mode) { drawer = null; render(); } else { fit(); if (pend) drawPend(); } }); });

function getName() { const el = $('#name'); const n = (el ? el.value : S.get('dr_name') || '').trim().slice(0, 16) || 'Player'; S.set('dr_name', n); return n; }
function homeHTML() {
  const fan = [{ type: 'action', action: 'dealbreaker', name: 'Heist', value: 5 }, { type: 'prop', colors: ['darkblue'], name: 'Midnight Bay', value: 4 }, { type: 'money', value: 10 }, { type: 'action', action: 'nope', name: 'Nope!', value: 4 }, { type: 'wild', colors: ['red', 'yellow'], value: 3 }];
  // Signed in on Nick's Nexus: play as your hero (name comes from the hub). Otherwise a guest name box.
  const parked = S.get('dr_parked');
  const parkedButton = parked && !roomParam && !LEARN ? `<button class="btn primary" ${on(()=>resumeParked(parked))}>Resume paused bot game</button>` : '';
  const nameInput = nxCard
    ? `<div class="nx-me"><img src="${esc(nxCard.avatar)}" alt="" referrerpolicy="no-referrer"><div><small>Playing as</small><b>${esc(nxCard.name)} <span class="nx-lvl">LV${nxCard.level}</span></b></div>
       <a href="${esc((S.get('dr_nx') || {}).hub || NEXUS_HUB)}/profile">Edit hero</a></div>`
    : `<input id="name" class="txt" maxlength="16" placeholder="Your name" value="${esc(S.get('dr_name') || '')}" autocomplete="off">
       <a class="nx-cta" href="${NEXUS_HUB}/">✦ Sign in on Nick's Nexus to play as your hero and earn XP</a>`;
  if (roomParam) return `<div class="home">${hubBtn()}<div class="logo">DEAL<span>RUSH</span></div>
    <div class="panel"><h3>Join room ${esc(roomParam)}</h3>${nameInput}
    <button class="btn primary" ${on(joinFromLink)}>Join game</button>
    <button class="btn" ${on(() => { history.replaceState(null, '', location.pathname); location.reload(); })}>Back</button></div></div>`;
  return `<div class="home">${hubBtn()}
    <div class="logo">DEAL<span>RUSH</span></div>
    <div class="tag">Collect three sets to win</div>${parkedButton}
    ${savedLive && S.get('dr_session') ? `<div class="panel resume"><h3>You have a game in progress</h3><div class="sub">Room ${esc(S.get('dr_session').code)}</div>
      <div class="row2"><button class="btn primary" ${on(resumeSaved)}>Rejoin</button>
      <button class="btn" ${on(() => { if (!okToLeave()) return; dropSaved(); render(); toast('Left that game'); })}>Leave that game</button></div></div>` : ''}
    <div class="fan ${fanDealt ? 'instant' : ''}">${(fanDealt = true, fan.map((c, i) => cardHTML(c, '', `style="transform:rotate(${(i - 2) * 9}deg) translateY(${Math.abs(i - 2) * 8}px)"`)).join(''))}</div>
    <div class="panel"><h3>Play vs bots</h3>${nameInput}
      <div class="sublbl">Bots</div>
      <div class="chips">${[1, 2, 3, 4].map(n => `<button class="chipbtn ${n === botCount ? 'on' : ''}" aria-pressed="${n === botCount}" ${on(() => { botCount = n; S.set('dr_bots', n); keepName(render); })}>${n}</button>`).join('')}</div>
      <div class="sublbl">Level</div>
      <div class="chips">${LEVELS.map(([d, t]) => `<button class="chipbtn lvl ${d === botDiff ? 'on' : ''}" aria-pressed="${d === botDiff}" ${on(() => { botDiff = d; S.set('dr_diff', d); keepName(render); })}>${t}</button>`).join('')}</div>
      <div class="hint">${{ easy: 'Easy bots play loose and never say Nope!', normal: 'Normal bots play a solid game.', hard: 'Hard bots watch your sets, save Nope! for big moments and go after the leader.' }[botDiff]}</div>
      <button class="btn primary" ${on(() => { if (!okToLeave()) return; const n = getName(); dropSaved(); send({ t: 'create', name: n, bots: botCount, diff: botDiff, start: true }); })}>Play now</button></div>
    <button class="btn learn" ${on(() => { location.href = location.pathname + '?mode=learn'; })}>🎓 Learn to play <small>2-minute guided game</small></button>
    <div class="panel"><h3>Play with friends</h3>
      <button class="btn red" ${on(() => { if (!okToLeave()) return; const n = getName(); dropSaved(); send({ t: 'create', name: n, bots: 0 }); })}>Create a room</button>
      <div class="row"><input id="code" class="txt" maxlength="4" aria-label="Room code" placeholder="CODE" style="text-transform:uppercase;text-align:center;letter-spacing:.2em">
      <button class="btn" ${on(() => { const c = $('#code').value.trim().toUpperCase(); if (c.length === 4) send({ t: 'join', code: c, name: getName() }); else toast('Enter the 4-letter code'); })}>Join</button></div>
      <button class="btn" data-pals>Friends &amp; invites</button></div>
    ${stylePicker()}
    <button class="btn" style="background:none;color:var(--muted)" ${on(showRules)}>How to play</button>
  </div>`;
}
function keepName(fn) { const el = $('#name'), nm = el && el.value; fn(); const el2 = $('#name'); if (el2 && nm != null) el2.value = nm; }
function lobbyHTML() {
  const host = isHost(), url = location.origin + location.pathname + '?room=' + lobby.code;
  const nb = lobby.members.filter(m => m.bot).length;
  return `<div class="home">${hubBtn()}<div class="logo" style="font-size:34px">DEAL<span style="font-size:40px">RUSH</span></div>
    <div class="panel"><h3>Room code</h3><div class="code">${lobby.code}</div>
      <button class="btn primary" ${on(() => inviteNearby(url))}>📱 Invite someone nearby</button>
      <button class="btn" data-pals>Invite friends</button><button class="btn" ${on(() => shareLink(url))}>Share invite link</button>
      <div class="hint">${esc(url)}</div></div>
    <div class="panel"><h3>Players (${lobby.members.length}/5)</h3>
      ${lobby.members.map(m => `<div class="member"><span class="dot ${m.online ? '' : 'off'}"></span>${m.card ? `<span class="nx-mini">${face(m.id)}</span>` : ''}${m.bot ? '🤖 ' : ''}${esc(m.name)} ${lvTag(m.id)}${m.bot && m.diff ? (host ? `<button class="dtag ${m.diff}" title="Tap to change level" ${on(() => send({ t: 'botDiff', id: m.id, diff: LEVELS[(LEVELS.findIndex(x => x[0] === m.diff) + 1) % 3][0] }))}>${levelName(m.diff)} ▾</button>` : diffTag(m.id)) : ''}${m.id === lobby.host ? ' 👑' : ''}<span class="you">${m.id === myId ? 'you' : host && !m.bot ? `<button class="btn small" ${on(() => send({ t: 'kick', id: m.id }))}>Remove</button>` : ''}</span></div>`).join('')}
      ${host ? `<div class="row"><button class="btn small" ${lobby.members.length >= 5 ? 'disabled' : ''} ${on(() => send({ t: 'addBot' }))}>+ Add bot</button><button class="btn small" ${nb ? '' : 'disabled'} ${on(() => send({ t: 'removeBot' }))}>− Remove bot</button></div>
      <button class="btn primary" ${lobby.members.length < 2 ? 'disabled' : ''} ${on(() => send({ t: 'start' }))}>Start game</button>` : `<div class="hint">Waiting for the host to start…</div>`}
    </div>
    ${settingsHTML(host)}
    ${stylePicker()}
    <button class="btn" style="background:none;color:var(--muted)" ${on(leave)}>Leave room</button></div>`;
}
// In-person invite: a big QR their camera can scan, plus the share sheet (AirDrop on iPhone).
function inviteNearby(url) {
  // Keep the invite link in Safari's address bar: holding two iPhones top to top
  // (iOS 17+) AirDrops the page that's open, so the page itself is the invite.
  try { history.replaceState(null, '', '?room=' + lobby.code); } catch { }
  const qr = window.DR_QR ? DR_QR.qrSVG(url) : '';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const share = async () => { try { await navigator.share({ title: 'Deal Rush', text: 'Join my Deal Rush game!', url }); } catch { } };
  openModal(() => `<h2>Invite someone nearby</h2>
    ${ios && !app ? `<div class="tapinvite"><div class="tapphones" aria-hidden="true"><i></i><i></i></div>
      <div><b>Hold the top of your iPhone near the top of theirs.</b><br>Keep both unlocked, with this screen open. When AirDrop pops up, tap <b>Share</b>. They tap the link and land in room <b>${esc(lobby.code)}</b>.</div></div>
      <div class="sub" style="margin-top:6px">Not working? Turn on AirDrop and “Bringing Devices Together” (Settings › General › AirDrop), or use one of the options below.</div>`
    : `<div class="sub">${ios ? 'Phone-to-phone AirDrop only works in Safari, so use the Share button below.' : 'Have them scan this code with their phone camera, or share the link.'}</div>`}
    <div class="qrbox">${qr}<b>${esc(lobby.code)}</b></div>
    <div class="opts">
      ${navigator.share ? `<button class="opt primary" ${on(share)}>📡 AirDrop / Share link</button>` : ''}
      <button class="opt" ${on(async () => { try { await navigator.clipboard.writeText(url); toast('Link copied!'); } catch { prompt('Copy this link', url); } })}>🔗 Copy link</button>
      <button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Done</button>
    </div>`);
}
async function shareLink(url) {
  try { if (navigator.share) { await navigator.share({ title: 'Deal Rush', text: 'Join my Deal Rush game!', url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied!'); } catch { prompt('Copy this link', url); }
}
function startFromHub() { startMode = null; dropSaved(); send({ t: 'create', name: S.get('dr_name') || 'Player', bots: 0, diff: botDiff, start: false }); }
function resumeSaved() { const s = S.get('dr_session'); askResume = false; startMode = null; if (s) send({ t: 'join', code: s.code, token: s.token, name: S.get('dr_name') || 'Player' }); }
// Leaving a live game with friends counts as a loss, so ask. Only when the server said it's really still going.
function okToLeave() { return !savedLive || !S.get('dr_competitive') || confirm('Leave your live game? This forfeits your place and earns no XP.'); }
function joinFromLink() {
  if (linkFrom && !okToLeave()) return;
  send({ t: 'join', code: roomParam, name: getName() });
}
// You're in at the new table, so the old seat can go. A game against bots is kept for later instead.
function leaveOldTable(code) {
  const old = linkFrom, snap = S.get('dr_snap'); linkFrom = null;
  if (old.code === code) return;
  if (!S.get('dr_competitive') && snap && snap.code === old.code) S.set('dr_parked', { session: old, snapshot: snap });
  else send({ t: 'leave', code: old.code, token: old.token });
}
function dropSaved() { S.set('dr_competitive',false); snapNew = null; try { localStorage.removeItem('dr_snap'); } catch {} const s = S.get('dr_session'); if (s) send({ t: 'leave', code: s.code, token: s.token }); S.set('dr_session', null); }
function leave() { dropSaved(); setTimeout(() => { history.replaceState(null, '', location.pathname); location.reload(); }, 300); }
function soloWithBots() { return lobby && lobby.members.every(m => m.id === myId || (m.bot && !m.auto)); }

const nameOf = id => (V.players.find(p => p.id === id) || { name: '?' }).name;
function findCard(id) { for (const p of V.players) for (const c of Object.keys(p.sets)) { const x = p.sets[c].cards.find(k => k.id === id); if (x) return x; } return null; }
const cname = c => !c ? 'a card' : c.type === 'wild' ? `Wild (${COLORS[c.color].label})` : cardTitle(c);

// ---------- the table, one function per region ----------
const mine = () => V.players.find(p => p.id === myId);
const canPlay = () => !!V && V.turn === myId && V.phase === 'play' && !V.pending && !V.winner && !lobby.paused;
// how many cards you have to pick out of your hand right now: to discard, or to pass to your left at the start
const picking = () => !V || V.winner ? 0 : V.phase === 'discard' && V.turn === myId ? V.hand.length - 7 : V.phase === 'pass' && V.waiting.includes(myId) ? 3 : 0;
const handKey = () => lobby.code + V.phase + V.hand.map(c => c.id).join();
const leftOfMe = () => V.players[(V.players.findIndex(p => p.id === myId) + 1) % V.players.length];
const asked = () => !!V && !V.winner && !!V.pending && V.pending.stage === 'respond' && V.pending.responder === myId;
const pips = n => `<span class="t-pips ${n >= 2 ? 'hot' : ''}" aria-label="${n} of 3 full sets">${[0, 1, 2].map(k => `<i class="${k < n ? 'on' : ''}">★</i>`).join('')}</span>`;
function goHome() {
  if (LEARN) return tutSkip();
  confirmSheet("Go to Nick's Nexus?", V.winner ? '' : 'Your seat is kept. Open Deal Rush again and tap Rejoin.', 'Go home', () => { location.href = hubUrl(); });
}
const DRAW = {
  // whoever the table is waiting for, and how long they have
  top() {
    const me = V.needs === myId, turn = V.turn === V.needs && V.phase !== 'pass';
    const text = V.winner ? 'Game over' : V.phase === 'pass' && me ? 'Pass 3 cards' : V.waiting.length > 1 && !me ? `Waiting for ${V.waiting.length} players` : me ? (turn ? 'Your turn' : 'Your move') : turn ? `${nameOf(V.turn)}'s turn` : `Waiting for ${nameOf(V.needs)}`;
    return `<button class="t-ic" aria-label="Home" ${on(goHome)}>🏠</button>
      <div class="t-turn ${me && !V.winner ? 'me' : ''}" role="status"><b>${esc(text)}</b>${V.deadline && !V.winner ? '<span class="t-clock"><span data-clock></span><i data-arc></i></span>' : ''}</div>
      ${PHONE() || LEARN ? '' : `<button class="t-ic ${panelOn ? 'on' : ''}" aria-label="Chat and turn log" aria-pressed="${panelOn}" title="Chat and turn log (C)" ${on(() => setPanel(!panelOn))}>💬${dotHTML()}</button>`}
      <button class="t-ic" aria-label="Menu" ${on(showMenu)}>☰${PHONE() ? dotHTML() : ''}</button>`;
  },
  seats() {
    const i = V.players.findIndex(p => p.id === myId), opps = [...V.players.slice(i + 1), ...V.players.slice(0, i)], phone = PHONE();
    return `<div class="t-ring n${opps.length}">${opps.map(o => `<div class="t-seat ${V.turn === o.id ? 'turn' : ''} ${V.waiting.includes(o.id) && V.turn !== o.id ? 'needs' : ''}" data-pid="${esc(o.id)}" role="button" tabindex="0" aria-label="${esc(o.name)}: ${o.complete.length} of 3 full sets, ${o.handCount} cards, ${sum(o.bank)}M in the bank. See their cards" ${on(() => showPlayer(o))}>
      <div class="t-head">${face(o.id) ? `<span class="t-av">${face(o.id)}</span>` : ''}<b class="t-nm">${esc(o.name)}</b>
        <span class="t-stars ${o.complete.length >= 2 ? 'hot' : ''}">★${o.complete.length}</span><span class="t-cards" data-backs><i></i>${o.handCount}</span>${cashHTML(o)}</div>
      <div class="sets ${phone ? 'chips' : ''}">${setColors(o).map(c => phone ? chipHTML(o, c) : setHTML(o, c)).join('') || '<div class="t-empty">No properties yet</div>'}</div></div>`).join('')}</div>`;
  },
  // the deck, what was just played, and what it did
  mid() {
    const last = [...V.log].reverse().find(e => e.k !== 'turn');
    return `<div class="t-pile" data-deck aria-label="${V.deckCount} cards left in the deck">${V.deckCount ? backHTML() : '<div class="t-slot"></div>'}<em>${V.deckCount}</em></div>
      <div class="t-pile" data-discard aria-label="Discard pile">${V.discardTop ? cardHTML(V.discardTop) : '<div class="t-slot"></div>'}</div>
      <button class="t-last" aria-label="Turn log" ${on(showLog)}>${last ? esc(logText(last.s)) : 'Collect 3 full sets to win'}</button>`;
  },
  mine() {
    const me = mine(), pd = V.pending, hit = asked() && pd.targets[pd.idx] === myId ? pd.take || pd.color : null, cs = setColors(me);
    return `<div class="t-myhead" data-mine-bank>${cashHTML(me, 'Bank')}<div class="t-bills">${billsHTML(me)}</div>${pips(me.complete.length)}</div>
      <div class="sets" data-mine-sets>${cs.map(c => setHTML(me, c, { move: canPlay(), hit })).join('')}${Array.from({ length: Math.max(0, 3 - cs.length) }, (_, i) => `<div class="set ghost"><span>${cs.length || i ? 'New set' : 'Your sets go here'}</span></div>`).join('')}</div>`;
  },
  // the one line that says what to do, with the button that does it
  dock() {
    const m = lobby.members.find(x => x.id === myId);
    if (m && m.auto) return `<span>A bot is playing for you</span><button class="btn primary" ${on(() => send({ t: 'reclaim' }))}>Take back control</button>`;
    if (V.phase === 'discard' && V.turn === myId && !V.winner) {
      const need = V.hand.length - 7, ready = sel.size === need;
      return `<span>Pick <b>${need}</b> to discard</span>${pairHTML({ no: ['Clear', () => { sel.clear(); marks(); redock(); }, !sel.size], yes: ['Discard', () => { if (sel.size === need && move({ type: 'discard', cards: [...sel] }) !== false) sel.clear(); }, !ready] })}`;
    }
    if (V.phase === 'pass' && !V.winner) {
      const to = esc(leftOfMe().name);
      return !picking() ? `<span>Passed to <b>${to}</b>. Waiting for the others</span>`
        : `<span>Pick <b>3</b> to pass to <b>${to}</b></span>${pairHTML({ no: ['Clear', () => { sel.clear(); marks(); redock(); }, !sel.size], yes: ['Pass', () => { if (sel.size === 3 && move({ type: 'pass', cards: [...sel] }) !== false) sel.clear(); }, sel.size !== 3] })}`;
    }
    if (asked()) return askHTML();
    if (!canPlay()) return '';
    const n = V.playsLeft, hint = !LEARN && V.hand.length && !S.get('dr_played') && matchMedia('(pointer: coarse)').matches;
    if (n <= 0) return `<span class="t-plays">Move a wild or end your turn</span><button class="btn primary" ${on(endTurn)}>End turn</button>`;
    return `<span class="t-plays">${hint ? 'Swipe a card up to play · ' : ''}<b>${n}</b> ${hint ? 'left' : n === 1 ? 'play left' : 'plays left'}</span><button class="btn primary" ${on(endTurn)}>End turn</button>`;
  },
  // phones stack big hands in rows of four, so every card shows its value and name
  hand() {
    const hand = sortHand ? sortCards(V.hand) : V.hand, k = PHONE() ? Math.ceil(hand.length / Math.max(1, Math.ceil(hand.length / 4))) : 99, rows = [];
    for (let i = 0; i < hand.length; i += k) rows.push(hand.slice(i, i + k));
    const live = (canPlay() && V.playsLeft > 0) || asked() || picking() > 0;
    return rows.map(r => `<div class="t-row ${live ? 'live' : ''}" style="--n:${r.length}">${r.map(c => cardHTML(c, asked() ? (c.action === 'nope' ? 'pop' : 'off') : '', `${on(() => tapHand(c))} tabindex="0" role="button" aria-label="${esc(handLabel(c))}"`).replace('<div class="inner">', x => x + tipHTML(c))).join('')}</div>`).join('');
  },
  side() { return SIDE() === 'one' ? tabsPanel() : drawer ? `<div class="dback" ${on(() => { drawer = false; render(); })}></div><div class="dpanel">${tabsPanel()}</div>` : ''; },
  prompt() { return promptHTML(); },
};
const redock = () => { if (paint($('.dock'), 'dock', DRAW.dock)) fit(); if (LEARN) tutPaint(); };
// The same two buttons everywhere: put it back on the left, do it on the right.
function pairHTML({ no, yes }) {
  return `<div class="pair">${no ? `<button class="rbtn no" aria-label="${esc(no[0])}" title="${esc(no[0])}" ${no[2] ? 'disabled' : ''} ${on(no[1])}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}
    ${yes ? `<button class="rbtn yes" aria-label="${esc(yes[0])}" title="${esc(yes[0])}" ${yes[2] ? 'disabled' : ''} ${on(yes[1])}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>` : ''}</div>`;
}
// the strip across the top of a hand card on phones: worth, then name
const nameFor = c => c.type === 'wild' ? 'Wild' : c.type === 'prop' ? cardTitle(c) : c.name;
function tipHTML(c) {
  if (c.type === 'money') return '';
  const two = c.colors && c.colors.length > 1, bg = c.any ? WILD_ANY : two ? wildBg(c) : c.colors ? COLORS[c.colors[0]].hex : (ACT[c.action] || ACT.passgo).a;
  return `<div class="tip ${!two && c.colors && COLORS[c.colors[0]].dark ? 'dark' : ''}" style="--b:${bg}"><b>${c.value ? c.value + 'M' : 'Any'}</b><span>${esc(nameFor(c))}</span></div>`;
}

function isHost() { const me = lobby.members.find(m => m.id === myId); return lobby.host === myId || (lobby.hostOffline && me && !me.bot); }
// ---------- why the game went the way it did (from story() in odds.js, sent once it is over) ----------
const signed = n => (n = Math.round(n), (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n));
function verdict(p) {
  const say = (n, good, bad, mid) => n >= 8 ? good : n <= -8 ? bad : mid;
  return [say(p.cards, 'Good cards', 'Bad cards', 'Average cards'), say(p.timing, 'good timing', 'bad timing', 'normal timing'), say(p.draws, 'others drew badly', 'others drew well', '')].filter(Boolean).join(', ');
}
function showStory() {
  const { parts, moments } = lobby.story, ps = V.players, n = ps.length;
  const rows = [['Even start', () => 100 / n, 1], ['Cards', 'cards'], ['Timing', 'timing'], ["Others' draws", 'draws'], ...(ps.some(p => Math.round(parts[p.id].pass)) ? [['Passing', 'pass']] : []), ['Own turns', 'mine'], ["Others' turns", 'theirs'], ['Finish', p => p.id === V.winner ? 100 : 0, 1]];
  const cell = (p, f, plain) => { const v = plain ? f(p) : parts[p.id][f], k = Math.round(v); return `<td class="${plain ? 'tot' : k >= 8 ? 'up' : k <= -8 ? 'down' : ''}">${plain ? k + (n > 3 ? '' : '%') : signed(v)}</td>`; };
  const big = moments.slice().sort((a, b) => Math.max(...b.d.map(Math.abs)) - Math.max(...a.d.map(Math.abs))).slice(0, 5).sort((a, b) => a.t - b.t);
  const what = m => `${esc(nameOf(m.by))} ${m.how === 'draw' ? 'drew' : m.how === 'bank' ? 'banked' : 'played'} ${esc(m.cards.map(handName).join(' + '))}`;
  openModal(() => `<h2>Why it went that way</h2><div class="sub">How each thing moved everyone's chance to win</div>
    <div class="story"><table class="n${n}"><thead><tr><th></th>${ps.map(p => `<th scope="col" class="${p.id === myId ? 'me' : ''}">${esc(p.name)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, f, plain]) => `<tr><th scope="row">${label}</th>${ps.map(p => cell(p, f, plain)).join('')}</tr>`).join('')}</tbody></table>
      <h3>Biggest moments</h3>
      ${big.map(m => `<div class="mo"><b>Turn ${m.t}: ${what(m)}</b><span>${m.d.map((x, i) => [ps[i], x]).filter(x => x[1]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([p, x]) => `${esc(p.name)} <em class="${x > 0 ? 'up' : 'down'}">${signed(x)}</em>`).join(' · ')}</span></div>`).join('') || '<p>No single card swung this one.</p>'}
      <h3>What the rows mean</h3>
      <p><b>Cards:</b> how good your cards usually are. <b>Timing:</b> whether they came when you could use them, like a Heist with a set to steal, or a color you needed. <b>Others' draws:</b> what the rest of the table drew. <b>Own turns</b> and <b>others' turns:</b> what changed from the cards played, stolen, blocked and paid.</p></div>
    <div class="opts">${doneBtn('Got it')}</div>`);
}
function scoreHTML() {
  if (!lobby.games) return '';
  const rows = lobby.members.map(m => [m, lobby.wins[m.id] || 0]).sort((a, b) => b[1] - a[1]);
  const story = V && V.winner && lobby.story, luck = lobby.luck || {}, deal = V && V.winner && lobby.deal, any = rows.some(([m]) => luck[m.id]); // luck: wins compared with what the cards were worth
  const pts = x => { const n = Math.round(x * 100); return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + '%'; }; // luck: how far the draws moved an even chance
  const vs = t => { if (!t) return '–'; const d = Math.round((t.w - t.x) * 100) / 100; return (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d).toFixed(2); };
  const extra = m => !any ? '' : `${deal ? `<em>${deal[m.id] === undefined ? '–' : pts(deal[m.id] - 1 / Object.keys(deal).length)}</em>` : ''}<em class="${luck[m.id] && luck[m.id].w > luck[m.id].x ? 'up' : ''}">${vs(luck[m.id])}</em>`;
  return `<div class="score"><div class="sh">🏆 Scoreboard · ${lobby.games} game${lobby.games > 1 ? 's' : ''}</div>
    ${any ? `<div class="sr cols"><span></span>${deal ? '<em>Luck</em>' : ''}<em>Vs luck</em><b>Wins</b></div>` : ''}${rows.map(([m, n], i) => `<div class="sr ${m.id === myId ? 'me' : ''}"><span>${i === 0 && n ? '👑 ' : ''}${esc(m.name)} ${lvTag(m.id)}</span>${extra(m)}<b>${n}</b>${story && story.parts[m.id] ? `<small>${verdict(story.parts[m.id])}</small>` : ''}</div>`).join('')}
    ${any ? `<p class="sn">${deal ? '<b>Luck:</b> how much the draws helped or hurt your chance to win this game, given everything on the table at the time. ' : ''}<b>Vs luck:</b> your wins minus what luck alone was worth. Highest played best.</p>` : ''}${story ? `<button class="btn small" ${on(showStory)}>📊 See why</button>` : ''}</div>`;
}
function pauseHTML() {
  const p = lobby.paused; if (!p || !V || V.winner) return '';
  return `<div class="pause"><div class="pbox"><div class="pic">⏸</div><h2>Paused</h2><div class="sub">${p.by ? `${esc(p.by)} paused the game` : 'Nobody was playing, so the table is waiting for you.'}${p.left ? ` · ${Math.ceil(p.left / 1000)}s left on the clock` : ''}</div>
    <button class="btn primary big" ${on(() => send({ t: 'resume' }))}>▶ Resume</button>
    <div class="prow"><button class="btn" ${on(showMenu)}>☰ Menu</button>${WIDE() ? '' : `<button class="btn" ${on(openChat)}>💬 Chat</button>`}</div>
    ${scoreHTML()}</div></div>`;
}
// Someone played a card on you and you hold a Nope!: ask above your hand, with your sets and the table still in view
function askHTML() {
  const pd = V.pending, me = mine(), target = pd.targets[pd.idx], actor = esc(nameOf(pd.actor)), counter = myId !== target;
  const what = pd.kind === 'pay' ? `${actor} wants <b>${pd.amount}M</b>${pd.reason === 'rent' ? ' in rent' : pd.reason === 'party' ? ' for a party' : ''}`
    : pd.kind === 'sly' ? `${actor} is swiping <b>${esc(cname(findCard(pd.take)))}</b>`
    : pd.kind === 'forced' ? `${actor} wants your <b>${esc(cname(findCard(pd.take)))}</b> for <b>${esc(cname(findCard(pd.give)))}</b>`
    : `${actor} is stealing your <b>${COLORS[pd.color].label}</b> set!`;
  return `<div class="ask"><p>${counter ? `<b>${esc(nameOf(target))}</b> said Nope! Block it with yours?` : what}</p>
    ${V.answered ? `<p class="ask-w">${V.hand.some(c => c.action === 'nope') ? 'You let it go.' : 'You have no Nope! to stop it.'} One moment…</p></div>` : `<div class="ask-b"><button class="btn" ${on(() => move({ type: 'respond', nope: false }))}>${counter ? 'Let it go' : pd.kind === 'pay' ? 'Pay it' : 'Allow it'}</button>
    <button class="btn primary" ${on(() => move({ type: 'respond', nope: true }))}>Play Nope!</button></div></div>`}`;
}
const payable = me => [...byValue(me.bank).flatMap(([, cs]) => cs), ...setColors(me).flatMap(col => { const g = me.sets[col]; return [...g.cards, g.house, g.hotel].filter(Boolean); })].filter(c => c.value > 0);
function togglePay(c) { if (!paySel.delete(c.id)) paySel.add(c.id); marks(); paint($('.paybar'), 'paybar', payBar); if (LEARN) tutPaint(); }
function payBar() {
  const pd = V.pending, all = payable(mine()), tot = sum(all.filter(c => paySel.has(c.id))), ready = tot >= pd.amount || paySel.size === all.length;
  return `<div class="pay-t ${ready ? 'ok' : ''}" role="status"><b>${tot}M</b> of ${pd.amount}M${tot > pd.amount ? '<small>No change given</small>' : ''}</div>
    ${pairHTML({ no: ['Clear', () => { paySel.clear(); marks(); paint($('.paybar'), 'paybar', payBar); }, !paySel.size],
      yes: [`Pay ${tot}M`, () => ready && move({ type: 'pay', cards: all.filter(c => paySel.has(c.id)).map(c => c.id) }), !ready] })}`;
}
function promptHTML() {
  if (V.winner && LEARN) return tutWinHTML();
  if (lobby.paused && !V.winner) return pauseHTML();
  const pd = V.pending, me = mine();
  if (V.winner) {
    const host = isHost(), w = V.winner === myId, people = lobby.members.filter(m => !m.left && (!m.bot || m.auto)), up = new Set(lobby.ready), me = up.has(myId), wait = people.filter(m => !up.has(m.id));
    const seats = lobby.members.filter(m => !m.left).length - wait.length, solo = people.length < 2;
    return `<div class="prompt"><div class="sheet winner"><div class="trophy">${w ? '🏆' : '🎲'}</div><h2>${w ? 'You win!' : esc(nameOf(V.winner)) + ' wins!'}</h2>
      <div class="sub">${V.players.some(p => p.id === V.winner && p.complete.length >= 3) ? 'Three complete property sets.' : 'The deck locked up, so most full sets and table value wins.'}</div>${scoreHTML()}<div class="opts">
      ${solo ? '' : `<div class="rdy" role="status">${people.map(m => `<span class="${up.has(m.id) ? 'on' : ''}">${up.has(m.id) ? '✓' : '…'} ${esc(m.id === myId ? 'You' : m.name)}${m.online || up.has(m.id) ? '' : ' (away)'}</span>`).join('')}</div>`}
      <button class="opt primary go ${me ? 'on' : ''}" aria-pressed="${me}" ${on(() => send({ t: 'ready' }))}>${solo ? 'Play again' : me ? `✓ Ready. Waiting for ${esc(wait.map(m => m.name).join(' and '))}` : 'Ready to play again'}</button>
      ${host && me && wait.length && seats > 1 ? `<button class="opt go" ${on(() => send({ t: 'startReady' }))}>Start without ${esc(wait.map(m => m.name).join(' and '))}</button>` : ''}
      <div class="endrow">${host ? `<button class="opt" ${on(() => send({ t: 'lobby' }))}>Lobby</button>` : ''}<button class="opt" ${on(leave)}>Leave</button><a class="opt" href="${esc(hubUrl())}">🏠 Nexus</a></div></div></div></div>`;
  }
  if (!pd || pd.stage !== 'pay' || pd.targets[pd.idx] !== myId) return '';
  const key = pd.uid + '-' + pd.idx; if (key !== payKey) { payKey = key; paySel = new Set(); }
  const cards = payable(me), bank = new Set(me.bank.map(c => c.id)), full = new Set(me.complete.flatMap(col => me.sets[col].cards.map(c => c.id)));
  const card = c => cardHTML(c, full.has(c.id) ? 'inset' : '', on(() => togglePay(c)) + ' tabindex="0" role="button"');
  const group = (title, cs) => cs.length ? `<h3>${title}</h3><div class="pickgrid">${cs.map(card).join('')}</div>` : '';
  return `<div class="prompt pay"><div class="sheet"><h2>Pay ${esc(nameOf(pd.actor))} ${pd.amount}M${pd.reason === 'rent' ? ' rent' : pd.reason === 'party' ? ' for the party' : ''}</h2>
    <div class="pay-l" data-keep>${group('Bank', cards.filter(c => bank.has(c.id)))}${group('Properties', cards.filter(c => !bank.has(c.id)))}</div>
    <div class="paybar"></div></div></div>`;
}

// ---------- sheets ----------
function openModal(fn) {
  if (pend) lower(true);
  cur = 'd'; REG.d = [];
  const m = $('#modal'); m.innerHTML = `<div class="backdrop" ${on(closeModal)}></div><div class="sheet" role="dialog" aria-modal="true">${fn()}</div>`; m.classList.add('open');
}
function closeModal() { const m = $('#modal'); m.classList.remove('open'); m.innerHTML = ''; }
const doneBtn = (label = 'Close') => `<button class="opt plain" ${on(closeModal)}>${label}</button>`;
function confirmSheet(title, sub, label, fn) { // title and sub are plain text
  openModal(() => `<h2>${esc(title)}</h2>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}<div class="opts"><button class="opt primary" ${on(() => { closeModal(); fn(); })}>${esc(label)}</button>${doneBtn('Cancel')}</div>`);
}
function showPlayer(o) { openModal(() => holdings(o) + `<div class="opts">${doneBtn()}</div>`); }
function showTable() {
  if (!V) return;
  const i = V.players.findIndex(p => p.id === myId);
  openModal(() => `<h2>Everyone's cards</h2>${[...V.players.slice(i + 1), ...V.players.slice(0, i + 1)].map(holdings).join('')}<div class="opts">${doneBtn()}</div>`);
}
function showLog() { openModal(() => `<h2>Turn log</h2><div class="tlog">${logHTML(V.log)}</div><div class="opts">${doneBtn()}</div>`); const s = $('#modal .sheet'); s.scrollTop = s.scrollHeight; }
function showRules() {
  openModal(() => `<h2>How to play</h2><div class="rules">
    <p><b>Goal:</b> be first to collect <b>3 complete property sets</b> of different colors.</p>
    <p><b>Your turn:</b> draw 2 cards (5 if your hand is empty), then play up to <b>3 cards</b>. Swipe a card up (or tap it), then press the green check.</p>
    <ul><li>Put money or action cards in your <b>bank</b></li><li>Lay down <b>properties</b></li><li>Play <b>actions</b> (Rent, Heist, Swipe…)</li></ul>
    <p>End with 7 or fewer cards in hand.</p>
    <p><b>Paying:</b> pay from your bank or properties. No change is given. If you can't cover it, you pay everything you have.</p>
    <p><b>Nope!</b> cancels an action against you, and can be countered by another Nope! Every play that could be blocked waits a few seconds, so nobody can tell who has one.</p>
    <p><b>Wilds:</b> tap a wild in your sets on your turn to move it. It's free, even after your third play.</p>
    <p><b>Pass 3 (game setting):</b> right after the deal, everyone picks 3 of their 5 cards and hands them to the player on their left. You choose before you see what you're getting.</p></div>
    <div class="opts">${doneBtn('Got it')}</div>`);
}

// ---------- playing cards: raise one, choose, then press the check ----------
// Nothing reaches the game until the check is pressed. `pend` is the raised card and the choices made so far;
// it lives outside the table's HTML, so a redraw underneath never disturbs it.
let pend = null, sent = null;
const handName = c => c.type === 'money' ? c.value + 'M' : cardTitle(c);
function handLabel(c) {
  if (c.type === 'money') return `${c.value}M cash`;
  const title = cardTitle(c);
  if (c.type === 'wild') return `${title}, wild property card`;
  const kind = c.type === 'prop' ? ', property' : title !== c.name ? ` (${c.name})` : '';
  return `${title}${kind}, worth ${c.value || 0}M`;
}
function tapHand(c) {
  if (!picking()) return raise(c);
  if (!sel.delete(c.id) && sel.size < picking()) sel.add(c.id);
  marks(); redock();
}
const others = () => V.players.filter(p => p.id !== myId);
function rentOf(p, col) {
  const g = p.sets[col]; if (!g || !g.cards.length) return 0; const k = COLORS[col];
  let r = k.rent[Math.min(g.cards.length, k.size) - 1]; if (p.complete.includes(col)) { if (g.house) r += 3; if (g.hotel) r += 4; } return r;
}
// a wild on the table that a Rent card could use, if only it were set to that color
function wildFor(me, rent) {
  for (const from of setColors(me)) for (const card of me.sets[from].cards) { const to = card.type === 'wild' && rent.colors.find(x => x !== from && card.colors.includes(x)); if (to) return { card, from, to }; }
  return null;
}
// What the raised card can do right now: the choices to offer, a line saying what will happen, and the move (null until every choice is made).
function plan() {
  const c = pend.card, me = mine(), r = { groups: [], say: '', move: null, verb: '' }, id = c.id;
  const chips = (key, items, best) => { // keep a choice that is still possible, else fall back to the sensible one
    if (!items.some(x => x.v === pend[key] && !x.off)) pend[key] = items.length === 1 ? items[0].v : best ?? null;
    if (items.length > 1) r.groups.push({ key, items });
    return pend[key];
  };
  const done = (say, move, verb) => Object.assign(r, { say, move, verb });
  const colorChips = (cols, right, best) => chips('color', cols.map(col => ({ v: col, sw: COLORS[col].hex, label: cols.length > 4 ? SHORT_COLOR[col] : COLORS[col].label, r: right(col) })), best);
  const who = title => chips('target', others().map(o => ({ v: o.id, label: o.name, r: `${sum(o.bank)}M` }))) ? nameOf(pend.target) : (r.say = title, '');
  const lay = col => { const k = COLORS[col], n = Math.min(k.size, (me.sets[col] ? me.sets[col].cards.length : 0) + 1); return n === k.size && !me.complete.includes(col) ? `Completes your ${k.label} set` : `${k.label} set: ${n} of ${k.size}`; };

  if (pend.from) { // a wild already on the table: moving it is free
    if (!canPlay()) return r;
    const col = colorChips(c.colors.filter(x => x !== pend.from), x => me.sets[x] ? setCount(me, x) : '');
    return col ? done(`Move it to ${COLORS[col].label}. Free, uses no play.`, { type: 'move', card: id, color: col }, 'Move Wild') : done('Move it to which color?', null, 'Move Wild');
  }
  if (asked()) return c.action === 'nope' ? done('Cancel what was played on you', { type: 'respond', nope: true }, 'Play Nope!') : done('Answer first, then play this on your turn', null);
  if (!canPlay()) return done(V.turn === myId ? 'You can play this in a moment' : 'You can play this on your turn', null);
  if (V.playsLeft <= 0) return done('No plays left. You can still move a wild.', null);
  if (c.type === 'prop') return done(lay(c.colors[0]), { type: 'prop', card: id, color: c.colors[0] }, `Play ${nameFor(c)}`);
  if (c.type === 'wild') {
    const has = c.colors.filter(col => me.sets[col] && !me.complete.includes(col)).sort((a, b) => (COLORS[a].size - me.sets[a].cards.length) - (COLORS[b].size - me.sets[b].cards.length));
    const col = colorChips(c.colors, x => me.sets[x] ? setCount(me, x) : '', has[0]);
    return col ? done(lay(col), { type: 'prop', card: id, color: col }, `Play Wild as ${COLORS[col].label}`) : done('Play it as which color?', null, 'Play Wild');
  }
  const bank = say => done(say || `Adds ${c.value}M to your bank`, { type: 'bank', card: id }, `Bank ${c.value}M`);
  const waste = why => { r.warn = true; return bank(`⚠️ You're banking this as ${c.value}M. ${why}`); }; // not cash: say plainly that the card is given up
  if (c.type === 'money') return bank();
  if (c.action === 'nope') return waste("You won't be able to block with it.");
  if (c.action === 'doublerent') return waste("It won't double any rent.");

  // actions can be played or banked; `no` says why playing isn't possible
  const rents = c.type === 'rent' ? c.colors.filter(col => rentOf(me, col) > 0).sort((a, b) => rentOf(me, b) - rentOf(me, a) || ORDER.indexOf(a) - ORDER.indexOf(b)) : [];
  const loose = c.action === 'sly' || c.action === 'forced' ? others().map(o => ({ o, cards: setColors(o).filter(col => !o.complete.includes(col)).flatMap(col => o.sets[col].cards) })).filter(x => x.cards.length) : [];
  const heists = c.action === 'dealbreaker' ? others().flatMap(o => o.complete.map(col => ({ v: o.id + ':' + col, o, col }))) : [];
  const lots = c.action === 'house' || c.action === 'hotel' ? me.complete.filter(col => col !== 'rail' && col !== 'utility' && (c.action === 'house' ? !me.sets[col].house : me.sets[col].house && !me.sets[col].hotel)).sort((a, b) => rentOf(me, b) - rentOf(me, a)) : [];
  const no = c.type === 'rent' ? !rents.length && 'You own none of these colors yet'
    : c.action === 'sly' || c.action === 'forced' ? !loose.length ? 'Nobody has a loose property to take' : c.action === 'forced' && !setColors(me).some(col => me.sets[col].cards.length) && 'You have no property to give'
    : c.action === 'dealbreaker' ? !heists.length && 'Nobody has a full set yet'
    : lots.length || (c.action !== 'house' && c.action !== 'hotel') ? '' : c.action === 'house' ? 'Needs a full set (not Railroad or Utility)' : 'Needs a full set with a House';
  const flip = c.type === 'rent' && no && wildFor(me, c); // a wild that could be this color but is set to another one
  chips('how', [...(flip ? [{ v: 'flip', label: 'Switch Wild' }] : []), { v: 'play', label: 'Play it', off: !!no }, { v: 'bank', label: 'Bank it', r: `${c.value}M` }], flip ? 'flip' : no ? 'bank' : 'play');
  if (pend.how === 'flip') return done(`Your Wild is set to ${COLORS[flip.from].label}, so this can't charge rent. Switch it to ${COLORS[flip.to].label} first, then play this.`, { flip }, 'Switch Wild');
  if (pend.how === 'bank') return waste(no && !flip ? `${no}.` : c.type === 'rent' ? "It won't charge rent." : `${nameFor(c)} won't be used.`);
  const verb = `Play ${nameFor(c)}`, base = { type: 'play', card: id };
  if (c.type === 'rent') {
    const col = colorChips(rents, x => `${rentOf(me, x)}M`, rents[0]), dbl = V.playsLeft >= 2 && V.hand.find(x => x.action === 'doublerent');
    const to = c.any ? who('Who pays?') : 'Everyone';
    if (dbl) r.groups.push({ key: 'double', toggle: true, items: [{ v: true, label: dbl.name, r: '×2 rent' }] }); else pend.double = false;
    const amt = rentOf(me, col) * (pend.double ? 2 : 1);
    return done(to ? `${to} pays you ${amt}M for ${COLORS[col].label}${pend.double ? ' (2 plays)' : ''}` : `Who pays you ${amt}M?`, to ? { ...base, color: col, target: c.any ? pend.target : undefined, double: pend.double ? dbl.id : undefined } : null, 'Charge rent');
  }
  switch (c.action) {
    case 'passgo': return done('Draw 2 more cards', base, verb);
    case 'birthday': return done('Everyone pays you 2M', base, verb);
    case 'debt': { const to = who('Who pays you 5M?'); return done(to ? `${to} pays you 5M` : r.say, to ? { ...base, target: pend.target } : null, verb); }
    case 'sly': case 'forced': {
      const all = loose.flatMap(x => x.cards.map(card => ({ card, o: x.o })));
      const got = all.find(x => x.card.id === pend.take) || (all.length === 1 ? all[0] : null); pend.take = got ? got.card.id : null;
      loose.forEach(x => r.groups.push({ key: 'take', title: x.o.name, items: x.cards.map(card => ({ v: card.id, card })) }));
      if (c.action === 'sly') return done(got ? `Take ${cname(got.card)} from ${got.o.name}` : 'Tap the card you want', got ? { ...base, target: got.o.id, take: got.card.id } : null, verb);
      const own = setColors(me).flatMap(col => me.sets[col].cards), give = own.find(x => x.id === pend.give) || (own.length === 1 ? own[0] : null); pend.give = give ? give.id : null;
      r.groups.push({ key: 'give', title: 'You give', items: own.map(card => ({ v: card.id, card })) });
      return done(!got ? 'Tap the card you want' : !give ? `Take ${cname(got.card)}. What do you give?` : `Take ${cname(got.card)}, give ${cname(give)}`, got && give ? { ...base, target: got.o.id, take: got.card.id, give: give.id } : null, verb);
    }
    case 'dealbreaker': {
      const got = heists.find(x => x.v === pend.take) || (heists.length === 1 ? heists[0] : null); pend.take = got ? got.v : null;
      others().filter(o => o.complete.length).forEach(o => r.groups.push({ key: 'take', title: o.name, items: o.complete.map(col => ({ v: o.id + ':' + col, set: [o, col] })) }));
      return done(got ? `Take ${got.o.name}'s ${COLORS[got.col].label} set` : 'Which set do you want?', got ? { ...base, target: got.o.id, color: got.col } : null, verb);
    }
    default: { const col = colorChips(lots, x => `${rentOf(me, x)}M`, lots[0]); return done(`${COLORS[col].label} rent goes up by ${c.action === 'house' ? 3 : 4}M`, { ...base, color: col }, verb); }
  }
}
const pendEl = Object.assign(document.createElement('div'), { id: 'pend' }); document.getElementById('app').after(pendEl);
const spring = { duration: CALM ? 0 : 220, easing: 'cubic-bezier(.2,.8,.3,1)' };
const slotOf = id => document.querySelector(`.t-held [data-cid="${id}"], .t-mine [data-cid="${id}"]`);
// grow or shrink the big card between its place in the stage and any other box on screen
function morph(el, box, back, opts = {}) {
  const r = el.getBoundingClientRect(); if (!r.width || !box) return null;
  const from = { transform: `translate(${box.left + box.width / 2 - r.left - r.width / 2}px,${box.top + box.height / 2 - r.top - r.height / 2}px) scale(${Math.max(.1, box.width / r.width)})`, ...opts.end };
  return el.animate(back ? [{ transform: el.style.transform || 'none' }, from] : [from, { transform: 'none' }], { ...spring, ...opts, fill: 'both' });
}
function raise(card, from = null, box = null) {
  if (V.winner || lobby.paused) return;
  const at = box || slotOf(card.id)?.getBoundingClientRect();
  if (pend) lower(true);
  pend = { card, from, how: null, color: null, target: null, take: null, give: null, double: false, focus: document.activeElement?.dataset?.cid === card.id };
  delete painted.p; pendEl.className = 'open'; $('#app').inert = true;
  drawPend(); marks();
  if (at) morph($('.pd-card'), at);
  if (pend.focus) (pendEl.querySelector('.yes:not([disabled])') || pendEl.querySelector('.pd-opts button, .no'))?.focus();
  if (LEARN) tutPaint();
}
function drawPend() {
  if (LEARN) tutPaint(); // the coach line changes first, so the stage knows how much room is left
  // the stage fills the space between the top bar (or the tutorial coach) and the hand
  const floor = $('.t-hand').getBoundingClientRect().top + $('.dock').offsetHeight, top = LEARN && TUT.coach ? TUT.coach.offsetHeight + 20 : $('.t-top').offsetHeight + 12;
  const h = Math.max(260, floor - top); pendEl.style.setProperty('--stage', h + 'px'); pendEl.style.setProperty('--floor', innerHeight - floor + 'px');
  paint(pendEl, 'p', () => {
    const r = plan(), c = pend.card, big = r.groups.some(g => g.title);
    const choose = (g, x) => on(() => { pend[g.key] = g.toggle ? !pend[g.key] : x.v; drawPend(); });
    const item = (g, x) => {
      const yes = pend[g.key] === x.v, attrs = `${choose(g, x)} data-v="${esc(x.v)}" aria-pressed="${yes}"`;
      if (x.card) return cardHTML(x.card, yes ? 'sel' : '', attrs + ' tabindex="0" role="button"');
      if (x.set) return `<button class="pd-set ${yes ? 'sel' : ''}" ${attrs}>${setHTML(...x.set)}</button>`;
      return `<button class="pd-chip ${yes ? 'on' : ''}" ${x.off ? 'disabled' : attrs}>${x.sw ? `<i style="background:${x.sw}"></i>` : ''}<span>${esc(x.label)}</span>${x.r ? `<b>${esc(x.r)}</b>` : ''}</button>`;
    };
    // short choices sit beside the card, long ones and real cards go in a panel under it
    const long = g => g.key === 'color' || g.key === 'target', many = r.groups.filter(long), below = many.length > 1 || many.some(g => g.items.length > 3) || (many.length && r.groups.some(g => g.key === 'double'));
    const chips = r.groups.filter(g => !g.title && !(below && long(g))), picks = r.groups.filter(g => g.title), group = g => `<div class="pd-g ${g.key}">${g.items.map(x => item(g, x)).join('')}</div>`;
    return `<div class="pd-dim ${big || below ? 'more' : ''}" ${on(outside)}></div>
      <div class="pd-in ${big ? 'big' : ''} ${below ? 'below' : ''} ${chips.length || below ? '' : 'solo'}" role="dialog" aria-modal="true" aria-label="${esc(cardTitle(c))}">
        <div class="pd-top"><div class="pd-card">${cardHTML({ ...c, artId: c.id, id: undefined })}</div>
          ${chips.length ? `<div class="pd-opts" data-keep>${chips.map(group).join('')}</div>` : ''}</div>
        ${picks.length ? `<div class="pd-picks" data-keep>${picks.map(g => `<h3>${esc(g.title)}</h3><div class="pickgrid ${g.key}">${g.items.map(x => item(g, x)).join('')}</div>`).join('')}</div>` : ''}
        ${below ? `<div class="pd-picks few" data-keep>${many.map(group).join('')}</div>` : ''}
        <p class="pd-say ${r.warn ? 'warn' : ''}" role="status">${esc(r.say)}</p>
        ${pairHTML({ no: ['Put back', () => lower()], yes: r.verb ? [r.verb, confirmPend, !r.move] : null })}
      </div>`;
  });
  if (LEARN) tutPaint();
}
// A tap outside puts the card back. On another hand card, it raises that one instead.
function outside(e) {
  const hit = [...document.querySelectorAll('.t-held .card')].reverse().find(k => { const r = k.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
  const next = hit && hit.dataset.cid !== pend.card.id && !LEARN && V.hand.find(c => c.id === hit.dataset.cid);
  if (next) raise(next); else lower();
}
function clearStage() { if (!pend) { pendEl.className = ''; pendEl.innerHTML = ''; delete painted.p; } }
function endPend() { const back = pend && pend.focus && slotOf(pend.card.id); pend = null; $('#app').inert = false; if (back) back.focus(); }
function lower(now) {
  if (!pend) return;
  const id = pend.card.id, el = $('.pd-card'), slot = slotOf(id); endPend();
  if (now || CALM || !slot || !el) { clearStage(); marks(); if (LEARN && !now) tutPaint(); return; }
  sent = id; marks(); pendEl.className = 'open out'; // keep the slot empty until the card is home
  const a = morph(el, slot.getBoundingClientRect(), true, { duration: 180, easing: 'ease-out' });
  if (LEARN) tutPaint();
  if (a) a.onfinish = () => { sent = null; clearStage(); marks(); }; else { sent = null; clearStage(); marks(); }
}
function confirmPend() {
  const r = pend && plan(); if (!r || !r.move) return;
  if (r.move.flip) { const { card, from, to } = r.move.flip; lower(true); raise(card, from); if (pend) { pend.color = to; drawPend(); } return; } // nothing is played yet: straight to moving the wild
  const was = pend, el = $('.pd-card'); endPend(); sent = was.card.id; // from here a second tap finds nothing to play
  if (move(r.move) === false) { pend = was; sent = null; $('#app').inert = true; return; } // offline: it stays raised
  if (!LEARN) S.set('dr_played', true);
  pendEl.className = 'open out';
  const to = r.move.type === 'bank' ? pidEl(myId, 'bank') : r.move.type === 'prop' || r.move.type === 'move' ? pidEl(myId, 'sets') : $('[data-discard]');
  const a = !CALM && el && to && morph(el, { ...boxOf(to), width: 40 }, true, { easing: 'cubic-bezier(.4,0,.7,1)', end: { opacity: .3 } });
  if (a) a.onfinish = clearStage; else clearStage();
}
const boxOf = el => { const [x, y] = center(el); return { left: x - 20, top: y - 20, width: 40, height: 40 }; };
// After every update: keep the raised card if it can still be used, else put it back.
function pendSync() {
  sent = null;
  if (!pend) return;
  const c = pend.from ? mine().sets[pend.from]?.cards.find(x => x.id === pend.card.id) : V.hand.find(x => x.id === pend.card.id);
  if (!c || V.winner || lobby.paused || (V.pending && V.needs === myId && c.action !== 'nope') || picking() || (pend.from && !canPlay())) return lower(!c);
  pend.card = c; drawPend();
}

render();
if (LEARN) { document.body.classList.add('learn'); tutBoot(); } else Promise.race([loadCard(), new Promise(r => setTimeout(r, 2500))]).finally(connect);

function effects() {
  moreEffects();
  const lp = V.lastPlay;
  if (lp && lp.seq > lastSeq) {
    const fresh = lastSeq !== 0; lastSeq = lp.seq;
    if (fresh && lp.by !== myId) spotlight(lp); // (you just held your own card up yourself)
    if (fresh) { SFX.forPlay(lp); setTimeout(() => playAnim(lp), lp.by === myId && lp.how !== 'play' ? 0 : Math.max(0, spotUntil - Date.now() - 250)); }
  }
  const dc = V.deckCount; if (prevDeck !== null && dc < prevDeck && prevDeck - dc <= 5) drawAnim(prevDeck - dc, V.turn); prevDeck = dc;
  const me = V.players.find(p => p.id === myId), bank = me ? sum(me.bank) : 0;
  if (SFX.lastBank !== undefined && bank < SFX.lastBank) SFX.play('lose');
  SFX.lastBank = bank;
  const ask = V.pending && V.needs === myId ? V.pending.uid + V.pending.stage + V.pending.responder : '';
  if (ask && ask !== SFX.lastAsk) SFX.play('alert');
  SFX.lastAsk = ask;
  if (V.hand.length > (SFX.lastHand ?? 99)) SFX.play('deal', V.hand.length - SFX.lastHand);
  SFX.lastHand = V.hand.length;
  if (wasPassing && V.phase !== 'pass' && V.got) toast(`${nameOf(V.got.from)} passed you ${V.got.cards.map(id => V.hand.find(c => c.id === id)).filter(Boolean).map(handName).join(', ')}`, 6000);
  wasPassing = V.phase === 'pass';
  const turn = wasPassing ? '' : V.turn; // nobody's turn has started while cards are being passed
  if (turn !== lastTurn) { const was = lastTurn; lastTurn = turn; if (was !== null && V.turn === myId && !V.winner) { const sp = document.getElementById('spot'), busy = sp && sp.classList.contains('show'); setTimeout(() => { banner('Your turn'); SFX.play('turn'); }, busy ? 300 : 0); } }
  if (V.winner && V.winner !== lastWinner) { lastWinner = V.winner; if (!LEARN) window.NexusCoins?.afterGame("deal-rush"); confetti(V.winner === myId ? 160 : 60); SFX.play(V.winner === myId ? 'win' : 'lose_game'); }
  if (!V.winner) lastWinner = null;
}
let spotUntil = 0, prevDeck = null;
const PLAYWORD = { rent: ['RENT DUE!', 'gold'], birthday: ['PARTY TIME!', 'pink'], debt: ['PAY UP!', 'orange'], passgo: ['PAYDAY!', 'green'], doublerent: ['DOUBLE UP!', 'red'], house: ['HOUSE BUILT!', 'green small'], hotel: ['HOTEL BUILT!', 'red small'] };
function playAnim(lp) {
  if (!V) return;
  const c = lp.card, by = lp.by, pile = document.querySelector('[data-discard]') || document.querySelector('.t-mid');
  if (lp.how === 'bank') { const to = pidEl(by, 'bank'); coins(Math.min(c.value, 5), pile, to); floatText(to, `+${c.value}M`, 'pos'); return; }
  if (lp.how === 'prop') { const to = pidEl(by, 'sets'); fly([c], pile, to); return; }
  const key = c.type === 'rent' ? 'rent' : c.action, w = PLAYWORD[key];
  if (w) word(w[0], w[1], { then: () => {
    if (key === 'birthday') confetti(70);
    if (key === 'doublerent') { flash('#e03131'); shake(); }
    if (key === 'rent' || key === 'debt' || key === 'birthday') { const from = pidEl(by, 'sets'); if (from) { const [x, y] = center(from); shock(x, y, w[1]); } }
    if (key === 'house' || key === 'hotel') { const el = pidEl(by, 'sets'); if (el) { const [x, y] = center(el); burst(x, y, ['#4ade80', '#fff', '#ffcf3f']); } }
  } });
}
function shock(x, y, cls) {
  for (let i = 0; i < 3; i++) {
    const r = Object.assign(document.createElement('i'), { className: 'shock ' + cls }); r.style.left = x + 'px'; r.style.top = y + 'px';
    document.body.appendChild(r);
    r.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: .9 }, { transform: 'translate(-50%,-50%) scale(4)', opacity: 0 }], { duration: 900, delay: i * 180, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }).onfinish = () => r.remove();
  }
}
function drawAnim(n, pid) {
  const from = document.querySelector('[data-deck]'), to = pid === myId ? document.querySelector('.t-held') : (document.querySelector(`.t-seat[data-pid="${pid}"] [data-backs]`) || pidEl(pid, 'sets'));
  if (!from || !to) return;
  const [x0, y0] = center(from), r = to.getBoundingClientRect(), x1 = r.left + r.width / 2, y1 = r.top + Math.min(r.height / 2, 70);
  for (let i = 0; i < n; i++) {
    const el = Object.assign(document.createElement('div'), { className: 'flyer', innerHTML: backHTML() }); document.body.appendChild(el);
    el.animate([
      { transform: `translate(${x0}px,${y0}px) translate(-50%,-50%) scale(.8) rotate(0)`, opacity: 1 },
      { transform: `translate(${(x0 + x1) / 2 + (i - n / 2) * 30}px,${(y0 + y1) / 2 - 40}px) translate(-50%,-50%) scale(1) rotate(${(i - n / 2) * 12}deg)`, opacity: 1, offset: .5 },
      { transform: `translate(${x1 + (i - n / 2) * 24}px,${y1}px) translate(-50%,-50%) scale(.5) rotate(0)`, opacity: 0 }],
      { duration: 650, delay: i * 110, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' }).onfinish = () => el.remove();
  }
}
function spotlight(lp) {
  if (busy()) return;
  spotUntil = Date.now() + (lp.how === 'play' ? 1500 : 700); wordFree = Math.max(wordFree, spotUntil);
  document.querySelectorAll('.fxword,.banner').forEach(x => x.remove());
  const el = document.getElementById('spot') || Object.assign(document.body.appendChild(document.createElement('div')), { id: 'spot' });
  const who = lp.by === myId ? 'You' : nameOf(lp.by), c = lp.card;
  const verb = lp.how === 'bank' ? `banked ${c.value}M` : lp.how === 'prop' ? 'played a property' : c.action === 'nope' ? 'said NOPE!' : `played ${cardTitle(c)}`;
  el.innerHTML = `<div class="spotcard">${cardHTML({ ...c, artId: c.id, id: undefined })}</div><div class="spotcap"><b>${esc(who)}</b> ${esc(verb)}</div>`;
  el.className = 'show ' + (c.action === 'dealbreaker' || c.action === 'nope' ? 'big' : '') + (lp.how === 'play' ? '' : ' quick');
  el.onclick = () => { el.className = ''; }; clearTimeout(el._t); el._t = setTimeout(() => el.className = '', (lp.how === 'play' ? 2400 : 1300) * (lobby.settings && lobby.settings.speed === 'fast' ? .65 : 1));
}
function banner(text) {
  const now = Date.now(), start = Math.max(now, wordFree); wordFree = start + 1700;
  setTimeout(() => {
    document.querySelectorAll('.fxword,.banner').forEach(x => x.remove()); const sp = document.getElementById('spot'); if (sp) sp.className = '';
    const el = Object.assign(document.createElement('div'), { className: 'banner', innerHTML: `<span>${text}</span>` });
    document.body.appendChild(el); setTimeout(() => el.remove(), 1600);
  }, start - now);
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
      case 'tick': T(1400, 0, .06, { type: 'square', vol: .08 }); break;
      case 'beep': T(500 + (6 - n) * 140, 0, .18, { type: 'square', vol: .16 }); T(1000 + (6 - n) * 280, 0, .1, { type: 'triangle', vol: .1 }); break;
      case 'buzzer': T(110, 0, .6, { type: 'sawtooth', vol: .22 }); T(116, 0, .6, { type: 'sawtooth', vol: .22 }); N(0, .5, { freq: 400, vol: .3 }); break;
      case 'siren': for (let i = 0; i < 3; i++) { T(660, i * .32, .16, { type: 'sawtooth', vol: .11, to: 990 }); T(990, i * .32 + .16, .16, { type: 'sawtooth', vol: .11, to: 660 }); } N(0, .9, { freq: 120, type: 'lowpass', vol: .5 }); break;
      case 'swoosh': N(0, .45, { freq: 400, to: 5000, q: 1.5, vol: .5 }); break;
      case 'coin': T(1975, 0, .12, { type: 'square', vol: .06 }); T(2637, .06, .2, { type: 'square', vol: .06 }); break;
      case 'pop': T(600, 0, .08, { vol: .2, to: 1200 }); break;
      case 'fanfare': [523, 659, 784, 1047].forEach((f, i) => T(f, i * .09, .5, { type: 'sawtooth', vol: .07 })); [1047, 1319, 1568].forEach(f => T(f, .4, .8, { type: 'triangle', vol: .1 })); break;
      case 'whoosh_in': N(0, .3, { freq: 5000, to: 300, q: 1, vol: .35 }); break;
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
const sortCards = cs => cs.slice().sort((a, b) => handRank(a) - handRank(b));
function endTurn() {
  if (V.playsLeft > 0 && V.hand.length) return confirmSheet('End turn?', `You still have ${V.playsLeft} play${V.playsLeft > 1 ? 's' : ''} left.`, 'End turn', () => move({ type: 'end' }));
  move({ type: 'end' });
}
function secsLeft() { return V && V.deadline ? Math.max(0, Math.ceil((V.deadline - (Date.now() + clockOff)) / 1000)) : 0; }
// Only translate the property in a move or payment breakdown, leaving player names untouched.
function logText(text) {
  const titles = deckTitles[document.documentElement.dataset.theme];
  if (!titles || LEARN) return text;
  return text
    .replace(/ (played |is swiping )(.+?)(?= from |$)/, (match, verb, name) => {
      const index = propertyNames.indexOf(name);
      return index < 0 ? match : ' ' + verb + titles[index];
    })
    .replace(/\(([^)]+)\)$/, (match, inner) => '(' + inner.replace(/([A-Z][A-Za-z ]+?)(?= \d+M\b)/g, name => {
      const index = propertyNames.indexOf(name);
      return index < 0 ? name : titles[index];
    }) + ')');
}
function logHTML(entries, compact) {
  let out = '', cur = null;
  for (const e of entries) {
    if (e.k === 'turn') { out += `<div class="lt">${compact ? '' : `<span>T${e.n}</span>`}${esc(e.s)}</div>`; cur = e.n; continue; }
    out += `<div class="le ${e.k}">${esc(logText(e.s))}</div>`;
  }
  return out || '<div class="le">Nothing yet.</div>';
}
function settingsHTML(host) {
  const st = { timer: 60, speed: 'normal', diff: 'normal', pass: false, ...(lobby.settings || {}) };
  const row = (label, key, opts) => `<div class="setrow"><span>${label}</span><div class="seg">${opts.map(([v, t]) => `<button class="${st[key] === v ? 'on' : ''}" ${host ? on(() => send({ t: 'settings', [key]: v })) : 'disabled'}>${t}</button>`).join('')}</div></div>`;
  return `<div class="panel"><h3>Game settings${host ? '' : ' (host)'}</h3>
    ${row('Turn timer', 'timer', [[0, 'Off'], [30, '30s'], [40, '40s'], [60, '60s'], [90, '90s']])}
    ${row('Bot speed', 'speed', [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast']])}
    ${row(V && !V.winner ? 'Pass 3 (next game)' : 'Pass 3', 'pass', [[false, 'Off'], [true, 'On']])}
    ${V ? '' : row('Bot level', 'diff', LEVELS)}</div>`;
}
function toggleSort() { sortHand = !sortHand; S.set('dr_sort', sortHand); render(); }
function toggleSound() { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); toast(SFX.muted ? 'Sound off' : 'Sound on'); }
function showMenu() {
  if (LEARN) return tutMenu();
  const host = isHost(), live = !V.winner, item = (label, fn, cls = '') => `<button class="opt ${cls}" ${on(() => { closeModal(); fn(); })}>${label}</button>`;
  openModal(() => `<h2>Menu</h2><div class="sub">Room ${esc(lobby.code)} · Turn ${V.turnNo || 1}</div>
    <div class="opts grid2">
      ${live ? item(lobby.paused ? '▶ Resume' : '⏸ Pause', () => send({ t: lobby.paused ? 'resume' : 'pause' }), lobby.paused ? 'primary' : '') : ''}
      ${item(`💬 Chat${unread() ? ` <em class="badge static">${unread()}</em>` : ''}`, openChat)}
      ${item("🃏 All cards", showTable)}${item('📜 Turn log', showLog)}
      ${item(SFX.muted ? '🔇 Sound: off' : '🔊 Sound: on', toggleSound)}${item(`↕ Sort hand: ${sortHand ? 'on' : 'off'}`, toggleSort)}
      ${item('❓ How to play', showRules)}<button class="opt" data-pals>👋 Friends</button>
      ${item('🔗 Share link', () => shareLink(location.origin + location.pathname + '?room=' + lobby.code))}
    </div>
    ${scoreHTML()}
    ${settingsHTML(host).replace('class="panel"', 'class="panel flat"')}
    ${stylePicker()}
    <div class="opts">
      ${host && live ? lobby.members.filter(m => !m.bot && m.id !== myId).map(m => item(`🤖 Let a bot play for ${esc(m.name)}${m.online ? '' : ' <em class="off">offline</em>'}`, () => confirmSheet(`Let a bot play for ${m.name}?`, `${m.online ? 'They are still connected. ' : 'They look disconnected. '}They can take back control any time.`, 'Hand to bot', () => send({ t: 'autoplay', id: m.id })))).join('') : ''}
      ${host ? item('🔄 Restart game', () => confirmSheet('Restart the game?', 'Everyone gets a fresh deal. The current game is lost.', 'Restart game', () => send({ t: 'rematch' })))
        + item('🚪 Back to lobby', () => confirmSheet('Back to lobby?', 'Ends this game so you can change players or bots.', 'Back to lobby', () => send({ t: 'lobby' }))) : ''}
      ${host && lobby.games ? item('🧹 Reset scoreboard', () => confirmSheet('Reset the scoreboard?', 'Win counts go back to zero.', 'Reset scores', () => send({ t: 'resetScores' }))) : ''}
      ${soloWithBots()
        ? item('⏹ End game', () => confirmSheet('End this game?', 'Ends this bot game without changing XP or recording a loss.', 'End game', leave), 'danger')
        : item('🚪 Leave game', () => confirmSheet('Leave the game?', live ? 'A bot takes your seat. Leaving counts as a forfeit with no XP when this match finishes.' : 'You\'ll leave this room.', 'Leave', leave), 'danger')}
      ${doneBtn()}</div>
    ${PHONE() ? '' : `<div class="keys"><kbd>H</kbd> cards · <kbd>P</kbd> pause · <kbd>E</kbd> end turn · <kbd>S</kbd> sort · <kbd>C</kbd> chat · <kbd>M</kbd> mute · <kbd>Esc</kbd> close</div>`}`);
}

// ---------- chat + turn log: a side panel on big screens (a switch, remembered per device), a drawer on phones ----------
let drawer = false, chatDraft = '', lastChatSeen = Number(S.get('dr_chatseen')) || 0, lastChatId = null, lastFx = null, prevSets = {}, clockState = { dl: null, last: null, up: false };
let panelOn = S.get('dr_panel') !== false;
const SIDE = () => panelOn && !PHONE() && !LEARN ? 'one' : 'none', WIDE = () => SIDE() === 'one';
function setPanel(v, tab) { panelOn = v; S.set('dr_panel', v); if (tab) { sideTab = tab; S.set('dr_tab', tab); } render(); if (v && tab === 'chat') document.getElementById('chatin')?.focus(); }
function openChat() { if (!PHONE()) return setPanel(true, 'chat'); drawer = true; sideTab = 'chat'; render(); }
let sideTab = S.get('dr_tab') || 'chat';
const EMOTES = ['😂', '😈', '🔥', '😡', '👀', '💀', '🙏', 'GG'];
document.addEventListener('input', e => { if (e.target.id === 'chatin') chatDraft = e.target.value; });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-h][role="button"]')) { e.preventDefault(); e.target.click(); return; } if (e.target.id === 'chatin' && e.key === 'Enter') { e.preventDefault(); sendChat(); } });
function sendChat(text) {
  const t = (text || chatDraft).trim(); if (!t) return;
  send({ t: 'chat', text: t }); if (!text) chatDraft = '';
  const ci = document.getElementById('chatin'); if (ci && !text) ci.value = '';
}
const chatVisible = () => (WIDE() || drawer) && sideTab === 'chat';
const unread = () => (lobby.chat || []).filter(m => m.id > lastChatSeen && m.by !== myId).length;
const dotHTML = () => unread() && !chatVisible() ? `<em class="badge" aria-label="${unread()} unread">${unread()}</em>` : '';
function tabsPanel() {
  return `<div class="stabs">${[['chat', '💬 Chat'], ['log', '📜 Turn log']].map(([k, t]) => `<button class="${sideTab === k ? 'on' : ''}" ${on(() => { sideTab = k; S.set('dr_tab', k); render(); })}>${t}${k === 'chat' ? dotHTML() : ''}</button>`).join('')}${PHONE() ? `<button class="x" aria-label="Close" ${on(() => { drawer = false; render(); })}>✕</button>` : ''}</div>
    ${sideTab === 'chat' ? `<div class="msgs" data-keep="end">${msgsHTML()}</div>
    <div class="emotes">${EMOTES.map(e => `<button ${on(() => sendChat(e))}>${e}</button>`).join('')}</div>
    <div class="chatbar"><input id="chatin" class="txt" maxlength="160" aria-label="Chat message" placeholder="Message…" value="${esc(chatDraft)}" autocomplete="off"><button class="btn small primary" ${on(() => sendChat())}>Send</button></div>`
    : `<div class="tlog side" data-keep="end">${logHTML(V.log.slice(-150))}</div>`}`;
}
function msgsHTML() {
  const msgs = lobby.chat || [];
  return msgs.map(m => `<div class="msg ${m.by === myId ? 'me' : ''} ${/^\p{Extended_Pictographic}+$/u.test(m.text) || m.text === 'GG' ? 'emoji' : ''}"><span>${esc(m.name)}</span><p>${esc(m.text)}</p></div>`).join('') || '<div class="hint" style="padding:20px 0">No messages yet. Start the trash talk.</div>';
}
// The countdown in the top bar: the number changes once a second, the bar glides in between on its own.
function tick() {
  if (document.hidden) return;
  if (!V || !V.deadline || V.winner) { document.body.classList.remove('urgent'); return; }
  if (clockState.dl !== V.deadline) clockState = { dl: V.deadline, last: null, up: false };
  const total = ((lobby.settings && lobby.settings.timer) || 60) * 1000, left = secsLeft(), mineNow = V.needs === myId, num = $('[data-clock]');
  if (left === clockState.last && num?.textContent) return;
  const news = left !== clockState.last; clockState.last = left;
  if (num) { num.textContent = left + 's'; $('[data-arc]').style.transform = `scaleX(${Math.max(0, Math.min(1, (left - 1) * 1000 / total))})`; num.parentElement.classList.toggle('low', left <= 10); }
  document.body.classList.toggle('urgent', mineNow && left <= 10 && left > 0);
  if (!news) return;
  if (mineNow && left <= 5 && left > 0) { countdown(left); SFX.play('beep', left); }
  else if (left > 0 && left <= (mineNow ? 10 : 5)) SFX.play('tick');
  if (mineNow && left === 0 && !clockState.up) { clockState.up = true; word("TIME'S UP!", 'red'); flash('#e03131'); shake(); SFX.play('buzzer'); }
}
setInterval(tick, 200);

function countdown(n) {
  const el = Object.assign(document.createElement('div'), { className: 'countdown', textContent: n });
  document.body.appendChild(el); setTimeout(() => el.remove(), 950);
}

// ---------- effects layer ----------
const busy = () => document.querySelector('.prompt, .ask, #modal.open, #pend.open'); // something needs an answer: no big effects over it
function pidEl(id, what) {
  const area = document.querySelector(id === myId ? '.t-mine' : `.t-seat[data-pid="${id}"]`); if (!area) return null;
  return area.querySelector(what === 'bank' ? '.cash' : '.sets') || area;
}
function center(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)]; }
let wordFree = 0;
function word(text, cls = '', opts = {}) {
  const now = Date.now(), start = Math.max(now, wordFree, opts.after || 0);
  if (start - now > 4500) return;
  wordFree = start + 1750;
  const show = () => {
    if (busy()) return;
    if (Date.now() < spotUntil - 60) { wordFree = Math.max(wordFree, spotUntil + 1750); return setTimeout(show, spotUntil - Date.now()); }
    document.querySelectorAll('.fxword,.banner').forEach(x => x.remove()); const sp = document.getElementById('spot'); if (sp) sp.className = '';
    const el = Object.assign(document.createElement('div'), { className: 'fxword ' + cls, innerHTML: `<span>${esc(text)}</span>` });
    document.body.appendChild(el); setTimeout(() => el.remove(), 1700);
    if (opts.then) opts.then();
  };
  setTimeout(show, start - now);
}
function flash(color) {
  const el = Object.assign(document.createElement('div'), { className: 'flash' }); el.style.background = color;
  document.body.appendChild(el); setTimeout(() => el.remove(), 700);
}
function shake() { const a = document.getElementById('app'); a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake'); setTimeout(() => a.classList.remove('shake'), 650); }
function floatText(el, text, cls) {
  if (!el) return; const [x, y] = center(el);
  const f = Object.assign(document.createElement('div'), { className: 'floattxt ' + cls, textContent: text }); f.style.left = x + 'px'; f.style.top = y + 'px';
  document.body.appendChild(f); setTimeout(() => f.remove(), 1600);
}
function burst(x, y, colors = ['#ffcf3f', '#fff', '#ff7a59']) {
  for (let i = 0; i < 14; i++) {
    const p = Object.assign(document.createElement('i'), { className: 'spark' }), a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 70;
    p.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]}`;
    document.body.appendChild(p);
    p.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) scale(0)`, opacity: 0 }], { duration: 600 + Math.random() * 300, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => p.remove();
  }
}
function fly(cards, from, to, opts = {}) {
  if (!from || !to) return;
  const [x0, y0] = center(from), [x1, y1] = center(to), mx = (x0 + x1) / 2 + (opts.bend || 0), my = Math.min(y0, y1) - 140;
  cards.slice(0, 6).forEach((c, i) => {
    const el = Object.assign(document.createElement('div'), { className: 'flyer', innerHTML: cardHTML({ ...c, artId: c.id, id: undefined }) });
    document.body.appendChild(el);
    el.animate([
      { transform: `translate(${x0}px,${y0}px) translate(-50%,-50%) scale(.3) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${x0}px,${y0 - 30}px) translate(-50%,-50%) scale(1.1) rotate(-10deg)`, opacity: 1, offset: .18 },
      { transform: `translate(${mx}px,${my}px) translate(-50%,-50%) scale(1.45) rotate(12deg)`, opacity: 1, offset: .55 },
      { transform: `translate(${x1}px,${y1}px) translate(-50%,-50%) scale(.4) rotate(0deg)`, opacity: .85 }],
      { duration: 1250, delay: i * 160, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'both' }).onfinish = () => { el.remove(); burst(x1, y1); };
  });
}
function coins(amount, from, to) {
  if (!from || !to) return;
  const [x0, y0] = center(from), [x1, y1] = center(to), n = Math.min(14, Math.max(3, amount * 2));
  for (let i = 0; i < n; i++) {
    const c = Object.assign(document.createElement('div'), { className: 'flycoin', textContent: 'M' }), jx = (Math.random() - .5) * 80, jy = (Math.random() - .5) * 40;
    document.body.appendChild(c);
    c.animate([
      { transform: `translate(${x0}px,${y0}px) translate(-50%,-50%) scale(.2)`, opacity: 0 },
      { transform: `translate(${x0 + jx}px,${y0 + jy - 40}px) translate(-50%,-50%) scale(1.1)`, opacity: 1, offset: .25 },
      { transform: `translate(${x1}px,${y1}px) translate(-50%,-50%) scale(.6)`, opacity: 1 }],
      { duration: 900 + Math.random() * 300, delay: i * 55, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'both' }).onfinish = () => { c.remove(); if (i % 3 === 0) SFX.play('coin'); if (i === n - 1) burst(x1, y1, ['#ffcf3f', '#ffe9a0', '#fff']); };
  }
}
function playFx(f) {
  const kindPay = f.kind === 'pay', from = pidEl(f.from, kindPay ? 'bank' : 'sets'), to = pidEl(f.to, kindPay ? 'bank' : 'sets');
  const victim = f.from === myId, thief = f.to === myId;
  if (f.kind === 'heist') {
    word('HEIST!', 'red'); flash('#e03131'); shake(); SFX.play('siren');
    setTimeout(() => { fly(f.cards, from, to); SFX.play('swoosh'); }, 350);
    if (victim) { document.body.classList.add('robbed'); setTimeout(() => document.body.classList.remove('robbed'), 1800); floatText(from, `-${COLORS[f.color].label} set`, 'neg'); }
    if (thief) floatText(to, 'SET STOLEN!', 'pos');
  } else if (f.kind === 'steal') {
    word('SWIPED!', 'green'); SFX.play('swoosh'); fly(f.cards, from, to);
    if (victim) { flash('#e03131'); shake(); }
  } else if (f.kind === 'swap') {
    word('SWAP!', 'orange'); SFX.play('swoosh');
    if (f.cards[0]) fly([f.cards[0]], from, to, { bend: -80 }); if (f.cards[1]) fly([f.cards[1]], to, from, { bend: 80 });
  } else if (f.kind === 'pay') {
    SFX.play('cash'); coins(f.amount, from, to);
    const props = (f.cards || []).filter(c => c.type === 'prop' || c.type === 'wild'); if (props.length) fly(props, pidEl(f.from, 'sets'), pidEl(f.to, 'sets'));
    floatText(from, `-${f.amount}M`, 'neg'); setTimeout(() => floatText(to, `+${f.amount}M`, 'pos'), 700);
    if (victim && f.amount >= 5) shake();
  } else if (f.kind === 'blocked') {
    word('BLOCKED!', 'blue'); SFX.play('nope');
  }
}
function chatFx() {
  const msgs = lobby.chat || [], newest = msgs.length ? msgs[msgs.length - 1].id : 0;
  if (lastChatId === null) lastChatId = newest;
  else if (newest > lastChatId) {
    const fresh = msgs.filter(m => m.id > lastChatId).slice(-3);
    fresh.forEach(m => { bubble(m.by, m.text); if (m.by !== myId) SFX.play('pop'); });
    lastChatId = newest;
  }
  if (chatVisible() && newest > lastChatSeen) { lastChatSeen = newest; S.set('dr_chatseen', newest); }
}
function moreEffects() {
  chatFx();
  for (const p of V.players) { // money moved: the bank jumps
    const v = sum(p.bank), was = prevBank[p.id]; prevBank[p.id] = v;
    if (was !== undefined && was !== v && !CALM) pidEl(p.id, 'bank')?.animate([{ transform: 'none' }, { transform: 'scale(1.18)', filter: v > was ? 'hue-rotate(60deg)' : 'hue-rotate(-40deg)' }, { transform: 'none' }], 600);
  }
  // steals / payments / blocks
  const fx = V.fx || [];
  if (lastFx === null || V.fxSeq < lastFx) lastFx = V.fxSeq || 0;
  else {
    const fresh = fx.filter(f => f.seq > lastFx); lastFx = V.fxSeq || lastFx;
    const wait = Math.max(0, spotUntil - Date.now());
    fresh.forEach((f, i) => setTimeout(() => playFx(f), wait + i * 900));
  }
  // completed sets
  for (const p of V.players) {
    const n = p.complete.length, was = prevSets[p.id]; prevSets[p.id] = n;
    if (was === undefined || n <= was || V.winner) continue;
    setTimeout(() => {
      const el = pidEl(p.id, 'sets'); if (el) { const [x, y] = center(el); burst(x, y, ['#ffcf3f', '#4ade80', '#fff']); burst(x, y, ['#ffcf3f', '#ff7a59']); }
      SFX.play('fanfare');
      word(p.id === myId ? 'SET COMPLETE!' : n >= 2 ? `${p.name}: 1 SET FROM WINNING` : `${p.name} completed a set`, p.id === myId ? 'gold' : n >= 2 ? 'red' : 'gold small');
    }, 1300);
  }
}
function bubble(pid, text) {
  const el = document.querySelector(pid === myId ? '.t-hand' : `.t-seat[data-pid="${pid}"] .t-head`); if (!el) return;
  document.querySelectorAll(`.bubble[data-p="${pid}"]`).forEach(x => x.remove());
  const r = el.getBoundingClientRect(), b = Object.assign(document.createElement('div'), { className: 'bubble', textContent: text }); b.dataset.p = pid;
  b.style.left = Math.min(innerWidth - 90, Math.max(90, r.left + r.width / 2)) + 'px'; b.style.top = (pid === myId ? r.top - 10 : r.bottom - 6) + 'px';
  if (pid === myId) b.classList.add('up');
  document.body.appendChild(b); setTimeout(() => b.remove(), 3400);
}

// ---------- keyboard shortcuts (desktop) ----------
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (pend) lower(); else if ($('#modal').classList.contains('open')) closeModal(); else if (drawer) { drawer = null; render(); } return; }
  if (!V || !lobby || pend) return;
  if (k === 'p' && !V.winner) send({ t: lobby.paused ? 'resume' : 'pause' });
  else if (k === 'e' && V.turn === myId && V.phase === 'play' && !V.pending && !lobby.paused) endTurn();
  else if (k === 's') toggleSort();
  else if (k === 'm') { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); render(); toast(SFX.muted ? 'Sound off' : 'Sound on'); }
  else if (k === 'h') { $('#modal').classList.contains('open') ? closeModal() : showTable(); }
  else if (k === 'c') { e.preventDefault(); PHONE() ? openChat() : setPanel(!panelOn, 'chat'); }
});

// ================= Learn to play: a scripted local game vs Ava, on the real rules engine (no server) =================
var TUT = { g: null, i: 0, max: 0, timer: null, lastTarget: null, ring: null, coach: null };
function loadScript(src) { return new Promise((ok, no) => { const el = Object.assign(document.createElement('script'), { src, onload: ok, onerror: no }); document.head.appendChild(el); }); }
async function tutBoot() {
  try { await loadScript('engine.js'); await loadScript('tutorial.js'); }
  catch { toast("Couldn't load the tutorial. Check your connection."); return; }
  tutReset();
}
function tutReset() {
  clearTimeout(TUT.timer); TUT.timer = null;
  const name = (nxCard && nxCard.name) || S.get('dr_name') || 'You';
  TUT.g = DR_TUTORIAL.setup(DR_ENGINE, { you: name }); TUT.i = 0; TUT.max = 0; TUT.seen = {};
  myId = DR_TUTORIAL.YOU; lastSeq = 0; lastTurn = null; lastWinner = null; firstPaint = true; seen = new Set(); prevBank = {}; prevSets = {}; lastFx = null; prevDeck = null;
  lobby = { code: 'LEARN', host: myId, hostOffline: false, settings: { timer: 0, speed: 'normal' }, paused: null, wins: {}, games: 0, ready: [], chat: [],
    members: [{ id: myId, name, bot: false, online: true, card: nxCard ? { name: nxCard.name, level: nxCard.level, avatar: nxCard.avatar } : null },
      { id: DR_TUTORIAL.AVA, name: 'Ava', bot: true, online: true }] };
  tutSync();
}
function tutSync() {
  V = JSON.parse(JSON.stringify(TUT.g.view(myId))); V.deadline = null;
  tutAdvance(); render(); tutBot();
}
const tutStep = () => DR_TUTORIAL.STEPS[TUT.i], tutFront = () => DR_TUTORIAL.STEPS[TUT.max];
function tutAdvance() { // the frontier step moves on by itself once its goal is met
  const st = DR_TUTORIAL.STEPS;
  while (TUT.max < st.length - 1) {
    const s = st[TUT.max];
    if (s.ready && s.ready(TUT.g)) TUT.seen[TUT.max] = true; // a step only counts as done after it was shown for real
    if (!s.done || (s.ready && !TUT.seen[TUT.max]) || !s.done(TUT.g)) break;
    if (TUT.i === TUT.max) TUT.i++; TUT.max++;
  }
}
function tutBot() { // Ava thinks for a moment, then makes her (scripted) move
  const g = TUT.g;
  if (TUT.timer || g.phase === 'over' || g.needs() !== DR_TUTORIAL.AVA) return;
  TUT.timer = setTimeout(() => {
    TUT.timer = null; if (TUT.g !== g) return;
    const e = g.act(DR_TUTORIAL.AVA, DR_TUTORIAL.avaMove(g)); if (e) g.act(DR_TUTORIAL.AVA, { type: 'end' });
    tutSync();
  }, 1500);
}
function tutSend(m) {
  if (m.t !== 'act') { if (m.t !== 'chat') toast('Not in the practice game'); return; }
  const g = TUT.g, st = tutFront(), mv = m.move;
  if (st.ready && !TUT.seen[TUT.max] && !st.ready(g)) return toast("Hang on, it's Ava's move");
  const ok = st.allow ? st.allow(mv, g) : 'Tap Next on the coach card to keep going.';
  if (ok !== true) { toast(ok.replace(/<[^>]+>/g, '')); render(); return; }
  if (TUT.i !== TUT.max) TUT.i = TUT.max;
  const e = g.act(myId, mv); if (e) toast(e);
  tutSync();
}
function tutBack() { TUT.i = Math.max(0, TUT.i - 1); render(); }
function tutNext() {
  if (TUT.i < TUT.max) TUT.i++;
  else if (!tutFront().done && TUT.max < DR_TUTORIAL.STEPS.length - 1) { TUT.max++; TUT.i = TUT.max; tutAdvance(); }
  render();
}
function tutSkip() { confirmSheet('Skip the tutorial?', 'You can come back to it from the home screen any time.', 'Skip', () => { location.href = location.pathname; }); }
function tutMenu() {
  openModal(() => `<h2>Practice game</h2><div class="sub">Step ${TUT.max + 1} of ${DR_TUTORIAL.STEPS.length}</div><div class="opts">
    <button class="opt" ${on(() => { closeModal(); tutReset(); })}>🔄 Start the tutorial over</button>
    <button class="opt" ${on(() => { closeModal(); showRules(); })}>❓ Rules summary</button>
    ${stylePicker()}
    <button class="opt" ${on(() => { closeModal(); toggleSound(); })}>${SFX.muted ? '🔇 Sound: off' : '🔊 Sound: on'}</button>
    <button class="opt" ${on(() => { location.href = location.pathname; })}>⏭ Skip to the home screen</button>
    <a class="opt" href="${esc(hubUrl())}">🏠 Back to Nick's Nexus</a>
    ${doneBtn()}</div>`);
}
function tutWinHTML() {
  return `<div class="prompt"><div class="sheet winner"><div class="trophy">🏆</div><h2>You win!</h2>
    <div class="sub">Three full sets. You know how to play Deal Rush: bank cash, build sets, charge rent, steal, say Nope!, and watch your hand limit.</div><div class="opts">
    <button class="opt primary" ${on(() => { location.href = location.pathname + '?mode=bots'; })}>🤖 Play vs bots</button>
    <button class="opt" ${on(tutReset)}>🔄 Replay the tutorial</button>
    <button class="opt" ${on(() => { location.href = location.pathname; })}>Home</button>
    <a class="opt" href="${esc(hubUrl())}">🏠 Back to Nick's Nexus</a></div></div></div>`;
}
// coach card + highlight ring, drawn on top of the live table
const front = () => TUT.i === TUT.max, docked = () => !!(pend || document.querySelector('.prompt') || $('#modal').classList.contains('open'));
function tutTargetEl() {
  const g = TUT.g, st = tutStep(); if (!st || (st.ready && !st.ready(g) && TUT.i === TUT.max)) return null;
  if ($('#modal').classList.contains('open')) return null;
  // a card is raised: point at the choice this step wants, then at the check
  if (pend) { const pick = st.choose && pendEl.querySelector(st.choose); return pick && pick.getAttribute('aria-pressed') !== 'true' ? pick : pendEl.querySelector('.yes'); }
  // once the cards are picked, point at the check that finishes the job
  const ready = front() && document.querySelector('.dock .yes:not([disabled]), .paybar .yes:not([disabled])'); if (ready) return ready;
  let t = typeof st.target === 'function' ? st.target(g) : st.target; if (!t) return null;
  if (/^#[\w-]+$/.test(t)) { const id = t.slice(1); return document.querySelector(`.prompt [data-cid="${id}"]`) || document.querySelector(`.t-held [data-cid="${id}"]`) || document.querySelector(`[data-cid="${id}"]`); }
  return document.querySelector(t);
}
function tutPaint() {
  if (!TUT || !TUT.g) return; // (render runs once before this part of the file loads)
  const st = tutStep(), g = TUT.g, front = TUT.i === TUT.max, up = !!(pend && front && st.allow), waiting = front && st.ready && !TUT.seen[TUT.i] && !st.ready(g);
  let c = TUT.coach; if (!c) { c = TUT.coach = Object.assign(document.createElement('div'), { className: 'tut-coach' }); document.body.appendChild(c); }
  if (g.winner) { c.style.display = 'none'; tutRing(null); return; }
  c.style.display = '';
  const n = DR_TUTORIAL.STEPS.length, needsNext = !front || !st.done;
  const title = waiting ? "Ava's move" : st.title, text = waiting ? 'Watch what Ava does…' : up ? st.then || 'Now press the <b>green check</b> to play it.' : st.text;
  const html = `<div class="tc-top"><span class="tc-step">${TUT.i + 1} / ${n}</span><b>${title}</b><button class="tc-skip" data-tut="skip">Skip</button></div>
    <div class="tc-text">${text}</div>
    <div class="tc-bar"><i style="width:${Math.round((TUT.max + (g.winner ? 1 : 0)) / n * 100)}%"></i></div>
    <div class="tc-nav"><button class="btn small" data-tut="back" ${TUT.i ? '' : 'disabled'}>‹ Back</button>
    ${needsNext ? `<button class="btn small primary" data-tut="next">Next ›</button>` : `<span class="tc-do">${waiting || !st.allow ? '⏳ Ava is playing' : '👆 Your move'}</span>`}</div>`;
  if (TUT.html !== html) c.innerHTML = TUT.html = html; // (the ring check below runs often)
  c.classList.toggle('docked', docked());
  c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Tutorial');
  if (TUT.kbd && (!document.activeElement || document.activeElement === document.body)) { const b = c.querySelector('[data-tut="next"]') || c.querySelector('[data-tut="back"]:not([disabled])'); if (b) b.focus(); }
  tutRing(tutTargetEl());
}
document.addEventListener('keydown', e => { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') TUT.kbd = true; }, true);
document.addEventListener('pointerdown', () => { TUT.kbd = false; }, true);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tut]'); if (!b) return;
  SFX.play('tap'); const k = b.dataset.tut;
  if (k === 'next') tutNext(); else if (k === 'back') tutBack(); else if (k === 'skip') tutSkip();
});
function tutRing(el) {
  let r = TUT.ring; if (!r) { r = TUT.ring = Object.assign(document.createElement('div'), { className: 'tut-ring' }); document.body.appendChild(r); }
  TUT.el = el;
  if (!el) { r.style.display = 'none'; TUT.lastTarget = null; return; }
  if (TUT.lastTarget !== el) { const sh = el.closest('.pay-l, .pd-picks'); if (sh) { const b = el.getBoundingClientRect(), s2 = sh.getBoundingClientRect(); if (b.bottom > s2.bottom - 8) sh.scrollBy({ top: b.bottom - s2.bottom + 16, behavior: 'smooth' }); else if (b.top < s2.top + 8) sh.scrollBy({ top: b.top - s2.top - 16, behavior: 'smooth' }); } } // targets inside a long list come into view
  TUT.lastTarget = el;
  tutPlace();
}
// guided steps: only the highlighted card (and only the right choice once it's raised) can be used,
// and table parts the step doesn't use are taken out of the tab order
function tutLock(el) {
  const st = tutStep(), g = TUT.g, frontStep = TUT.i === TUT.max && !g.winner;
  const acting = frontStep && st && st.allow && !(st.ready && !TUT.seen[TUT.i] && !st.ready(g));
  const handCard = acting && el && el.isConnected && el.matches('.t-held .card') ? el : null;
  document.body.classList.toggle('tut-handlock', !!handCard);
  document.querySelectorAll('.t-held .card').forEach(k => {
    const off = !!handCard && k !== handCard;
    k.toggleAttribute('inert', off); k.classList.toggle('tut-target', k === handCard);
  });
  // steps with nothing to do on the table (read and tap Next, or watch Ava): the table can't be tabbed into
  const passive = !acting && !docked();
  document.querySelectorAll('.t-held, .t-seats, .t-mine, .t-mid, .dock').forEach(k => k.toggleAttribute('inert', passive));
  // a raised card: only the choice this step is about (putting it back always works)
  pendEl.querySelectorAll('[data-v]').forEach(o => { const off = !(st && st.choose && o.matches(st.choose)); o.toggleAttribute('inert', off); o.classList.toggle('tut-off', off && o.getAttribute('aria-pressed') !== 'true'); });
}
function tutPlace() {
  const r = TUT.ring, el = TUT.el, c = TUT.coach; if (!r || !c) return;
  tutLock(el);
  const b = el?.isConnected && el.getBoundingClientRect();
  if (!b) { r.style.display = 'none'; } else {
    const pad = 6;
    r.style.display = ''; Object.assign(r.style, { left: b.left - pad + 'px', top: b.top - pad + 'px', width: b.width + pad * 2 + 'px', height: b.height + pad * 2 + 'px' });
  }
  // keep the coach clear of what it points at: below targets up top, above targets down low
  if (c.classList.contains('docked') || !b) { c.style.top = ''; c.style.bottom = ''; return; }
  const h = c.offsetHeight, mid = document.querySelector('.t-mid');
  if (mid) { // best spot: over the deck/discard in the middle of the table, if that doesn't hide the target
    const m = mid.getBoundingClientRect(), top = Math.max(8, m.top + (m.height - h) / 2);
    if (top + h < b.top - 4 || top > b.bottom + 4) { c.style.top = top + 'px'; c.style.bottom = 'auto'; return; }
  }
  if (b.top + b.height / 2 < innerHeight * .45) { c.style.top = Math.min(innerHeight - h - 8, b.bottom + 14) + 'px'; c.style.bottom = 'auto'; }
  else { c.style.bottom = 'auto'; c.style.top = Math.max(8, b.top - h - 14) + 'px'; }
}
if (LEARN) setInterval(() => {
  if (document.hidden || !TUT.g) return;
  const want = tutTargetEl(); if (want !== TUT.el) tutRing(want); else tutPlace(); // modals open/close without a render
  if (TUT.coach) TUT.coach.classList.toggle('docked', docked());
}, 150);

// ---------- touch: swipe a hand card up to raise it, a raised card down to put it back ----------
// Holding or sliding along the hand shows a big preview; on desktop, hovering does.
let zoomSync = () => { };
(() => {
  const z = document.createElement('div'); z.id = 'zoom'; document.body.appendChild(z);
  let curId = null, anchor = null, last = null, press = null, suppressTap = false;
  function show(el) {
    const id = el.getAttribute('data-cid'), c = CARDS.get(id); if (!c) return hide();
    if (id !== curId) { z.innerHTML = cardHTML({ ...c, artId: c.id, id: undefined }); curId = id; }
    anchor = el; if (!press?.hand) place(); z.classList.add('on');
  }
  function place() {
    if (!anchor || !anchor.isConnected) return;
    const r = anchor.getBoundingClientRect(), w = z.offsetWidth, h = z.offsetHeight, pad = 10;
    let x = r.right + 14; if (x + w > innerWidth - pad) x = r.left - w - 14;
    if (x < pad) x = Math.min(innerWidth - w - pad, Math.max(pad, r.left + r.width / 2 - w / 2));
    let y = r.top + r.height / 2 - h / 2;
    if (x < r.right && x + w > r.left) y = r.top - h - 12 > pad ? r.top - h - 12 : r.bottom + 12;
    y = Math.min(innerHeight - h - pad, Math.max(pad, y));
    z.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
  function hide() { if (!curId) return; z.classList.remove('on'); curId = null; anchor = null; }
  const target = e => e.target.closest && e.target.closest('[data-cid]');
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const t = target(e); if (t !== anchor) t ? show(t) : hide(); });
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') last = [e.clientX, e.clientY]; }, { passive: true });
  document.addEventListener('pointerleave', hide);
  // after a redraw: a held card that was replaced lets go, and the preview follows the card now under the mouse
  zoomSync = () => {
    if (press && !press.card.isConnected) return finish(true);
    if (!curId || !last || press) return;
    const el = document.elementFromPoint(last[0], last[1]), t = el && el.closest('[data-cid]');
    t ? show(t) : hide();
  };
  function finish(cancelled = false) {
    if (press) {
      clearTimeout(press.timer);
      suppressTap = cancelled || press.preview || press.drag;
      press.card.classList.remove('inspecting', 'drag', 'far');
      if (press.drag) { const from = press.card.style.transform; press.card.style.transform = ''; if (press.card.isConnected && !CALM) press.card.animate([{ transform: from, zIndex: 9 }, { transform: 'none', zIndex: 9 }], { duration: 180, easing: 'ease-out' }); }
      press = null;
    }
    hide();
  }
  function inspect(card, e) {
    if (!card.isConnected) return finish(true);
    clearTimeout(press.timer);
    press.card.classList.remove('inspecting');
    press.card = card; press.preview = true;
    if (e) { press.x = e.clientX; press.y = e.clientY; }
    card.classList.add('inspecting');
    show(card);
    if (press.hand) { // keep the preview still above the hand while the finger slides along it
      const top = press.hand.getBoundingClientRect().top;
      z.style.transform = `translate(${Math.round((innerWidth - z.offsetWidth) / 2)}px,${Math.max(6, Math.round(top - z.offsetHeight - 6))}px)`;
    }
  }
  // which way this card can be thrown: up from the hand, down from the stage
  const way = () => press.raised ? 1 : press.hand && V && !V.winner && !lobby.paused ? -1 : 0;
  function pull(e) {
    const dx = e.clientX - press.x, dy = e.clientY - press.y, d = way(), go = dy * d;
    press.track.push([e.timeStamp, e.clientY]); while (press.track.length > 2 && e.timeStamp - press.track[0][0] > 90) press.track.shift();
    press.go = go; press.card.style.transform = `translate(${dx}px,${go > 0 ? dy : dy * .3}px)`;
    press.card.classList.toggle('far', go > 70);
  }
  document.addEventListener('pointerdown', e => {
    if (press) { finish(true); return; }
    suppressTap = false;
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    last = null;
    const raised = e.target.closest('.pd-card'), card = raised || target(e);
    if (!card) return;
    press = { id: e.pointerId, card, raised: !!raised, hand: card.closest('.t-held'), x: e.clientX, y: e.clientY, track: [[e.timeStamp, e.clientY]],
      timer: raised ? 0 : setTimeout(() => inspect(card), 280), preview: false, drag: false };
  }, true);
  document.addEventListener('pointermove', e => {
    if (!press || press.id !== e.pointerId) return;
    if (press.drag) return pull(e);
    const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y), dir = way();
    if (!press.preview && Math.max(dx, dy) < 10) return;
    if (dir && dy > dx && dy >= (press.preview ? 24 : 10) && Math.sign(e.clientY - press.y) === dir) {
      clearTimeout(press.timer); hide(); press.drag = true;
      press.card.classList.remove('inspecting'); press.card.classList.add('drag'); return pull(e);
    }
    if (!press.hand || (!press.preview && dy > dx)) return finish(true);
    const card = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cid]');
    if (card && press.hand.contains(card)) { if (!press.preview || card !== press.card) inspect(card, e); }
    else if (dy > 40) finish(true);
  }, true);
  document.addEventListener('pointerup', e => {
    if (!press || press.id !== e.pointerId) return;
    if (!press.drag) return finish();
    const [t0, y0] = press.track[0], speed = (e.clientY - y0) * way() / Math.max(1, e.timeStamp - t0), thrown = press.go > 70 || (speed > .5 && press.go > 16);
    const { card, raised } = press, c = !raised && V && V.hand.find(x => x.id === card.dataset.cid), discard = picking() > 0;
    if (!thrown || (!raised && (!c || discard))) { finish(true); if (thrown && c) { SFX.play('flip'); tapHand(c); } return; }
    const box = card.getBoundingClientRect(); // carry on from where the finger let go
    if (raised) { press = null; suppressTap = true; return lower(); }
    card.style.transform = ''; card.classList.remove('drag', 'far'); press = null; suppressTap = true;
    SFX.play('flip'); raise(c, null, box);
  }, true);
  for (const type of ['pointercancel', 'lostpointercapture']) document.addEventListener(type, e => { if (press && press.id === e.pointerId) finish(true); }, true);
  for (const type of ['blur', 'pagehide', 'resize']) window.addEventListener(type, () => finish(true));
  document.addEventListener('visibilitychange', () => finish(true));
  document.addEventListener('click', e => {
    if (!suppressTap || !e.detail) return;
    suppressTap = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  document.addEventListener('contextmenu', e => { if (target(e) || e.target.closest('.pd-card')) e.preventDefault(); });
  addEventListener('scroll', () => anchor && place(), true);
})();

// Invite handoff. Keep a paused bot room separate from the active room, including
// its sealed recovery snapshot so that restarting the game server is harmless.
function resumeParked(parked) {
  const current=S.get('dr_session');
  if(current && savedLive && current.code!==parked.session.code){
    if(!confirm(S.get('dr_competitive')?'Forfeit your current live game to resume the bot game?':'Leave your current table to resume the bot game?'))return;
    dropSaved();
  }
  S.set('dr_session',parked.session);S.set('dr_snap',parked.snapshot);
  resumeSaved();
}
function roomAck(test,message){
  return new Promise((resolve,reject)=>{
    const socket=ws;
    if(!socket||socket.readyState!==1)return reject(Error('Reconnecting. Please try again.'));
    const timer=setTimeout(()=>done(Error('Could not confirm the switch. Please retry.')),5000);
    function done(error){clearTimeout(timer);socket.removeEventListener('message',receive);if(error)reject(error);else resolve()}
    function receive(e){const m=JSON.parse(e.data);if(test(m))done();else if(m.t==='error')done(Error(m.msg))}
    socket.addEventListener('message',receive);send(message);
  });
}
window.NexusPals?.configure({
  game:'deal-rush',room:()=>lobby&&!V?lobby.code:null,
  async beforeJoin(invite){
    if(LEARN||!lobby)return true;
    if(invite.game==='deal-rush'&&invite.code===lobby.code)return false;
    const session=S.get('dr_session');
    if(!session||session.code!==lobby.code)throw Error('Your active table changed. Reopen it to switch.');
    if(V&&!V.winner&&soloWithBots()){
      if(!confirm('Pause this bot game and join your friend? Resume it from Deal Rush. No loss or XP change.'))return false;
      if(!lobby.paused)await roomAck(m=>m.t==='state'&&m.room.paused,{t:'pause'});
      const snapshot=S.get('dr_snap');
      if(!snapshot||snapshot.code!==session.code)throw Error('Unable to save the paused game.');
      S.set('dr_parked',{session,snapshot});
      if(S.get('dr_parked')?.session.token!==session.token)throw Error('Could not save. Free up storage and try again.');
    }else{
      if(V&&!V.winner&&!confirm('This is a live match. Forfeit your place and earn no XP for this game? A bot will continue for you.'))return false;
      await roomAck(m=>m.t==='left',{t:'leave',...session});
    }
    inGame=false;S.set('dr_session',null);S.set('dr_snap',null);S.set('dr_competitive',false);
    sessionStorage.removeItem('dr_live');return true;
  }
});
