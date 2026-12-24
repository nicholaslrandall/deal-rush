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
const valueGroups = (cs, card) => `<div class="denoms">${byValue(cs).map(([v, same]) => `<div class="denom"><h5>${v}M${same.length > 1 ? ` <span>× ${same.length}</span>` : ''}</h5><div class="pickgrid">${same.map(card).join('')}</div></div>`).join('')}</div>`;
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
// A saved game is never resumed on its own when the page opens: the player picks Rejoin or Start new.
// (Reconnecting after a dropped connection, while the game is on screen, still happens automatically.)
let askResume = (() => { try { const s = JSON.parse(localStorage.getItem('dr_session')); return !!(s && s.code); } catch { return false; } })(), inGame = false;
// A refresh of the tab you were playing in (same tab, same room) reconnects straight away; only old links and new tabs ask.
try { const s = JSON.parse(localStorage.getItem('dr_session')), live = sessionStorage.getItem('dr_live'); if (s && s.code && live === s.code && (!roomParam || roomParam === s.code) && !/mode=/.test(location.search)) { askResume = false; inGame = true; roomParam = ''; } } catch { }
// A shared link says where to go, so it never asks: your own table opens straight away, any other table shows its Join screen.
let linkFrom = null; // the saved game you still have while joining another table from a link
if (askResume && roomParam) {
  const s = JSON.parse(localStorage.getItem('dr_session')); askResume = false;
  if (s.code === roomParam) { inGame = true; roomParam = ''; } else linkFrom = s;
}

// ---------- Nick's Nexus link: ?nx=<token>&nxname=<name>&nxhub=<url>&mode=bots|create ----------
const NXQ = window.NexusParams || new URLSearchParams(location.search), NEXUS_HUB = 'https://nicks-nexus.com';
let startMode = NXQ.get('mode') === 'create' ? NXQ.get('mode') : null, nxCard = S.get('dr_card');
const LEARN = NXQ.get('mode') === 'learn' && !roomParam; // offline "Learn to play" tutorial
const LEVELS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], levelName = d => (LEVELS.find(x => x[0] === d) || [, 'Normal'])[1];
let botDiff = LEVELS.some(x => x[0] === S.get('dr_diff')) ? S.get('dr_diff') : 'normal';
(() => {
  const t = NXQ.get('nx'), hub = NXQ.get('nxhub'), nm = NXQ.get('nxname'), d = NXQ.get('diff');
  if (hub && /^https?:\/\/[^/]+$/.test(hub)) S.set('dr_hub', hub);
  if (d && LEVELS.some(x => x[0] === d)) { botDiff = d; S.set('dr_diff', d); }
  if (t && hub && /^https?:\/\/[^/]+$/.test(hub)) { S.set('dr_nx', { t, hub }); if (nm) S.set('dr_name', nm.slice(0, 16)); }
  if (t || startMode || ['bots','menu'].includes(NXQ.get('mode'))) history.replaceState(null, '', location.pathname + (roomParam ? '?room=' + roomParam : ''));
})();
// back to the hub: the nxhub we were sent from, else the public hub
const hubUrl = () => ((S.get('dr_nx') || {}).hub || S.get('dr_hub') || NEXUS_HUB) + '/';
const hubBtn = () => `<a class="nx-home" href="${esc(hubUrl())}">🏠 Nexus</a>`;
const diffTag = id => { const m = lobby && lobby.members.find(x => x.id === id); return m && m.bot && m.diff ? `<span class="dtag ${m.diff}">${levelName(m.diff)}</span>` : ''; };
async function loadCard() {
  const nx = S.get('dr_nx'); if (!nx) return;
  try {
    const r = await fetch(nx.hub + '/api/card?t=' + encodeURIComponent(nx.t), { signal: AbortSignal.timeout(3000) });
    if (r.ok) { nxCard = await r.json(); S.set('dr_card', nxCard); S.set('dr_name', nxCard.name.slice(0, 16)); if (!lobby) render(); }
    else if (r.status === 404) { S.set('dr_nx', null); S.set('dr_card', null); nxCard = null; }
  } catch { }
}
// a member's hero picture + level badge (or the old letter/robot bubble)
function face(id, fallback) {
  const m = lobby && lobby.members.find(x => x.id === id), c = m && m.card;
  if (!c) return fallback;
  return `<img class="nx-av" src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer"><span class="nx-lv" title="Level ${c.level}">${c.level}</span>`;
}
const lvTag = id => { const m = lobby && lobby.members.find(x => x.id === id); return m && m.card ? `<span class="nx-lvl" title="Nexus level">LV${m.card.level}</span>` : ''; };

let clockOff = 0, sortHand = S.get('dr_sort') !== false, fanDealt = false;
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
  // Served through nicks-nexus.com/deal-rush (a proxy that can't carry sockets): talk to the game server directly
  const wsHost = location.pathname.startsWith('/deal-rush') ? 'deal-rush.onrender.com' : location.host;
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + wsHost + '/ws');
  ws.onopen = () => {
    const s = S.get('dr_session');
    if (inGame && s) return send({ t: 'join', code: s.code, token: s.token, name: S.get('dr_name') || 'Player' }); // connection dropped mid-game
    if (askResume && !LEARN) return render(); // a game is saved: ask before doing anything
    if (startMode && !S.get('dr_parked')) return startFromHub();
    if (S.get('dr_parked')) render();
  };
  ws.onmessage = e => handle(JSON.parse(e.data));
  ws.onclose = () => setTimeout(connect, 1200);
}
function send(m) {
  if (LEARN) return tutSend(m);
  if(['create','join','restore','leave'].includes(m.t))m.access=window.NexusAccess;
  if ((m.t === 'create' || m.t === 'join') && S.get('dr_nx')) { m.nx = S.get('dr_nx').t; if (nxCard) m.card = { name: nxCard.name, level: nxCard.level, avatar: nxCard.avatar }; }
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); else toast('Reconnecting…');
}
const move = m => send({ t: 'act', move: m });
let lastSig = '', restoring = false;
function handle(m) {
  if (m.t === 'joined') { if (linkFrom) leaveOldTable(m.code); if(S.get('dr_parked')?.session?.code===m.code)S.set('dr_parked',null); restoring = false; askResume = false; inGame = true; myId = m.id; S.set('dr_session', { code: m.code, token: m.token }); try { sessionStorage.setItem('dr_live', m.code); } catch { } history.replaceState(null, '', '?room=' + m.code); }
  else if (m.t === 'state') {
    if (m.snap && lobby !== undefined) { try { localStorage.setItem('dr_snap', JSON.stringify({ code: m.room.code, snap: m.snap })); } catch {} }
    const wasTurn = V && V.needs === myId;
    const sig = JSON.stringify(m.game) + JSON.stringify({ ...m.room, chat: 0 }), chatOnly = V && m.game && sig === lastSig; lastSig = sig;
    lobby = m.room; V = m.game;
    if(!LEARN) S.set('dr_competitive',!!(V && !V.winner && !soloWithBots())); clockOff = (m.now || Date.now()) - Date.now();
    if (chatOnly) { chatUpdate(); return; }
    if (V && V.needs === myId && !wasTurn && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(30);
    render();
  }
  else if (m.t === 'error' && linkFrom) toast(m.msg); // that link didn't work: the saved game is untouched, and Back returns to it
  else if (m.t === 'error') {
    // server restarted (e.g. an update): bring our game back from the sealed snapshot
    const s = S.get('dr_session'), snap = (() => { try { return JSON.parse(localStorage.getItem('dr_snap')); } catch { return null; } })();
    if (m.msg === 'Room not found' && s && snap && snap.code === s.code && !restoring) { restoring = true; toast('Restoring your game…'); return send({ t: 'restore', snap: snap.snap, token: s.token }); }
    restoring = false;
    toast(m.msg);
    if (m.fatal) { S.set('dr_session', null); lobby = null; V = null; history.replaceState(null, '', location.pathname); render(); }
  }
}
let toastT; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }

// ---------- card rendering ----------
function rentTable(color, compact) {
  const k = COLORS[color];
  return `<div class="rents" role="group" aria-label="${esc(k.label)} rent" style="--b:${k.hex}">${k.rent.map((r, i) => `<div class="rr ${i === k.rent.length - 1 ? 'full' : ''}"><span class="n">${compact ? `<i></i>×${i + 1}` : '<i></i>'.repeat(i + 1)}</span><span class="dl"></span><b class="${k.dark ? 'dark' : ''}">${r}M</b></div>`).join('')}</div>`;
}
function cardTitle(c) {
  const theme = document.documentElement.dataset.theme;
  if (c.type === 'money') return currencies[theme] || c.name;
  return deckTitles[theme]?.[cardSlot(c)] || c.name;
}
// One illustration per kind of card (see ART_CHOICE in decks.js).
const cardSlot = c => pickedSlot(c, ART_CHOICE[document.documentElement.dataset.theme]);
function deckArt(c) {
  const theme = document.documentElement.dataset.theme;
  if (!deckTitles[theme]) return '';
  const slot = cardSlot(c);
  const caption = c.type === 'prop' ? (LEARN ? c.name : '') : cardTitle(c);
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
function oppSet(o, color) {
  const g = o.sets[color], k = COLORS[color], full = o.complete.includes(color);
  const card = c => {
    const fresh = seen.has(c.id) || firstPaint ? '' : 'fresh'; seenNext.add(c.id);
    const bg = c.type === 'wild' && c.any ? 'conic-gradient(from 90deg,#e03131,#f5cf1b,#21a35a,#1d4ea8,#d6409a,#e03131)' : c.type === 'wild' ? `linear-gradient(100deg,${COLORS[c.colors[0]].hex} 50%,${COLORS[c.colors[1]].hex} 50%)` : k.hex;
    const name = c.type === 'wild' ? (c.any ? 'Wild · any' : 'Wild') : cardTitle(c);
    CARDS.set(c.id, c);
    return `<div data-cid="${esc(c.id)}" class="ocard ${fresh} ${k.dark && c.type !== 'wild' ? 'dark' : ''}" style="--bg:${bg}">${c.value ? `<b>${c.value}</b>` : ''}<span>${esc(name)}</span></div>`;
  };
  const bld = (g.house ? `<div class="ocard bld">🏠 ${esc(cardTitle(g.house))} <b>${g.house.value}</b></div>` : '') + (g.hotel ? `<div class="ocard bld">🏨 ${esc(cardTitle(g.hotel))} <b>${g.hotel.value}</b></div>` : '');
  return `<div class="oset ${full ? 'full' : ''}" style="--c:${k.hex}">${g.cards.map(card).join('')}${bld}<div class="ofoot">${full ? '★ ' : ''}${k.label} ${Math.min(g.cards.length, k.size)}/${k.size} · ${rentOf(o, color)}M</div></div>`;
}
function bump(o) { const v = sum(o.bank), was = prevBank[o.id]; prevBank[o.id] = v; return was !== undefined && was !== v ? (v > was ? 'up' : 'down') : ''; }
const stackStep = .33;
function stackHTML(p, color, clickable, opp) {
  const g = p.sets[color], k = COLORS[color], full = p.complete.includes(color);
  const items = [...g.cards, g.house, g.hotel].filter(Boolean);
  const step = opp ? `var(--step, calc(var(--mw) * ${stackStep}))` : 'var(--mw)*0.46', h = `calc(var(--mw)*1.45 + ${step}*${items.length - 1})`;
  return `<div class="stack ${full ? 'full' : ''} ${opp ? 'o' : ''}" style="height:${h};--k1:${Math.max(1, items.length - 1)};--sc:${k.hex}">${items.map((c, i) => {
    const cl = clickable && c.type === 'wild' ? on(() => moveWild(c, color)) : '';
    return cardHTML(c, '', `style="top:calc(${step}*${i});z-index:${i}" ${cl}`);
  }).join('')}<span class="badge ${full ? 'full' : ''}"><u class="bcol">${esc(SHORT_COLOR[color])}</u>${full ? '★ ' : ''}${Math.min(g.cards.length, k.size)}/${k.size}<em>${rentOf(p, color)}M</em></span></div>`;
}
// mid-pressure ledger column: full card names, wilds, buildings and rent without shrinking into illegible miniature cards
function colSet(p, color, clickable) {
  const g = p.sets[color], k = COLORS[color], full = p.complete.includes(color);
  const rows = g.cards.map(c => {
    const fresh = seen.has(c.id) || firstPaint ? '' : 'fresh'; seenNext.add(c.id); CARDS.set(c.id, c);
    const wild = c.type === 'wild';
    const wbg = wild ? (c.any ? 'conic-gradient(from 90deg,#e03131,#f5cf1b,#21a35a,#1d4ea8,#d6409a,#e03131)' : `linear-gradient(135deg,${COLORS[c.colors[0]].hex} 50%,${COLORS[c.colors[1]].hex} 50%)`) : '';
    const act = clickable && wild ? `${on(e => { e.stopPropagation(); moveWild(c, color); })} role="button" tabindex="0"` : '';
    const nm = wild ? (c.any ? 'Wild · any' : `Wild (${c.colors.map(x => SHORT_COLOR[x]).join('/')})`) : cardTitle(c);
    return `<div data-cid="${esc(c.id)}" class="cset-r ${fresh} ${wild ? 'wild' : ''} ${clickable && wild ? 'canmove' : ''}" ${act}>${wild ? `<i class="wsw" style="background:${wbg}"></i>` : ''}${c.value ? `<b>${c.value}</b>` : ''}<span>${esc(nm)}</span>${clickable && wild ? '<small>⇄</small>' : ''}</div>`;
  }).join('');
  const bld = [g.house && ['🏠', g.house, '+3M'], g.hotel && ['🏨', g.hotel, '+4M']].filter(Boolean).map(([ic, c, bonus]) => {
    seenNext.add(c.id); CARDS.set(c.id, c);
    return `<div data-cid="${esc(c.id)}" class="cset-r bld"><i>${ic}</i><span>${esc(cardTitle(c))}</span><small>${bonus}</small></div>`;
  }).join('');
  return `<div class="cset ${full ? 'full' : ''}" style="--c:${k.hex}"><div class="cset-h ${k.dark ? 'dark' : ''}"><span>${full ? '★ ' : ''}${esc(SHORT_COLOR[color])} <i>${Math.min(g.cards.length, k.size)}/${k.size}</i></span><em>${rentOf(p, color)}M</em></div><div class="cset-b">${rows}${bld}</div></div>`;
}
// Property board: every player gets the same fixed grid of all ten color groups,
// one slot per card a set needs, so you can compare what everyone holds at a glance.
const WILD_ANY = 'conic-gradient(from 90deg,#e03131,#f5cf1b,#21a35a,#1d4ea8,#d6409a,#e03131)';
function boardHTML(p, clickable) {
  const tiles = ORDER.filter(color => p.sets[color] && (p.sets[color].cards.length || p.sets[color].house || p.sets[color].hotel)).map(color => {
    const k = COLORS[color], g = p.sets[color], cards = g ? g.cards : [], full = p.complete.includes(color);
    const n = Math.min(cards.length, k.size), extra = cards.length - n;
    let fresh = '';
    [...cards, g && g.house, g && g.hotel].filter(Boolean).forEach(c => { if (!firstPaint && !seen.has(c.id)) fresh = 'fresh'; seenNext.add(c.id); CARDS.set(c.id, c); });
    const slots = Array.from({ length: k.size }, (_, i) => {
      const c = cards[i]; if (!c) return '<i class="pb-e"></i>';
      const wild = c.type === 'wild', bg = wild ? (c.any ? WILD_ANY : `linear-gradient(100deg,${COLORS[c.colors[0]].hex} 50%,${COLORS[c.colors[1]].hex} 50%)`) : '';
      return `<i class="pb-c ${wild ? 'w' : ''}" data-cid="${esc(c.id)}" ${bg ? `style="--w:${bg}"` : ''}><span>${esc(wild ? 'Wild' : cardTitle(c))}</span></i>`;
    }).join('');
    const wild = cards.find(c => c.type === 'wild');
    const act = clickable && wild ? `${on(e => { e.stopPropagation(); moveWild(wild, color); })} role="button" tabindex="0" title="Move your Wild"` : '';
    const names = cards.map(c => c.type === 'wild' ? 'Wild' : cardTitle(c)).concat(g && g.house ? ['House'] : [], g && g.hotel ? ['Hotel'] : []).join(', ');
    return `<div class="pb-t ${n ? 'own' : ''} ${full ? 'full' : ''} ${k.dark ? 'dark' : ''} ${clickable && wild ? 'canmove' : ''} ${fresh}" style="--c:${k.hex}" ${act} aria-label="${esc(k.label)}: ${n}/${k.size}${names ? ' (' + esc(names) + ')' : ''}" ${names ? `title="${esc(k.label)}: ${esc(names)}"` : ''}>
      <div class="pb-h"><span class="pb-n">${esc(SHORT_COLOR[color])}</span><b>${full ? '★' : ''}${n}/${k.size}${extra > 0 ? `<sup>+${extra}</sup>` : ''}</b></div>
      <div class="pb-s">${slots}</div>
      ${n ? `<div class="pb-f">${g.house ? '<u>🏠</u>' : ''}${g.hotel ? '<u>🏨</u>' : ''}${wild ? `<u class="pb-w">W${clickable ? '⇄' : ''}</u>` : ''}<em>${rentOf(p, color)}M</em></div>` : ''}
    </div>`;
  }).join('');
  return tiles ? `<div class="pb-g">${tiles}</div>` : '<div class="pb-none">No properties yet</div>';
}
// Pick 5 or 10 columns, then the richest detail level that fits the space.
function fitBoards() {
  // Owned sets only, as small tiles that wrap. Add detail while it still fits,
  // and give every opponent the same level so the seats read alike.
  const MODES = ['rich', 'mid', '', 'strip'];
  const set = (b, m) => { b.classList.remove('rich', 'mid', 'strip'); if (m) b.classList.add(m); };
  const fits = b => b.scrollHeight <= b.clientHeight + 1;
  const level = b => { for (let i = 0; i < 3; i++) { set(b, MODES[i]); if (fits(b)) return i; } return 3; };
  const boards = [...document.querySelectorAll('.t-board')];
  boards.filter(b => b.classList.contains('modal')).forEach(b => set(b, 'rich'));
  const seats = boards.filter(b => !b.classList.contains('modal') && !b.classList.contains('mine'));
  boards.filter(b => b.classList.contains('mine')).forEach(b => set(b, ''));
  if (innerWidth < 860) { seats.forEach(b => set(b, '')); return; } // phones: compact tiles, the seat grows to fit them
  const worst = Math.max(0, ...seats.map(level));
  seats.forEach(b => set(b, MODES[worst]));
}

// ---------- screens ----------
function render() {
  cur = 'm'; REG.m = [];
  const app = $('#app');
  seenNext = new Set(seen);
  const ae = document.activeElement, keep = ae && ae.id === 'chatin' ? ae.selectionStart : null;
  const pk = V && V.pending ? V.pending.uid + '-' + V.pending.idx + '-' + V.pending.stage : '', saved = saveScroll();
  if (pk !== lastPk || V?.pending?.responder !== myId) responseView = 0;
  app.innerHTML = !lobby ? (LEARN ? '<div class="home"><div class="logo">DEAL<span>RUSH</span></div><div class="tag">Setting up the table…</div></div>' : homeHTML()) : !V ? lobbyHTML() : gameHTML();
  seen = seenNext; firstPaint = !V;
  cur = 'd';
  if (V) effects();
  const ci = document.getElementById('chatin'); if (ci && keep !== null) { ci.focus(); try { ci.setSelectionRange(keep, keep); } catch { } }
  restoreScroll(saved, pk);
  fitAll();
  if (LEARN) tutPaint();
}
// pick the biggest card size that fits each player's area with no scrolling (tries 1–3 rows of sets)
function fitBox(box, H, step, max, min) {
  const stacks = [...box.children].filter(e => e.classList.contains('stack')); if (!stacks.length) return;
  const ks = stacks.map(e => e.querySelectorAll('.card').length), W = box.clientWidth, gap = 10, n = ks.length;
  let best = { mw: 0, r: 1 };
  for (let r = 1; r <= 3; r++) {
    const cols = Math.ceil(n / r); if (r > 1 && cols === Math.ceil(n / (r - 1))) continue;
    let units = 0; for (let i = 0; i < n; i += cols) units += 1.45 + step * (Math.max(...ks.slice(i, i + cols)) - 1) + .14;
    const mw = Math.min((W - gap * (cols - 1)) / cols, (H - 14 * (r - 1)) / units, max);
    if (mw > best.mw + 2) best = { mw, r };
  }
  const mw = Math.max(min, Math.floor(best.mw));
  box.style.setProperty('--mw', mw + 'px'); box.classList.toggle('tiny', mw < 92);
  box.style.flexWrap = best.r > 1 ? 'wrap' : 'nowrap';
  return best.mw;
}
function fitAll() {
  if (!V) return;
  const small = innerWidth < 860;
  document.querySelectorAll('.t-sets.fit.mine').forEach(b => {
    const mine = true;
    if (small && !mine) { // phones show named set chips for opponents: tighten them if a crowded seat would spill over
      const seat = b.closest('.t-seat'), ch = seat && seat.querySelector('.t-chips'); if (!ch) return;
      seat.classList.remove('cols', 'chips', 'dense', 'dense2');
      const over = () => ch.getBoundingClientRect().bottom > seat.getBoundingClientRect().bottom + 1;
      if (over()) { seat.classList.add('dense'); if (over()) seat.classList.add('dense2'); }
      return;
    }
    const seat = !mine && b.closest('.t-seat');
    if (seat) { // roomy -> illustrated card stacks; space pressure -> readable ledger columns; extreme pressure -> named chips
      seat.classList.remove('cols', 'chips', 'dense', 'dense2');
      if ((fitBox(b, b.clientHeight - 4, stackStep, 114, 40) || 99) < 55) {
        seat.classList.add('cols');
        const cols = seat.querySelector('.t-cols'), overCols = () => cols && cols.getBoundingClientRect().bottom > seat.getBoundingClientRect().bottom - 2;
        if (overCols()) {
          seat.classList.add('dense');
          if (overCols()) {
            seat.classList.remove('cols', 'dense');
            seat.classList.add('chips');
            const ch = seat.querySelector('.t-chips'), overChips = () => ch && ch.getBoundingClientRect().bottom > seat.getBoundingClientRect().bottom - 3;
            if (overChips()) { seat.classList.add('dense'); if (overChips()) seat.classList.add('dense2'); }
          }
        }
      }
      return;
    }
    const myWrap = b.closest('.t-mysets');
    if (myWrap) myWrap.classList.remove('cols', 'chips', 'dense');
    const availH = b.clientHeight - 4;
    const mw = fitBox(b, availH, stackStep, small ? 96 : 122, 36) || 99;
    if (myWrap && mw < (small ? 48 : 52)) {
      if (small && availH < 82) myWrap.classList.add('chips');
      else {
        myWrap.classList.add('cols');
        const cols = myWrap.querySelector('.t-cols');
        if (cols && (small || cols.scrollHeight > cols.clientHeight + 4)) myWrap.classList.add('dense');
      }
    }
  });
  fitBands();
  fitBoards();
}
function fitBands() {
  // Group measurements before writes so equally crowded cards share each layout.
  let bands = [...document.querySelectorAll('.tiny .card .band')];
  for (const b of bands) b.style.removeProperty('font-size');
  for (let pass = 0; pass < 12 && bands.length; pass++) {
    bands = bands.filter(b => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1);
    const sizes = bands.map(b => parseFloat(getComputedStyle(b).fontSize));
    bands = bands.filter((b,i) => {
      if (sizes[i] <= 6.5) return false;
      b.style.setProperty('font-size', sizes[i] - .5 + 'px', 'important');
      return true;
    });
  }
}
let fitFrame;
addEventListener('resize', () => { cancelAnimationFrame(fitFrame); fitFrame = requestAnimationFrame(fitAll); });
const SCROLLERS = ['.t-held', '.t-seats', '.t-sets', '.sheet', '.payment-list', '.tlog', '.msgs', '.pickgrid', '.dpanel'];
function saveScroll() {
  const out = {};
  for (const sel of SCROLLERS) out[sel] = [...document.querySelectorAll(sel)].map(e => [e.scrollTop, e.scrollLeft, e.scrollHeight - e.scrollTop - e.clientHeight < 40]);
  out.pk = lastPk; return out;
}
let lastPk = '', responseView = 0;
function restoreScroll(saved, pk) {
  const samePrompt = saved.pk === pk; lastPk = pk;
  if (samePrompt) $('.prompt')?.classList.add('same'); // someone else paid: don't slide your sheet in again
  for (const sel of SCROLLERS) document.querySelectorAll(sel).forEach((e, i) => {
    const o = saved[sel] && saved[sel][i];
    if (e.hasAttribute('data-autoscroll')) { if (!o || o[2]) e.scrollTop = e.scrollHeight; else e.scrollTop = o[0]; return; }
    if (!o || ((sel === '.sheet' || sel === '.payment-list') && !samePrompt)) return;
    e.scrollTop = o[0]; e.scrollLeft = o[1];
  });
}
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
  if (askResume && S.get('dr_session')) return `<div class="home">${hubBtn()}<div class="logo">DEAL<span>RUSH</span></div>
    ${parkedButton}<div class="panel resume ask"><h3>You left a game in progress</h3><div class="sub">Room ${esc(S.get('dr_session').code)}. Jump back in, or leave it and start fresh?</div>
      <button class="btn primary big" ${on(resumeSaved)}>↩ Rejoin that game</button>
      <button class="btn" ${on(startNew)}>${startMode === 'create' ? '＋ Start a new room' : '✦ Start a new game'}</button></div></div>`;
  if (roomParam) return `<div class="home">${hubBtn()}<div class="logo">DEAL<span>RUSH</span></div>
    <div class="panel"><h3>Join room ${esc(roomParam)}</h3>${nameInput}
    <button class="btn primary" ${on(joinFromLink)}>Join game</button>
    <button class="btn" ${on(() => { history.replaceState(null, '', location.pathname); location.reload(); })}>Back</button></div></div>`;
  return `<div class="home">${hubBtn()}
    <button class="btn small dr-social" data-pals>Friends & invites</button>
    <div class="logo">DEAL<span>RUSH</span></div>
    <div class="tag">Collect three sets to win</div>${parkedButton}
    ${stylePicker()}
    <button class="btn learn" ${on(() => { location.href = location.pathname + '?mode=learn'; })}>🎓 Learn to play <small>2-minute guided game</small></button>
    ${S.get('dr_session') ? `<div class="panel resume"><h3>You have a game in progress</h3><div class="sub">Room ${esc(S.get('dr_session').code)}</div>
      <div class="row2"><button class="btn primary" ${on(resumeSaved)}>Rejoin</button>
      <button class="btn" ${on(() => { dropSaved(); render(); toast('Left that game'); })}>Leave that game</button></div></div>` : ''}
    <div class="fan ${fanDealt ? 'instant' : ''}">${(fanDealt = true, fan.map((c, i) => cardHTML(c, '', `style="transform:rotate(${(i - 2) * 9}deg) translateY(${Math.abs(i - 2) * 8}px)"`)).join(''))}</div>
    <div class="panel"><h3>${nxCard ? "You" : "Your name"}</h3>${nameInput}</div>
    <div class="panel"><h3>Play vs bots</h3>
      <div class="sublbl">How many bots</div>
      <div class="chips">${[1, 2, 3, 4].map(n => `<button class="chipbtn ${n === botCount ? 'on' : ''}" ${on(() => { botCount = n; S.set('dr_bots', n); keepName(render); })}>${n}</button>`).join('')}</div>
      <div class="sublbl">Bot level</div>
      <div class="chips">${LEVELS.map(([d, t]) => `<button class="chipbtn lvl ${d === botDiff ? 'on' : ''}" ${on(() => { botDiff = d; S.set('dr_diff', d); keepName(render); })}>${t}</button>`).join('')}</div>
      <div class="hint">${{ easy: 'Easy bots play loose and never say Nope!', normal: 'Normal bots play a solid game.', hard: 'Hard bots watch your sets, save Nope! for big moments and go after the leader.' }[botDiff]}</div>
      <button class="btn primary" ${on(() => { const n = getName(); dropSaved(); send({ t: 'create', name: n, bots: botCount, diff: botDiff, start: true }); })}>Play now</button></div>
    <div class="panel"><h3>Play with friends</h3>
      <button class="btn red" ${on(() => { const n = getName(); dropSaved(); send({ t: 'create', name: n, bots: 0 }); })}>Create a room</button>
      <div class="row"><input id="code" class="txt" maxlength="4" aria-label="Room code" placeholder="CODE" style="text-transform:uppercase;text-align:center;letter-spacing:.2em">
      <button class="btn" ${on(() => { const c = $('#code').value.trim().toUpperCase(); if (c.length === 4) send({ t: 'join', code: c, name: getName() }); else toast('Enter the 4-letter code'); })}>Join</button></div>
      <div class="hint">Create a room, send the link, and add bots to fill empty seats.</div></div>
    <button class="btn" style="background:none;color:var(--muted)" ${on(showRules)}>How to play</button>
  </div>`;
}
function keepName(fn) { const el = $('#name'), nm = el && el.value; fn(); const el2 = $('#name'); if (el2 && nm != null) el2.value = nm; }
function lobbyHTML() {
  const host = isHost(), url = location.origin + location.pathname + '?room=' + lobby.code;
  const nb = lobby.members.filter(m => m.bot).length;
  return `<div class="home">${hubBtn()}<div class="logo" style="font-size:34px">DEAL<span style="font-size:40px">RUSH</span></div>
    ${stylePicker()}
    <div class="panel"><h3>Room code</h3><div class="code">${lobby.code}</div>
      <button class="btn primary" ${on(() => inviteNearby(url))}>📱 Invite someone nearby</button>
      <button class="btn" data-pals>Invite friends</button><button class="btn" ${on(() => shareLink(url))}>Share invite link</button>
      <div class="hint">${esc(url)}</div></div>
    ${settingsHTML(host)}
    <div class="panel"><h3>Players (${lobby.members.length}/5)</h3>
      ${lobby.members.map(m => `<div class="member"><span class="dot ${m.online ? '' : 'off'}"></span>${m.card ? `<span class="nx-mini">${face(m.id, '')}</span>` : ''}${m.bot ? '🤖 ' : ''}${esc(m.name)} ${lvTag(m.id)}${m.bot && m.diff ? (host ? `<button class="dtag ${m.diff}" title="Tap to change level" ${on(() => send({ t: 'botDiff', id: m.id, diff: LEVELS[(LEVELS.findIndex(x => x[0] === m.diff) + 1) % 3][0] }))}>${levelName(m.diff)} ▾</button>` : diffTag(m.id)) : ''}${m.id === lobby.host ? ' 👑' : ''}<span class="you">${m.id === myId ? 'you' : host && !m.bot ? `<button class="btn small" ${on(() => send({ t: 'kick', id: m.id }))}>Remove</button>` : ''}</span></div>`).join('')}
      ${host ? `<div class="row"><button class="btn small" ${lobby.members.length >= 5 ? 'disabled' : ''} ${on(() => send({ t: 'addBot' }))}>+ Add bot</button><button class="btn small" ${nb ? '' : 'disabled'} ${on(() => send({ t: 'removeBot' }))}>− Remove bot</button></div>
      <button class="btn primary" ${lobby.members.length < 2 ? 'disabled' : ''} ${on(() => send({ t: 'start' }))}>Start game</button>` : `<div class="hint">Waiting for the host to start…</div>`}
    </div>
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
function startNew() { if(S.get('dr_competitive') && !confirm('Leave your live game? This forfeits your place and earns no XP.')) return; askResume = false; if (startMode) return startFromHub(); dropSaved(); render(); }
function joinFromLink() {
  if (linkFrom && S.get('dr_competitive') && !confirm('Leave your live game? This forfeits your place and earns no XP.')) return;
  send({ t: 'join', code: roomParam, name: getName() });
}
// You're in at the new table, so the old seat can go. A game against bots is kept for later instead.
function leaveOldTable(code) {
  const old = linkFrom, snap = S.get('dr_snap'); linkFrom = null;
  if (old.code === code) return;
  if (!S.get('dr_competitive') && snap && snap.code === old.code) S.set('dr_parked', { session: old, snapshot: snap });
  else send({ t: 'leave', code: old.code, token: old.token });
}
function dropSaved() { S.set('dr_competitive',false); try { localStorage.removeItem('dr_snap'); } catch {} const s = S.get('dr_session'); if (s) send({ t: 'leave', code: s.code, token: s.token }); S.set('dr_session', null); }
function leave() { dropSaved(); setTimeout(() => { history.replaceState(null, '', location.pathname); location.reload(); }, 300); }
function soloWithBots() { return lobby && lobby.members.every(m => m.id === myId || (m.bot && !m.auto)); }

const nameOf = id => (V.players.find(p => p.id === id) || { name: '?' }).name;
function findCard(id) { for (const p of V.players) for (const c of Object.keys(p.sets)) { const x = p.sets[c].cards.find(k => k.id === id); if (x) return x; } return null; }
const cname = c => !c ? 'a card' : c.type === 'wild' ? `Wild (${COLORS[c.color].label})` : cardTitle(c);

function gameHTML() {
  const me = V.players.find(p => p.id === myId);
  const i = V.players.indexOf(me), opps = [...V.players.slice(i + 1), ...V.players.slice(0, i)];
  const myTurn = V.turn === myId, pd = V.pending, canPlay = myTurn && V.phase === 'play' && !pd;
  const mode = SIDE(), wide = mode !== 'none';
  const pips = n => `<span class="t-pips ${n >= 2 ? 'hot' : ''}">${[0, 1, 2].map(k => `<i class="${k < n ? 'on' : ''}">★</i>`).join('')}<b>${n}/3</b></span>`;
  const plaque = (p, big) => { const v = sum(p.bank); return `<div class="t-cash ${big ? 'big' : ''} ${v ? '' : 'zero'} ${bump(p)}"><span class="lbl">${big ? 'Your bank' : 'Bank'}</span><b>${v}M</b></div>`; };
  const bills = p => p.bank.length ? `<div class="t-bills">${byValue(p.bank).map(([v, same]) => `<span class="bill m${v}">${v}${same.length > 1 ? `<small>×${same.length}</small>` : ''}</span>`).join('')}</div>` : '';
  const setsOf = (p, mine) => ORDER.filter(c => p.sets[c]).map(c => stackHTML(p, c, mine && canPlay, true)).join('');
  const colsOf = (p, mine) => ORDER.filter(c => p.sets[c]).map(c => colSet(p, c, mine && canPlay)).join('');

  // ---- top bar ----
  let h = `<div class="t-wrap ${mode}"><div class="tb">
  <header class="t-top">
    <div class="t-turn ${myTurn ? 'me' : ''}"><span class="t-tn">${myTurn ? 'Your turn' : esc(nameOf(V.turn)) + "'s turn"}</span>${V.phase === 'play' ? `<span class="t-plays">${[0, 1, 2].map(k => `<i class="${k < V.playsLeft ? 'on' : ''}"></i>`).join('')}</span>` : ''}</div>
    <div class="t-last" ${on(showLog)}>${esc(logText((V.log[V.log.length - 1] || {}).s || ''))}</div>
    <div class="t-icons">
      <button class="t-ic" aria-label="All holdings" title="All players' cards & banks (H)" ${on(showTable)}>👁</button>
      <button class="t-tog ${panelOn ? 'on' : ''}" role="switch" aria-checked="${panelOn}" aria-label="Chat and turn log" title="Chat & turn log: ${panelOn ? 'on' : 'off'} (C)" ${on(() => setPanel(!panelOn))}><span class="tl">💬</span><span class="sw"><i></i></span>${panelOn ? '' : `<em class="badge ${unread() ? '' : 'hide'}" data-unread>${unread()}</em>`}</button>
      ${V.winner || LEARN ? '' : `<button class="t-ic hide-s" aria-label="Pause" title="Pause (P)" ${on(() => send({ t: lobby.paused ? 'resume' : 'pause' }))}>${lobby.paused ? '▶' : '⏸'}</button>`}
      <button class="t-ic hide-s" aria-label="Sound" ${on(() => { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); render(); })}>${SFX.muted ? '🔇' : '🔊'}</button>
      <button class="t-ic" aria-label="Menu" ${on(showMenu)}>☰</button>
    </div>
  </header>`;

  // ---- opponents' seats ----
  h += `<section class="t-seats n${opps.length}" style="--seats:${opps.length}">${opps.map(o => `<div class="t-seat ${V.turn === o.id ? 'turn' : ''} ${V.waiting.includes(o.id) ? 'needs' : ''} ${o.complete.length >= 2 ? 'threat' : ''}" data-pid="${o.id}" ${on(() => showPlayer(o))}>
      <div class="t-head">
        <div class="t-av">${face(o.id, o.bot ? '🤖' : esc(o.name[0].toUpperCase()))}</div>
        <div class="t-who"><b><span class="t-nm">${esc(o.name)}</span> ${lvTag(o.id)} ${pips(o.complete.length)}</b><span><span class="t-backs" data-backs>${'<i></i>'.repeat(Math.min(o.handCount, 7))}</span>${o.handCount}<span class="t-ih">&nbsp;in hand</span><span class="t-ih2">&nbsp;cards</span><span class="t-pips2 ${o.complete.length ? 'on' : ''} ${o.complete.length >= 2 ? 'hot' : ''}">★${o.complete.length}/3</span></span></div>
        <div class="t-bankbox">${plaque(o)}</div>
      </div>
      <div class="t-board" data-sets>${boardHTML(o)}</div>
    </div>`).join('')}</section>`;

  // ---- middle of the table ----
  let note = '';
  if (V.phase === 'discard' && myTurn) {
    const need = V.hand.length - 7;
    note = `<div class="t-note warn"><span>Too many cards — pick <b>${need}</b> to discard (<span id="discard-count">${sel.size}</span>/${need})</span><button class="btn small" ${sel.size === need ? '' : 'disabled'} ${on(() => { move({ type: 'discard', cards: [...sel] }); sel.clear(); })}>Discard</button></div>`;
  } else if (pd && V.needs !== myId) {
    note = `<div class="t-note"><span class="spin"></span>Waiting for <b>${V.waiting.map(id => esc(nameOf(id))).join(', ')}</b> to ${V.waiting.length > 1 || pd.stage === 'pay' || pd.bills ? 'pay' : 'respond'}…</div>`;
  } else if (canPlay) {
    note = `<div class="t-note go">Play up to <b>${V.playsLeft}</b> more card${V.playsLeft === 1 ? '' : 's'}</div>`;
  }
  const lastMsg = (lobby.chat || []).slice(-1)[0];
  const ticker = !wide && lastMsg ? `<div class="ticker t-ticker" ${on(() => setPanel(true, 'chat'))}><span>💬</span><b>${esc(lastMsg.name)}</b><span class="tt">${esc(lastMsg.text)}</span><em class="badge static ${unread() ? '' : 'hide'}" data-unread>${unread()}</em></div>` : '';
  h += `<section class="t-mid">
    <div class="t-piles">
      <div class="t-pile" data-deck>${V.deckCount ? backHTML() : '<div class="t-slot"></div>'}<span>Deck · ${V.deckCount}</span></div>
      <div class="t-pile" data-discard>${V.discardTop ? cardHTML(V.discardTop) : '<div class="t-slot"></div>'}<span>Discard</span></div>
      ${clockHTML('t-clock')}
    </div>
    <div class="t-midinfo">${note}${ticker}</div>
  </section>`;

  // ---- my side of the table ----
  h += `<section class="t-mine" data-pid="${myId}">
    <div class="t-mybank" data-mine-bank ${on(() => showBank(me))}>${plaque(me, true)}${bills(me)}</div>
    <div class="t-mysets">
      <div class="t-label">${lobby && lobby.members.find(x => x.id === myId && x.card) ? `<span class="nx-mini">${face(myId, '')}</span>` : ''}<span class="t-mytitle">Your properties</span> ${pips(me.complete.length)}</div>
      <div class="t-sets fit mine" data-mine-sets>${setsOf(me, true) || '<div class="t-empty">Play property cards to build sets</div>'}</div>
      <div class="t-cols mine">${colsOf(me, true) || '<div class="t-empty">Play property cards to build sets</div>'}</div>
      <div class="t-chips mine"><div class="t-board mine">${boardHTML(me, canPlay)}</div></div>
    </div>
  </section>`;

  // ---- my hand ----
  if (V.phase !== 'discard') sel.clear();
  const hand = sortHand ? V.hand.slice().sort((a, b) => handRank(a) - handRank(b)) : V.hand;
  const meM = lobby.members.find(m => m.id === myId), autoBar = meM && meM.auto ? `<div class="autobar">🤖 A bot is playing for you <button class="btn small primary" ${on(() => send({ t: 'reclaim' }))}>Take back control</button></div>` : '';
  h += `<section class="t-hand">${autoBar}
    <div class="t-handbar"><span class="t-label">Your hand · ${V.hand.length}</span>
      <button class="t-btn" ${on(() => { sortHand = !sortHand; S.set('dr_sort', sortHand); render(); })}>${sortHand ? 'Sorted ✓' : 'Sort'}</button>
      ${canPlay ? `<button class="t-btn primary" ${on(endTurn)}>End turn</button>` : ''}</div>
    <div class="t-held ${canPlay || (V.phase === 'discard' && myTurn) ? 'live' : ''} ${hand.length >= 7 ? 'rows2' : ''}" style="--n:${Math.max(hand.length, 1)}">${handRows(hand)}</div>
  </section></div>`;
  h += (mode === 'two' ? `<aside class="t-side">${chatPanel()}</aside>` : mode === 'one' || mode === 'dock' ? `<aside class="t-side">${tabsPanel()}</aside>` : '') + '</div>' + drawerHTML() + promptHTML(me);
  return h;
}

function whoPanel(id, label) {
  const o = V.players.find(p => p.id === id); if (!o) return '';
  return `<div class="who"><div class="who-h"><span>${label}</span><b>${o.bot ? '🤖 ' : ''}${esc(o.name)} ${lvTag(o.id)}${diffTag(o.id)}</b>
    <span class="backs">${'<i></i>'.repeat(Math.min(o.handCount, 8))}<b>${o.handCount}</b></span><span class="cashpill ${sum(o.bank) ? '' : 'zero'}"><small>BANK</small><b>${sum(o.bank)}M</b></span>
    <span class="stars">${[0, 1, 2].map(k => `<i class="${k < o.complete.length ? 'on' : ''}">★</i>`).join('')}</span></div>
    <div class="t-board modal">${boardHTML(o)}</div>
    <div class="osets">${ORDER.filter(c => o.sets[c]).map(c => oppSet(o, c)).join('') || '<span class="nothing" style="font-size:12px">No properties yet</span>'}</div>
    <div class="obank">${byValue(o.bank).map(([v, same]) => `<span class="coins"><span class="coin m${v}">${v}</span>${same.length > 1 ? `<small>×${same.length}</small>` : ''}</span>`).join('')}</div>
    ${id === myId ? '' : `<button class="who-more" ${on(() => showPlayer(o))}>See all their cards ›</button>`}</div>`;
}
function isHost() { const me = lobby.members.find(m => m.id === myId); return lobby.host === myId || (lobby.hostOffline && me && !me.bot); }
function scoreHTML() {
  if (!lobby.games) return '';
  const rows = lobby.members.map(m => [m, lobby.wins[m.id] || 0]).sort((a, b) => b[1] - a[1]);
  return `<div class="score"><div class="sh">🏆 Scoreboard · ${lobby.games} game${lobby.games > 1 ? 's' : ''}</div>${rows.map(([m, n], i) => `<div class="sr ${m.id === myId ? 'me' : ''}"><span>${i === 0 && n ? '👑 ' : ''}${esc(m.name)} ${lvTag(m.id)}</span><b>${n}</b></div>`).join('')}</div>`;
}
function pauseHTML() {
  const p = lobby.paused; if (!p || !V || V.winner) return '';
  return `<div class="pause"><div class="pbox"><div class="pic">⏸</div><h2>Paused</h2><div class="sub">${esc(p.by)} paused the game${p.left ? ` · ${Math.ceil(p.left / 1000)}s left on the clock` : ''}</div>
    <button class="btn primary big" ${on(() => send({ t: 'resume' }))}>▶ Resume</button>
    <div class="prow"><button class="btn" ${on(showMenu)}>☰ Menu</button>${WIDE() ? "" : `<button class="btn" ${on(() => setPanel(true, "chat"))}>💬 Chat</button>`}</div>
    ${scoreHTML()}</div></div>`;
}
function promptHTML(me) {
  if (lobby.paused && !V.winner) return pauseHTML();
  const pd = V.pending;
  if (V.winner && LEARN) return tutWinHTML();
  if (V.winner) {
    const host = isHost(), w = V.winner === myId;
    return `<div class="prompt"><div class="sheet winner"><div class="trophy">${w ? '🏆' : '🎲'}</div><h2>${w ? 'You win!' : esc(nameOf(V.winner)) + ' wins!'}</h2>
      <div class="sub">${V.players.some(p => p.id === V.winner && p.complete.length >= 3) ? 'Three complete property sets.' : 'The deck locked up, so most full sets and table value wins.'}</div>${scoreHTML()}<div class="opts">
      ${host ? `<button class="opt primary" ${on(() => send({ t: 'rematch' }))}>Play again</button><button class="opt" ${on(() => send({ t: 'lobby' }))}>Back to lobby</button>` : '<div class="hint">Waiting for the host…</div>'}
      <button class="opt" ${on(leave)}>Leave</button><a class="opt" href="${esc(hubUrl())}">🏠 Back to Nick's Nexus</a></div></div></div>`;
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
    return `<div class="prompt"><div class="sheet">${clockHTML('insheet')}<h2>${counter ? `${esc(nameOf(target))} said Nope!` : `${esc(actor)} ${what}`}</h2>
      <div class="sub">${counter ? 'Play your own Nope! to push your action through?' : 'You have a Nope! card. Use it?'}</div>
      <div class="stabs" role="group" aria-label="Review cards">${['Action', 'My hand', 'My holdings'].map((label, i) =>
        `<button class="${responseView === i ? 'on' : ''}" aria-pressed="${responseView === i}" ${on(() => {
          responseView = i;
          render();
          $('.response-cards').previousElementSibling.children[i].focus({ preventScroll: true });
        })}>${label}</button>`).join('')}</div>
      <div class="response-cards">${responseView === 1
        ? `<div class="pickgrid">${sortCards(V.hand).map(c => cardHTML(c)).join('')}</div>`
        : responseView === 2
          ? whoPanel(myId, 'Your holdings')
          : whoPanel(counter ? target : pd.actor, counter ? 'Blocking you' : 'Coming for you') +
            `<div class="big" style="--cw:120px">${cardHTML(nope)}</div>`}</div>
      <div class="opts"><button class="opt primary" ${on(() => move({ type: 'respond', nope: true }))}>Play Nope!</button>
      <button class="opt" ${on(() => move({ type: 'respond', nope: false }))}>${counter ? 'Let it go' : 'Accept'}</button></div></div></div>`;
  }
  if (pd.stage === 'pay' && target === myId) {
    const key = pd.uid + '-' + pd.idx; if (key !== payKey) { payKey = key; paySel = new Set(); }
    const groups = [];
    const bankPay = sortPayCards(me.bank.filter(c => c.value > 0));
    if (bankPay.length) groups.push(['Bank', bankPay]);
    for (const col of ORDER) if (me.sets[col]) {
      const g = me.sets[col];
      const setPay = sortPayCards([...g.cards, g.house, g.hotel].filter(c => c && c.value > 0));
      if (setPay.length) groups.push([COLORS[col].label + (me.complete.includes(col) ? ' ★' : ''), setPay]);
    }
    const pay = groups.flatMap(([, cs]) => cs);
    let tot = sum(pay.filter(c => paySel.has(c.id)));
    const ready = () => tot >= pd.amount || paySel.size === pay.length;
    function syncPayUI() {
      const need = pd.amount - tot;
      const amt = $('.payment .pay-amt'), rem = $('.payment .pay-remain'), clr = $('.payment .pay-clear');
      const totalWrap = $('.payment .paytotal'), button = $('.payment .opts .primary');
      if (amt) amt.textContent = tot + 'M / ' + pd.amount + 'M';
      if (rem) { rem.textContent = ready() ? (need <= 0 ? 'Ready ✓' : 'All in ✓') : need + 'M more'; rem.classList.toggle('ok', ready()); }
      if (totalWrap) totalWrap.classList.toggle('ok', ready());
      if (clr) clr.hidden = paySel.size === 0;
      if (button) { button.disabled = !ready(); button.textContent = 'Pay ' + tot + 'M'; }
      if (LEARN) tutPaint();
    }
    function togglePayment(c, el) {
      if (paySel.delete(c.id)) tot -= c.value;
      else { paySel.add(c.id); tot += c.value; }
      el.classList.toggle('sel', paySel.has(c.id));
      syncPayUI();
    }
    function clearPayment() {
      paySel.clear(); tot = 0;
      document.querySelectorAll('.payment .pickgrid .card.sel').forEach(el => el.classList.remove('sel'));
      syncPayUI();
    }
    const payCard = c => cardHTML(c, paySel.has(c.id) ? 'sel' : '', on(e => togglePayment(c, e.target.closest('.card'))));
    const need = pd.amount - tot;
    const isOk = ready();
    return `<div class="prompt"><div class="sheet payment"><div class="pay-head">${clockHTML('insheet')}<h2>${esc(actor)} ${what}</h2><div class="sub">Tap cards to pay · No change given</div></div>
      <div class="payment-list">
      ${groups.map(([g, cs]) => `<div class="pgroup"><h4><span>${esc(g)}</span><b>${sum(cs)}M</b></h4>${g === 'Bank' ? valueGroups(cs, payCard) : `<div class="pickgrid">${cs.map(payCard).join('')}</div>`}</div>`).join('')}
      </div>
      <div class="paybar">
        <div class="paybar-top">
          <div class="paytotal ${isOk ? 'ok' : ''}"><span class="pay-amt">${tot}M / ${pd.amount}M</span></div>
          <span class="pay-remain ${isOk ? 'ok' : ''}">${isOk ? (need <= 0 ? 'Ready ✓' : 'All in ✓') : need + 'M more'}</span>
          <button type="button" class="pay-clear" ${paySel.size ? '' : 'hidden'} ${on(clearPayment)}>Clear</button>
        </div>
        <div class="opts"><button class="opt primary" ${isOk ? '' : 'disabled'} ${on(() => ready() && move({ type: 'pay', cards: [...paySel].filter(id => pay.some(c => c.id === id)) }))}>Pay ${tot}M</button></div>
      </div></div></div>`;
  }
  return '';
}

// ---------- modals ----------
function openModal(fn) {
  cur = 'd'; REG.d = [];
  const m = $('#modal'); m.innerHTML = `<div class="backdrop" ${on(closeModal)}></div><div class="sheet">${fn()}</div>`; m.classList.add('open');
  requestAnimationFrame(fitBoards);
}
function closeModal() { const m = $('#modal'); m.classList.remove('open'); m.innerHTML = ''; }
function sheet(title, sub, big, opts) {
  const grid = opts.length >= 4 && opts.every(o => o.sw) ? ' grid2' : '';
  openModal(() => `<h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}${big ? `<div class="big">${big}</div>` : ''}
    <div class="opts${grid}">${opts.map(o => `<button class="opt ${o.primary ? 'primary' : ''}" ${on(() => { closeModal(); o.fn(); })}>${o.sw ? `<span class="sw" style="background:${o.sw}"></span>` : ''}${o.label}${o.r ? `<span class="r">${o.r}</span>` : ''}</button>`).join('')}
    <button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Cancel</button></div>`);
}
function showBank(p) {
  openModal(() => `<h2>Your bank · ${sum(p.bank)}M</h2><div style="margin-top:12px">${p.bank.length ? valueGroups(p.bank, c => cardHTML(c)) : '<div class="hint">Nothing here.</div>'}</div>
    <div class="opts" style="margin-top:14px"><button class="opt" style="justify-content:center" ${on(closeModal)}>Close</button></div>`);
}
function smallBills() { return innerWidth < 860 ? 4 : (V && V.players.length >= 5 ? 4 : 6); }
function showPlayer(o) {
  openModal(() => `<h2>${o.bot ? '🤖 ' : ''}${esc(o.name)}</h2><div class="sub">${o.handCount} cards in hand · ${o.complete.length}/3 full sets · ${sum(o.bank)}M bank</div>
    ${whoPanel(o.id, o.complete.length >= 2 ? '⚠️ 1 set from winning' : `${o.complete.length}/3 sets`).replace(/<button class="who-more"[\s\S]*?<\/button>/, '')}
    <div class="pgroup"><h4>Full cards</h4><div class="sets" style="--mw:74px">${ORDER.filter(c => o.sets[c]).map(c => stackHTML(o, c, false)).join('') || '<div class="hint">None yet</div>'}</div></div>
    <div class="pgroup"><h4>Bank · ${sum(o.bank)}M</h4><div class="small-cards">${o.bank.length ? valueGroups(o.bank, c => cardHTML(c)) : '<div class="hint">Empty</div>'}</div></div>
    <div class="opts"><button class="opt" style="justify-content:center" ${on(closeModal)}>Close</button></div>`);
}
function showTable() {
  if (!V) return;
  const me = V.players.find(p => p.id === myId), i = V.players.indexOf(me);
  const ordered = [...V.players.slice(i + 1), ...V.players.slice(0, i), me].filter(Boolean);
  openModal(() => `<h2>Table holdings</h2><div class="sub">Every player's sets, properties, buildings &amp; bank bills</div>
    <div class="table-overview">${ordered.map(p => whoPanel(p.id, p.id === myId ? 'You' : p.complete.length >= 2 ? '⚠️ 2/3 sets' : V.turn === p.id ? 'Active turn' : `${p.complete.length}/3 sets`)).join('')}</div>
    <div class="opts" style="margin-top:10px"><button class="opt primary" style="justify-content:center" ${on(closeModal)}>Back to table</button></div>`);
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
  openModal(() => `<h2>${title}</h2><div class="sub">${sub}</div>${groups.map(g => `<div class="pgroup"><h4>${esc(g.label)}</h4><div class="pickgrid">${g.cards.slice().sort((a, b) => handRank(a.card) - handRank(b.card)).map(x => cardHTML(x.card, '', on(() => { closeModal(); cb(x.data); }))).join('')}</div></div>`).join('') || '<div class="hint">Nothing to pick.</div>'}
    <div class="opts"><button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Cancel</button></div>`);
}

// ---------- playing cards ----------
// big hands split into two rows (phones stack them; wide screens lay them out in one line)
function handRows(hand) {
  const card = c => cardHTML(c, sel.has(c.id) ? 'sel' : '', `${on(e => tapHand(c, e.target.closest('.card')))} tabindex="0" role="button" aria-label="${esc(handLabel(c))}"`);
  if (hand.length < 7) return hand.map(card).join('');
  const k = Math.ceil(hand.length / 2), rows = [hand.slice(0, k), hand.slice(k)];
  return rows.map(r => `<div class="t-row" style="--k:${r.length}">${r.map(card).join('')}</div>`).join('');
}
function handLabel(c) {
  if (c.type === 'money') return `${c.value}M cash`;
  const title = cardTitle(c);
  if (c.type === 'wild') return `${title}, wild property card`;
  const kind = c.type === 'prop' ? ', property' : title !== c.name ? ` (${c.name})` : '';
  return `${title}${kind}, worth ${c.value || 0}M`;
}
function tapHand(c, card) {
  const myTurn = V.turn === myId;
  if (V.phase === 'discard' && myTurn) {
    const need = V.hand.length - 7;
    if (!sel.delete(c.id) && sel.size < need) sel.add(c.id);
    card.classList.toggle('sel', sel.has(c.id));
    $('#discard-count').textContent = sel.size;
    $('.t-note.warn button').disabled = sel.size !== need;
    return;
  }
  const big = cardHTML(c);
  if (!myTurn || V.pending || V.phase !== 'play') return sheet(cname(c) === 'Wild' ? 'Wild card' : esc(c.type === 'money' ? c.value + 'M' : cardTitle(c)), "It's not your turn to play.", big, []);
  const opts = [];
  const bank = { label: `Put in bank`, r: `${c.value}M`, fn: () => move({ type: 'bank', card: c.id }) };
  if (c.type === 'money') opts.push({ ...bank, primary: true });
  else if (c.type === 'prop') opts.push({ label: 'Play property', primary: true, sw: COLORS[c.colors[0]].hex, fn: () => move({ type: 'prop', card: c.id, color: c.colors[0] }) });
  else if (c.type === 'wild') {
    const me = V.players.find(p => p.id === myId);
    c.colors.forEach(col => {
      const owned = me && me.sets[col] ? me.sets[col].cards.length : 0;
      opts.push({
        label: `Play as ${COLORS[col].label}`,
        sw: COLORS[col].hex,
        r: owned ? `${owned}/${COLORS[col].size}` : undefined,
        fn: () => move({ type: 'prop', card: c.id, color: col })
      });
    });
  }
  else if (c.type === 'rent') { opts.push({ label: 'Charge rent', primary: true, fn: () => playRent(c) }); opts.push(bank); }
  else if (c.action === 'nope' || c.action === 'doublerent') { opts.push({ ...bank, primary: true }); }
  else { opts.push({ label: `Play ${esc(cardTitle(c))}`, primary: true, fn: () => playAction(c) }); opts.push(bank); }
  const sub = c.action === 'nope' ? 'Kept in hand, it auto-prompts when someone targets you. Or bank it.' : c.action === 'doublerent' ? 'Use it from the Rent card menu, or bank it.' : `${V.playsLeft} play${V.playsLeft === 1 ? '' : 's'} left this turn`;
  sheet(c.type === 'money' ? `${c.value}M` : c.type === 'wild' ? 'Wild property' : esc(cardTitle(c)), sub, big, opts);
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
      return sheet(`Build ${esc(cardTitle(c))} on…`, '', '', ok.map(col => ({ label: COLORS[col].label, sw: COLORS[col].hex, fn: () => move({ type: 'play', card: id, color: col }) })));
    }
  }
}
function rentOf(p, col) {
  const g = p.sets[col]; if (!g || !g.cards.length) return 0; const k = COLORS[col];
  let r = k.rent[Math.min(g.cards.length, k.size) - 1]; if (p.complete.includes(col)) { if (g.house) r += 3; if (g.hotel) r += 4; } return r;
}
function playRent(c) {
  const me = V.players.find(p => p.id === myId);
  const cols = c.colors.filter(col => rentOf(me, col) > 0).sort((a, b) => rentOf(me, b) - rentOf(me, a) || ORDER.indexOf(a) - ORDER.indexOf(b));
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
  const maxRent = rentOf(me, cols[0]);
  const singleBest = cols.filter(x => rentOf(me, x) === maxRent).length === 1;
  sheet('Charge rent for…', c.any ? 'One player pays.' : 'Every other player pays.', '', cols.map(col => {
    const r = rentOf(me, col);
    const isBest = r === maxRent;
    return { label: COLORS[col].label, primary: isBest, sw: COLORS[col].hex, r: isBest && singleBest ? `${r}M · Best` : `${r}M`, fn: () => afterColor(col) };
  }));
}
function moveWild(c, from) {
  if (c.type !== 'wild') return;
  sheet('Move wild card', 'Moving a wild is free and doesn\'t use a play.', cardHTML(c), c.colors.filter(col => col !== from).map(col => ({ label: `Move to ${COLORS[col].label}`, sw: COLORS[col].hex, fn: () => move({ type: 'move', card: c.id, color: col }) })));
}

render();
if (LEARN) { document.body.classList.add('learn'); tutBoot(); } else Promise.race([loadCard(), new Promise(r => setTimeout(r, 2500))]).finally(connect);

function effects() {
  moreEffects();
  const lp = V.lastPlay;
  if (lp && lp.seq > lastSeq) {
    const fresh = lastSeq !== 0; lastSeq = lp.seq;
    if (fresh && !(lp.by === myId && lp.how !== 'play')) spotlight(lp);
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
  if (V.turn !== lastTurn) { const was = lastTurn; lastTurn = V.turn; if (was !== null && V.turn === myId && !V.winner) { const sp = document.getElementById('spot'), busy = sp && sp.classList.contains('show'); setTimeout(() => { banner('Your turn'); SFX.play('turn'); }, busy ? 300 : 0); } }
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
  if (document.querySelector('.prompt, #modal.open')) return;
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
const sortPayCards = cs => cs.slice().sort((a, b) => (a.value || 0) - (b.value || 0) || handRank(a) - handRank(b));
function endTurn() {
  if (V.playsLeft > 0 && V.hand.length) return sheet('End turn?', `You still have ${V.playsLeft} play${V.playsLeft > 1 ? 's' : ''} left.`, '', [{ label: 'End turn', primary: true, fn: () => move({ type: 'end' }) }]);
  move({ type: 'end' });
}
function secsLeft() { return V && V.deadline ? Math.max(0, Math.ceil((V.deadline - (Date.now() + clockOff)) / 1000)) : 0; }
const KIND_ICON = { turn: '▶', big: '' };
// Only translate the property in a move or payment breakdown, leaving player names untouched.
function logText(text) {
  const titles = deckTitles[document.documentElement.dataset.theme];
  if (!titles) return text;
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
  const st = { timer: 60, speed: 'normal', diff: 'normal', ...(lobby.settings || {}) };
  const row = (label, key, opts) => `<div class="setrow"><span>${label}</span><div class="seg">${opts.map(([v, t]) => `<button class="${st[key] === v ? 'on' : ''}" ${host ? on(() => send({ t: 'settings', [key]: v })) : 'disabled'}>${t}</button>`).join('')}</div></div>`;
  return `<div class="panel"><h3>Game settings${host ? '' : ' (host)'}</h3>
    ${row('Turn timer', 'timer', [[0, 'Off'], [30, '30s'], [40, '40s'], [60, '60s'], [90, '90s']])}
    ${row('Bot speed', 'speed', [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast']])}
    ${V ? '' : row('Bot level', 'diff', LEVELS)}</div>`;
}
function showMenu() {
  if (LEARN) return tutMenu();
  const host = isHost();
  openModal(() => `<h2>Menu</h2><button class="opt" data-pals>Friends & invites</button><div class="sub">Room ${esc(lobby.code)} · Turn ${V.turnNo || 1}</div>
    ${settingsHTML(host).replace('class="panel"', 'class="panel flat"')}
    ${scoreHTML()}
    <div class="opts" style="margin-top:12px">
      ${V && !V.winner ? (lobby.paused ? `<button class="opt primary" ${on(() => { closeModal(); send({ t: 'resume' }); })}>▶ Resume game</button>` : `<button class="opt primary" ${on(() => { closeModal(); send({ t: 'pause' }); })}>⏸ Pause game</button>`) : ''}
      ${host && V && !V.winner ? lobby.members.filter(m => !m.bot && m.id !== myId).map(m => `<button class="opt" ${on(() => { closeModal(); confirmSheet(`Let a bot play for ${m.name}?`, `${m.online ? 'They are still connected. ' : 'They look disconnected. '}They can take back control any time.`, 'Hand to bot', () => send({ t: 'autoplay', id: m.id })); })}>🤖 Let a bot play for ${esc(m.name)}${m.online ? '' : ' <em class="off">offline</em>'}</button>`).join('') : ''}
      <button class="opt" ${on(() => { closeModal(); showTable(); })}>👁 All players' holdings</button>
      <button class="opt" ${on(() => { closeModal(); showLog(); })}>📜 Turn log</button>
      <button class="opt" ${on(() => { closeModal(); showRules(); })}>❓ How to play</button>
      ${stylePicker()}
    <button class="opt" ${on(() => { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); closeModal(); render(); })}>${SFX.muted ? '🔊 Turn sound on' : '🔇 Mute sound'}</button>
      <button class="opt" ${on(() => { closeModal(); shareLink(location.origin + location.pathname + '?room=' + lobby.code); })}>🔗 Share room link</button>
      <a class="opt" href="${esc(hubUrl())}">🏠 Back to Nick's Nexus</a>
      ${host ? `<button class="opt" ${on(() => { closeModal(); confirmSheet('Restart the game?', 'Everyone gets a fresh deal. The current game is lost.', 'Restart game', () => send({ t: 'rematch' })); })}>🔄 Restart game</button>
      <button class="opt" ${on(() => { closeModal(); confirmSheet('Back to lobby?', 'Ends this game so you can change players or bots.', 'Back to lobby', () => send({ t: 'lobby' })); })}>🏠 Back to lobby</button>` : ''}
      ${host && lobby.games ? `<button class="opt" ${on(() => { closeModal(); confirmSheet('Reset the scoreboard?', 'Win counts go back to zero.', 'Reset scores', () => send({ t: 'resetScores' })); })}>🧹 Reset scoreboard</button>` : ''}
      ${innerWidth >= 860 ? `<div class="keys"><b>Shortcuts</b> <kbd>H</kbd> holdings · <kbd>P</kbd> pause · <kbd>E</kbd> end turn · <kbd>S</kbd> sort · <kbd>C</kbd> chat · <kbd>M</kbd> mute · <kbd>Esc</kbd> close</div>` : ''}
      ${soloWithBots()
        ? `<button class="opt danger" ${on(() => { closeModal(); confirmSheet('End this game?', 'Ends this bot game without changing XP or recording a loss.', 'End game', leave); })}>⏹ End game</button>`
        : `<button class="opt danger" ${on(() => { closeModal(); confirmSheet('Leave the game?', V && !V.winner ? 'A bot takes your seat. Leaving counts as a forfeit with no XP when this match finishes.' : 'You\'ll leave this room.', 'Leave', leave); })}>🚪 Leave game</button>`}
      <button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Close</button></div>`);
}
function confirmSheet(title, sub, label, fn) { sheet(title, sub, '', [{ label, primary: true, fn }]); }

// ================= v4: big timer, chat, side panels, dramatic effects =================
let drawer = null, chatDraft = '', lastChatSeen = Number(S.get('dr_chatseen')) || 0, lastChatId = null, lastFx = null, prevSets = {}, clockState = { dl: null, last: null, up: false };
// Chat + turn log is a switch, remembered per device: on = docked panel (side on big screens, strip on phones), off = hidden
let panelOn = S.get('dr_panel'); if (panelOn == null) panelOn = innerWidth >= 860;
const SIDE = () => !panelOn ? 'none' : innerWidth >= 2200 ? 'two' : innerWidth >= 860 ? 'one' : 'dock';
function setPanel(v, tab) { panelOn = v; S.set('dr_panel', v); if (tab) { sideTab = tab; S.set('dr_tab', tab); } drawer = null; render(); if (v && tab === 'chat') { const ci = document.getElementById('chatin'); if (ci && innerWidth >= 860) ci.focus(); } }
const WIDE = () => SIDE() !== 'none';
let sideTab = S.get('dr_tab') || 'chat';
const EMOTES = ['😂', '😈', '🔥', '😡', '👀', '💀', '🙏', 'GG'];
addEventListener('resize', (() => { let w = SIDE(); return () => { if (SIDE() !== w) { w = SIDE(); drawer = null; if (V) render(); } }; })());
document.addEventListener('input', e => { if (e.target.id === 'chatin') chatDraft = e.target.value; });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-h][role="button"]')) { e.preventDefault(); e.target.click(); return; } if (e.target.id === 'chatin' && e.key === 'Enter') { e.preventDefault(); sendChat(); } });
function sendChat(text) {
  const t = (text || chatDraft).trim(); if (!t) return;
  send({ t: 'chat', text: t }); if (!text) chatDraft = '';
  const ci = document.getElementById('chatin'); if (ci && !text) ci.value = '';
}
function chatVisible() { const m = SIDE(); return m === 'two' || ((m === 'one' || m === 'dock') && sideTab === 'chat') || drawer === 'chat'; }
function tabsPanel() { return `<div class="stabs">${[['chat', '💬 Chat' + (sideTab !== 'chat' ? ` <em class="badge static ${unread() ? '' : 'hide'}" data-unread>${unread()}</em>` : '')], ['log', '📜 Turn log']].map(([k, t]) => `<button class="${sideTab === k ? 'on' : ''}" ${on(() => { sideTab = k; S.set('dr_tab', k); render(); })}>${t}</button>`).join('')}</div>${sideTab === 'chat' ? chatPanel() : logPanel()}`; }
function unread() { return (lobby.chat || []).filter(m => m.id > lastChatSeen && m.by !== myId).length; }
function msgsHTML() {
  const msgs = lobby.chat || [];
  return msgs.map(m => `<div class="msg ${m.by === myId ? 'me' : ''} ${/^\p{Extended_Pictographic}+$/u.test(m.text) || m.text === 'GG' ? 'emoji' : ''}"><span>${esc(m.name)}</span><p>${esc(m.text)}</p></div>`).join('') || '<div class="hint" style="padding:20px 0">No messages yet. Start the trash talk.</div>';
}
function chatUpdate() {
  document.querySelectorAll('.msgs').forEach(el => { const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60; el.innerHTML = msgsHTML(); if (bottom) el.scrollTop = el.scrollHeight; });
  chatFx();
  const last = (lobby.chat || []).slice(-1)[0], t = document.querySelector('.ticker');
  if (t && last) { t.querySelector('b').textContent = last.name; t.querySelector('.tt').textContent = last.text; t.classList.remove('ping'); void t.offsetWidth; t.classList.add('ping'); }
  const n = unread();
  document.querySelectorAll('[data-unread]').forEach(b => { b.textContent = n; b.classList.toggle('hide', !n); });
}
function chatPanel() {
  const msgs = lobby.chat || [];
  return `<div class="phead"><b>💬 Chat</b>${WIDE() ? '' : `<button class="x" ${on(() => { drawer = null; render(); })}>✕</button>`}</div>
    <div class="msgs" data-autoscroll>${msgsHTML()}</div>
    <div class="emotes">${EMOTES.map(e => `<button ${on(() => sendChat(e))}>${e}</button>`).join('')}</div>
    <div class="chatbar"><input id="chatin" class="txt" maxlength="160" aria-label="Chat message" placeholder="Message…" value="${esc(chatDraft)}" autocomplete="off"><button class="btn small primary" ${on(() => sendChat())}>Send</button></div>`;
}
function logPanel() {
  return `<div class="phead"><b>📜 Turn log</b><span class="tn">Turn ${V.turnNo || 1}</span>${WIDE() ? '' : `<button class="x" ${on(() => { drawer = null; render(); })}>✕</button>`}</div>
    <div class="tlog full side" data-autoscroll>${logHTML(V.log.slice(-150), false)}</div>`;
}
function drawerHTML() {
  if (!drawer || WIDE()) return '';
  return `<div class="drawer"><div class="dback" ${on(() => { drawer = null; render(); })}></div><div class="dpanel">${drawer === 'chat' ? chatPanel() : logPanel()}</div></div>`;
}
function clockHTML(extra = '') {
  if (!V.deadline || V.winner) return '';
  const mine = V.needs === myId, left = secsLeft(), total = ((lobby.settings && lobby.settings.timer) || 60) * 1000, ms = V.deadline - (Date.now() + clockOff);
  const off = 100 - Math.max(0, Math.min(100, ms / total * 100));
  return `<div class="ring ${extra} ${mine ? 'mine' : ''} ${left <= 10 ? 'low' : ''} ${left <= 5 ? 'crit' : ''}"><svg viewBox="0 0 100 100"><circle class="trk" cx="50" cy="50" r="44"/><circle class="arc" data-arc cx="50" cy="50" r="44" pathLength="100" style="stroke-dashoffset:${off}"/></svg>
    <b data-clock>${left}</b><small>${mine ? 'YOUR MOVE' : V.waiting.length > 1 ? V.waiting.length + ' players' : esc(nameOf(V.needs))}</small></div>`;
}
// every 100ms: drive the ring, the countdown and the sounds
setInterval(() => {
  if (document.hidden) return;
  if (!V || !V.deadline || V.winner) { document.body.classList.remove('urgent'); return; }
  if (clockState.dl !== V.deadline) clockState = { dl: V.deadline, last: null, up: false };
  const total = ((lobby.settings && lobby.settings.timer) || 60) * 1000, ms = V.deadline - (Date.now() + clockOff), left = Math.max(0, Math.ceil(ms / 1000)), mine = V.needs === myId;
  document.querySelectorAll('.ring').forEach(ring => {
    if (left !== clockState.last) ring.querySelector('[data-clock]').textContent = left;
    ring.querySelector('[data-arc]').style.strokeDashoffset = 100 - Math.max(0, Math.min(100, ms / total * 100));
    ring.classList.toggle('low', left <= 10); ring.classList.toggle('crit', left <= 5);
  });
  document.body.classList.toggle('urgent', mine && left <= 10 && left > 0);
  if (left !== clockState.last) {
    clockState.last = left;
    if (mine && left <= 5 && left > 0) { countdown(left); SFX.play('beep', left); }
    else if (mine && left <= 10 && left > 5) SFX.play('tick');
    else if (!mine && left <= 5 && left > 0) SFX.play('tick');
    if (mine && left === 0 && !clockState.up) { clockState.up = true; word("TIME'S UP!", 'red'); flash('#e03131'); shake(); SFX.play('buzzer'); }
  }
}, 100);
function countdown(n) {
  const el = Object.assign(document.createElement('div'), { className: 'countdown', textContent: n });
  document.body.appendChild(el); setTimeout(() => el.remove(), 950);
}

// ---------- effects layer ----------
function pidEl(id, what) {
  const vis = (...els) => els.find(e => e && e.offsetWidth);
  if (id === myId) return (what === 'bank' ? vis(document.querySelector('[data-mine-bank]')) : vis(document.querySelector('[data-mine-sets]'), document.querySelector('.t-cols.mine'), document.querySelector('.t-chips.mine'))) || document.querySelector('.t-hand');
  const seat = document.querySelector(`.t-seat[data-pid="${id}"]`); if (!seat) return null;
  return (what === 'bank' ? vis(seat.querySelector('.t-cash')) : vis(seat.querySelector('[data-sets]'))) || seat;
}
function center(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)]; }
let wordFree = 0;
function word(text, cls = '', opts = {}) {
  const now = Date.now(), start = Math.max(now, wordFree, opts.after || 0);
  if (start - now > 4500) return;
  wordFree = start + 1750;
  const show = () => {
    if (document.querySelector('.prompt, #modal.open')) return;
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
  document.body.classList.toggle('myturn', V.turn === myId && !V.winner);
  chatFx();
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
  const el = pid === myId ? document.querySelector('.t-hand') : document.querySelector(`.t-seat[data-pid="${pid}"] .t-head`); if (!el) return;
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
  if (k === 'escape') { if ($('#modal').classList.contains('open')) closeModal(); else if (drawer) { drawer = null; render(); } return; }
  if (!V || !lobby) return;
  if (k === 'p' && !V.winner) send({ t: lobby.paused ? 'resume' : 'pause' });
  else if (k === 'e' && V.turn === myId && V.phase === 'play' && !V.pending && !lobby.paused) endTurn();
  else if (k === 's') { sortHand = !sortHand; S.set('dr_sort', sortHand); render(); }
  else if (k === 'm') { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); render(); toast(SFX.muted ? 'Sound off' : 'Sound on'); }
  else if (k === 'h') { $('#modal').classList.contains('open') ? closeModal() : showTable(); }
  else if (k === 'c') { e.preventDefault(); setPanel(!panelOn, 'chat'); }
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
  lobby = { code: 'LEARN', host: myId, hostOffline: false, settings: { timer: 0, speed: 'normal' }, paused: null, wins: {}, games: 0, chat: [],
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
    <button class="opt" ${on(() => { SFX.muted = !SFX.muted; S.set('dr_muted', SFX.muted); closeModal(); render(); })}>${SFX.muted ? '🔊 Turn sound on' : '🔇 Mute sound'}</button>
    <button class="opt" ${on(() => { location.href = location.pathname; })}>⏭ Skip to the home screen</button>
    <a class="opt" href="${esc(hubUrl())}">🏠 Back to Nick's Nexus</a>
    <button class="opt" style="background:none;justify-content:center;color:var(--muted)" ${on(closeModal)}>Close</button></div>`);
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
const front = () => TUT.i === TUT.max;
function tutTargetEl() {
  const g = TUT.g, st = tutStep(); if (!st || (st.ready && !st.ready(g) && TUT.i === TUT.max)) return null;
  const modalOpen = $('#modal').classList.contains('open');
  if (modalOpen) return st.modal ? ($('#modal ' + st.modal) || (st.allow && front() ? $('#modal .opts .opt.primary') : null)) : null; // a step's first sheet (e.g. Play Swipe) before its picker
  // once the cards are picked, point at the button that finishes the job
  if (V && V.phase === 'discard' && sel.size === V.hand.length - 7 && front()) return document.querySelector('.t-note .btn');
  if (document.querySelector('.prompt') && paySel.size && front()) return document.querySelector('.prompt .opt.primary');
  let t = typeof st.target === 'function' ? st.target(g) : st.target; if (!t) return null;
  if (/^#[\w-]+$/.test(t)) { const id = t.slice(1); return document.querySelector(`.prompt [data-cid="${id}"]`) || document.querySelector(`.t-held [data-cid="${id}"]`) || document.querySelector(`[data-cid="${id}"]`); }
  return document.querySelector(t);
}
function tutPaint() {
  if (!TUT || !TUT.g) return; // (render runs once before this part of the file loads)
  const st = tutStep(), g = TUT.g, front = TUT.i === TUT.max, waiting = front && st.ready && !TUT.seen[TUT.i] && !st.ready(g);
  let c = TUT.coach; if (!c) { c = TUT.coach = Object.assign(document.createElement('div'), { className: 'tut-coach' }); document.body.appendChild(c); }
  if (g.winner) { c.style.display = 'none'; tutRing(null); return; }
  c.style.display = '';
  const n = DR_TUTORIAL.STEPS.length, needsNext = !front || !st.done;
  const title = waiting ? "Ava's move" : st.title, text = waiting ? 'Watch what Ava does…' : st.text;
  c.innerHTML = `<div class="tc-top"><span class="tc-step">${TUT.i + 1} / ${n}</span><b>${title}</b><button class="tc-skip" data-tut="skip">Skip</button></div>
    <div class="tc-text">${text}</div>
    <div class="tc-bar"><i style="width:${Math.round((TUT.max + (g.winner ? 1 : 0)) / n * 100)}%"></i></div>
    <div class="tc-nav"><button class="btn small" data-tut="back" ${TUT.i ? '' : 'disabled'}>‹ Back</button>
    ${needsNext ? `<button class="btn small primary" data-tut="next">Next ›</button>` : `<span class="tc-do">${waiting || !st.allow ? '⏳ Ava is playing' : '👆 Your move'}</span>`}</div>`;
  c.classList.toggle('docked', !!(document.querySelector('.prompt') || $('#modal').classList.contains('open')));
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
  if (TUT.lastTarget !== el) { const sh = el.closest('.sheet'); if (sh) { const b = el.getBoundingClientRect(), s2 = sh.getBoundingClientRect(); if (b.bottom > s2.bottom - 8) sh.scrollBy({ top: b.bottom - s2.bottom + 16, behavior: 'smooth' }); else if (b.top < s2.top + 8) sh.scrollBy({ top: b.top - s2.top - 16, behavior: 'smooth' }); } } // targets inside a long sheet (the Pay button) come into view
  if (TUT.lastTarget !== el) { TUT.lastTarget = el; const sc = el.closest('.t-held, .pickgrid'); if (sc && sc.scrollWidth > sc.clientWidth) sc.scrollTo({ left: el.offsetLeft - sc.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' }); } // never scroll the page itself
  tutPlace();
}
// guided steps: only the highlighted card (and only the right option on its sheet) can be used,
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
  const passive = !acting && !document.querySelector('.prompt') && !$('#modal').classList.contains('open');
  document.querySelectorAll('.t-held, .t-seats, .t-mine, .t-mid, .t-handbar').forEach(k => k.toggleAttribute('inert', passive));
  // a step can swap its coach line once the card's sheet is open
  if (st && st.modalText && TUT.coach && frontStep) { const tx = TUT.coach.querySelector('.tc-text'), want = $('#modal').classList.contains('open') ? st.modalText : st.text; if (tx && tx.innerHTML !== want) tx.innerHTML = want; }
  // the card's sheet: only the option this step is about (Cancel always works)
  const modal = $('#modal'), want = acting && st.modal && modal.classList.contains('open') ? (modal.querySelector(st.modal) || modal.querySelector('.opts .opt.primary')) : null;
  modal.querySelectorAll('.opts .opt').forEach(o => {
    const off = !!want && o !== want && !/^Cancel$|^Close$/.test(o.textContent.trim());
    o.toggleAttribute('inert', off); o.classList.toggle('tut-off', off);
  });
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
  if (TUT.coach) TUT.coach.classList.toggle('docked', !!(document.querySelector('.prompt') || $('#modal').classList.contains('open')));
}, 150);

// ---------- full-size card preview: hover on desktop, press and hold on phones ----------
(() => {
  const z = document.createElement('div'); z.id = 'zoom'; document.body.appendChild(z);
  let curId = null, anchor = null, last = null, press = null, suppressTap = false;
  const extra = c => {
    if (!V || c.type !== 'rent') return '';
    const me = V.players.find(p => p.id === myId), cols = c.any ? ORDER.filter(col => me.sets[col]) : c.colors;
    const rows = cols.map(col => `<div class="zr"><i style="background:${COLORS[col].hex}"></i>${COLORS[col].label}<b>${rentOf(me, col)}M</b></div>`).join('');
    return `<div class="zx"><small>You'd charge now</small>${rows || '<div class="zr">No properties yet<b>0M</b></div>'}</div>`;
  };
  function show(el) {
    const id = el.getAttribute('data-cid'), c = CARDS.get(id); if (!c) return hide();
    if (id !== curId) {
      const html = cardHTML(c, 'sel').replace(/ (fresh|sel)\b/g, '');
      z.innerHTML = html + extra(c); curId = id;
    }
    anchor = el; if (!press?.hand) place(); z.classList.add('on');
  }
  function place() {
    if (!anchor || !anchor.isConnected) return;
    const r = anchor.getBoundingClientRect(), w = z.offsetWidth, h = z.offsetHeight, pad = 10;
    let x = r.right + 14; if (x + w > innerWidth - pad) x = r.left - w - 14;
    if (x < pad) x = Math.min(innerWidth - w - pad, Math.max(pad, r.left + r.width / 2 - w / 2));
    let y = r.top + r.height / 2 - h / 2;
    if (x === r.left + r.width / 2 - w / 2 || (x < r.right && x + w > r.left)) y = r.top - h - 12 > pad ? r.top - h - 12 : r.bottom + 12;
    y = Math.min(innerHeight - h - pad, Math.max(pad, y));
    z.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
  function hide() { z.classList.remove('on'); curId = null; anchor = null; }
  const target = e => e.target.closest && e.target.closest('[data-cid]');
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const t = target(e); if (t !== anchor) t ? show(t) : hide(); });
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') last = [e.clientX, e.clientY]; }, { passive: true });
  document.addEventListener('pointerleave', hide);
  // after a redraw the card under the mouse is a new element: re-point the preview at it
  new MutationObserver(() => {
    // A server update replaces the entire hand, including the original touch target.
    if (press && !press.card.isConnected) { finish(true); return; }
    if (!curId || !last || press) return;
    const el = document.elementFromPoint(last[0], last[1]), t = el && el.closest('[data-cid]');
    t ? show(t) : hide();
  }).observe(document.getElementById('app'), { childList: true });
  // A quick tap still plays. Slide along either row or pause to inspect.
  function finish(cancelled = false) {
    if (press) {
      clearTimeout(press.timer);
      suppressTap = cancelled || press.preview;
      press.card.classList.remove('inspecting');
      press = null;
    }
    hide();
  }
  function inspect(card) {
    if (!card.isConnected) return finish(true);
    clearTimeout(press.timer);
    press.card.classList.remove('inspecting');
    press.card = card;
    press.preview = true;
    card.classList.add('inspecting');
    show(card);
    if (press.hand) {
      // Keep the enlarged card still and above both rows as the finger moves.
      const top = press.hand.getBoundingClientRect().top;
      z.style.transform = 'translate(' + Math.round((innerWidth - z.offsetWidth) / 2) +
        'px,' + Math.max(6, Math.round(top - z.offsetHeight - 6)) + 'px)';
    }
  }
  document.addEventListener('pointerdown', e => {
    if (press) { finish(true); return; }
    suppressTap = false;
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    last = null;
    const card = target(e);
    if (!card) return;
    press = { id: e.pointerId, card, hand: card.closest('.t-held'), x: e.clientX, y: e.clientY,
      timer: setTimeout(() => inspect(card), 240), preview: false };
  }, true);
  document.addEventListener('pointermove', e => {
    if (!press || press.id !== e.pointerId) return;
    const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
    if (!press.preview && Math.max(dx, dy) < 8) return;
    if (!press.hand || (!press.preview && dy > dx)) return finish(true);
    const card = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cid]');
    if (card && press.hand.contains(card) && (!press.preview || card !== press.card)) inspect(card);
    else if (!card || !press.hand.contains(card)) finish(true);
  }, true);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    document.addEventListener(type, e => {
      if (press && press.id === e.pointerId) finish(type !== 'pointerup');
    }, true);
  }
  for (const type of ['blur', 'pagehide', 'resize']) window.addEventListener(type, () => finish(true));
  document.addEventListener('visibilitychange', () => finish(true));
  document.addEventListener('click', e => {
    if (!suppressTap || !e.detail) return;
    suppressTap = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  document.addEventListener('contextmenu', e => { if (target(e)) e.preventDefault(); });
  addEventListener('scroll', () => anchor && place(), true);
})();

// Invite handoff. Keep a paused bot room separate from the active room, including
// its sealed recovery snapshot so that restarting the game server is harmless.
function resumeParked(parked) {
  const current=S.get('dr_session');
  if(current && current.code!==parked.session.code){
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
