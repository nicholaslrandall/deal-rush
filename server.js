const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { WebSocketServer } = require('ws');
const { Game, PASS } = require('./game');
const { botMove, choosePay, LEVELS } = require('./bot');
const { expectedWins } = require('./luck'), { luckyWins, story, moments, PARTS } = require('./odds');

const PORT = process.env.PORT || 3000;
const IS_PROD = !!process.env.RENDER || process.env.NODE_ENV === 'production';
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.json': 'application/json' };

const ENGINE_SRC = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
const ENGINE_JS = `window.DR_ENGINE=(function(module){${ENGINE_SRC}\nreturn module.exports})({exports:{}});`; // the rules engine, for the offline "Learn to play" tutorial
const sameTag = (req, tag) => (req.headers['if-none-match'] || '').replace(/^W\//, '') === tag;
const texts = new Map(); // code and styles, kept gzipped until the file changes
function packed(key, stamp, body) {
  let t = texts.get(key);
  if (!t || t.stamp !== stamp) texts.set(key, t = { stamp, body, gz: zlib.gzipSync(body, { level: 9 }), tag: '"' + crypto.createHash('sha1').update(body).digest('base64url') + '"' });
  return t;
}
function sendText(req, res, type, t) {
  const head = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: t.tag, Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff' };
  if (sameTag(req, t.tag)) { res.writeHead(304, head); return res.end(); }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, gz ? { ...head, 'Content-Encoding': 'gzip' } : head);
  res.end(gz ? t.gz : t.body);
}
function serve(req, res) {
  let f; try { f = decodeURIComponent(req.url.split('?')[0]); } catch { f = '\0'; }
  if (f.includes('\0')) { res.writeHead(400); return res.end('Bad request'); }
  if (f === '/') f = '/index.html';
  if (f === '/healthz') { // the hub pings this to wake the server before anyone clicks Play
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    return res.end('{"ok":true}');
  }
  if (f === '/engine.js') return sendText(req, res, 'text/javascript', packed(f, 0, ENGINE_JS));
  const fp = path.join(PUB, path.normalize(f)), ext = path.extname(fp), type = TYPES[ext] || 'application/octet-stream';
  if (!fp.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(fp, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
    if (!/^(image\/(png|webp)|application\/octet-stream)$/.test(type)) return fs.readFile(fp, (e, data) => {
      if (e) { res.writeHead(404); return res.end('Not found'); }
      sendText(req, res, type, packed(fp, st.mtimeMs, data));
    });
    // Art is only cached for good when its address carries a version (?v=N): bump N in decks.js / the theme CSS when a picture changes.
    const tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    const head = { 'Content-Type': type, ETag: tag, 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': !IS_PROD ? 'no-cache' : /[?&]v=\d/.test(req.url) ? 'public, max-age=31536000, immutable' : 'public, max-age=86400' };
    if (sameTag(req, tag)) { res.writeHead(304, head); return res.end(); }
    res.writeHead(200, { ...head, 'Content-Length': st.size });
    fs.createReadStream(fp).on('error', () => res.destroy()).pipe(res);
  });
}
const server = http.createServer((req, res) => {
  try { serve(req, res); } // one bad request must never take the tables down
  catch (e) { console.error('request failed', e.message); if (!res.headersSent) res.writeHead(500); res.end(); }
});

const rooms = new Map();

// ---- survive restarts/deploys: every update hands players a sealed (encrypted) snapshot of the room;
// after a restart, the first player to reconnect hands it back and the game carries on.
// Names are vetted on Nick's Nexus (the hub); the game only trims them.
const cleanName = s => String(s || 'Player').replace(/[\u0000-\u001f]/g, '').slice(0, 16).trim() || 'Player';

// ---------- Nick's Nexus: player cards + result reporting ----------
// NEXUS_URL (e.g. https://nicks-nexus.vercel.app) and NEXUS_KEY (same value as NEXUS_KEY_DEAL_RUSH on the nexus).
const NEXUS_URL = (process.env.NEXUS_URL || '').replace(/\/$/, ''), NEXUS_KEY = process.env.NEXUS_KEY || '';
function cleanCard(c) {
  if (!c || typeof c !== 'object' || !NEXUS_URL) return null;
  const avatar = String(c.avatar || '');
  if (!avatar.startsWith(NEXUS_URL + '/') || avatar.length > 300) return null;
  return { name: cleanName(c.name), level: Math.max(1, Math.min(999, parseInt(c.level, 10) || 1)), avatar };
}
const cleanNx = t => typeof t === 'string' && t.length < 600 ? t : null;
function reportResult(room, g) {
  if (!NEXUS_URL || !NEXUS_KEY) return;
  const worth = p => g.completeColors(p).length * 1e4 + g.payable(p).reduce((a, c) => a + (c.value || 0), 0);
  const forfeited = new Set(room.members.filter(m=>m.left && m.forfeit).map(m=>m.id));
  const ranked = g.players.slice().sort((a, b) => Number(forfeited.has(a.id))-Number(forfeited.has(b.id)) || (b.id === g.winner) - (a.id === g.winner) || worth(b) - worth(a));
  const players = ranked.map((p, i) => {
    const m = room.members.find(x => x.id === p.id) || {};
    const bot = !forfeited.has(p.id) && (!!(m.bot && !m.auto) || (!m.id && p.bot));
    return { name: p.name, place: forfeited.has(p.id) ? ranked.length : i + 1, forfeit: forfeited.has(p.id), bot, diff: bot ? m.diff || "normal" : undefined, nx: bot ? undefined : m.nx || undefined, score: g.completeColors(p).length };
  });
  // kept with the match so luck can be totalled or re-tuned later: wins from luck, card numbers, (v2) win chance after every draw, the parts of luck and play (see PARTS), and the biggest moments, in the same order as `players`
  const luck = g.luck ? { x: ranked.map(p => +g.luck[p.id].toFixed(3)), dealt: ranked.map(p => p.dealt.map(c => c.slice(1)).join(' ')),
    ...(g.odds && { v: g.odds.v || 2, run: ranked.map(p => g.odds.run.map(o => o[g.players.indexOf(p)]).join(' ')) }),
    ...(moments(g).length && { parts: ranked.map(p => PARTS.map(k => Math.round(g.odds.parts[k][g.players.indexOf(p)] * 100)).join(' ')), moments: moments(g).map(m => [m.t, ranked.indexOf(g.players[m.by]), m.how, m.c.map(c => c.slice(1)).join('+'), ...ranked.map(p => Math.round(m.d[g.players.indexOf(p)]))].join(' ')) }) } : undefined;
  const body = JSON.stringify({ game: 'deal-rush', matchId: `${room.code}-${room.games}-${g.gid || 'old'}`, players, meta: { bots: players.filter(p=>p.bot).map(p=>p.diff), room: room.code, turns: g.turnNo || 0, luck } });
  fetch(NEXUS_URL + '/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + NEXUS_KEY }, body, signal: AbortSignal.timeout(8000) })
    .then(r => { if (!r.ok) console.error('nexus report failed', r.status); })
    .catch(e => console.error('nexus report failed', e.message));
}
// The key is secret: SNAP_KEY if set, else derived from NEXUS_KEY (always set on the live server, or nobody could join).
// With neither, a random key: snapshots then only work until the server restarts.
if (!process.env.SNAP_KEY && !NEXUS_KEY) console.warn('No SNAP_KEY or NEXUS_KEY set: saved games will not survive a restart.');
const SNAP_KEY = process.env.SNAP_KEY ? crypto.createHash('sha256').update(process.env.SNAP_KEY).digest()
  : NEXUS_KEY ? crypto.createHmac('sha256', NEXUS_KEY).update('deal-rush-snapshot').digest() : crypto.randomBytes(32);
function seal(room) {
  const g = room.game, plainGame = g ? JSON.parse(JSON.stringify(g)) : null;
  const data = { v: 1, code: room.code, host: room.host, settings: room.settings, wins: room.wins, games: room.games, luck: room.luck, passTo: room.passTo, chat: (room.chat || []).slice(-60),
    paused: room.paused || null, ready: room.ready || {}, actAt: room.actAt || 0, members: room.members.map(({ ws, ...m }) => m), game: plainGame, at: Date.now() };
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', SNAP_KEY, iv);
  const body = Buffer.concat([c.update(zlib.deflateSync(JSON.stringify(data))), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function unseal(str) {
  try {
    const b = Buffer.from(String(str), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', SNAP_KEY, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(zlib.inflateSync(Buffer.concat([d.update(b.subarray(28)), d.final()])));
  } catch { return null; }
}
// Is a saved game still worth offering? A bot game you started: for a day. A table with friends: 15 minutes after the last
// move anyone made (2 hours if someone paused it), also when they all left and bots cover for them.
const MIN = 60000;
function alive(r) {
  if (!r.game || r.game.phase === 'over' || !r.game.gid) return false; // no gid: saved by the old version, which kept games from just before their last move
  const solo = humans(r).length < 2 && !r.members.some(m => m.left);
  return Date.now() - (r.actAt || r.at || 0) < (solo ? 1440 : r.paused && r.paused.by ? 120 : 15) * MIN;
}
function restoreRoom(data) {
  const room = { code: data.code, host: data.host, settings: data.settings || { timer: 60, speed: 'normal' }, wins: data.wins || {}, games: data.games || 0, luck: data.luck || {}, passTo: data.passTo,
    chat: data.chat || [], paused: data.paused || null, ready: data.ready || {}, actAt: data.actAt || data.at, members: data.members.map(m => ({ ...m, ws: null })), timer: null, game: null };
  if (data.game) { room.game = Object.assign(Object.create(Game.prototype), data.game); }
  if (room.paused) room.paused.left = room.paused.left || null;
  // a quick restart carries straight on; after a longer gap the table waits for someone to press Resume
  else if (room.game && room.game.phase !== 'over' && Date.now() - data.at > 3 * MIN) room.paused = { by: '', left: 0 };
  rooms.set(room.code, room);
  if (room.game) room.game.say('🔄 Server updated — game restored', 'big');
  return room;
}
const BOT_NAMES = ['Ava', 'Max', 'Leo', 'Zoe', 'Kit', 'Rex'];
const id = () => crypto.randomBytes(6).toString('hex');
function newCode() { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join(''); } while (rooms.has(c)); return c; }
const level = d => LEVELS.includes(d) ? d : null;
function addBot(room, diff) {
  const used = new Set(room.members.map(m => m.name));
  const name = 'Bot ' + (BOT_NAMES.find(n => !used.has('Bot ' + n)) || room.members.length);
  room.members.push({ id: id(), name, bot: true, diff: level(diff) || room.settings.diff || 'normal' });
}
const SPEED = process.env.TEST_FAST_BOTS ? { relaxed: 5, normal: 5, fast: 5 } : { relaxed: 2600, normal: 1800, fast: 1000 }; // TEST_FAST_BOTS: for test/nexus.test.js
const online = m => !!(m.ws && m.ws.readyState === 1);
function hostOffline(room) { const h = room.members.find(m => m.id === room.host); return !h || !online(h); }
function roomInfo(room) { return { code: room.code, host: room.host, hostOffline: hostOffline(room), settings: room.settings, paused: room.paused || null, ready: Object.keys(room.ready || {}), wins: room.wins || {}, games: room.games || 0, luck: room.luck || {}, deal: (room.game && room.game.luck) || null, story: room.game ? story(room.game) : null, chat: (room.chat || []).slice(-60), members: room.members.map(m => ({ id: m.id, name: m.name, bot: m.bot, auto: !!m.auto, left: !!m.left, diff: m.bot && !m.auto ? m.diff || 'normal' : undefined, card: m.card || null, online: m.auto ? online(m) : (m.bot || online(m)) })) }; }
// Luck score: add up each player's wins (w) and the wins their cards were worth (x). Only worked out once a game is over, so it can't give hands away.
function countLuck(room, g) {
  g.luck = g.odds ? luckyWins(g) : expectedWins(g); if (!g.luck) return;
  room.luck = room.luck || {};
  for (const p of g.players) { const t = room.luck[p.id] || (room.luck[p.id] = { w: 0, x: 0, n: 0 }); t.n++; t.x += g.luck[p.id]; if (p.id === g.winner) t.w++; }
}
function broadcast(room) {
  const g = room.game;
  if (g && g.phase === 'over' && !g.counted && g.winner) { g.counted = true; room.wins = room.wins || {}; room.wins[g.winner] = (room.wins[g.winner] || 0) + 1; room.games = (room.games || 0) + 1; room.paused = null; countLuck(room, g); reportResult(room, g); }
  if (room.paused) { clearTimeout(room.timer); room.timer = null; clearTimeout(room.clock); room.clock = null; room.deadline = null; }
  else armClock(room);
  armHold(room);
  const info = roomInfo(room), now = Date.now(), snap = seal(room); // finished games and lobbies too: an older snapshot would bring a finished game back to life
  for (const m of room.members) if (m.ws && m.ws.readyState === 1)
    m.ws.send(JSON.stringify({ t: 'state', now, room: info, snap, game: room.game ? { ...room.game.view(m.id), deadline: room.deadline || null, answered: answered(room, m.id) } : null }));
  scheduleBots(room);
}
// Anything that could be Noped waits 3 to 5 seconds, whether or not that player holds a Nope!. Saying no early is kept secret until the wait is over;
// playing a Nope! goes straight away. room.holds: one entry per open question, { at: when it ends, no: they let it go }.
const HOLD = process.env.TEST_FAST_BOTS ? () => 40 : () => 3000 + Math.random() * 2000;
const holdKey = b => [b.uid, b.idx, b.responder, b.blocked].join(':'), silent = (room, g, b) => !g.hasNope(g.P(b.responder)) || (room.holds[holdKey(b)] || {}).no;
function armHold(room) {
  const g = room.game, old = room.holds || {}, now = Date.now(); clearTimeout(room.holdTimer); room.holds = {};
  if (!g || !g.hold || g.phase === 'over' || room.paused) return;
  const asks = g.open().filter(b => b.stage === 'respond');
  for (const b of asks) room.holds[holdKey(b)] = old[holdKey(b)] || { at: now + HOLD(), no: false };
  const ends = asks.filter(b => silent(room, g, b)).map(b => room.holds[holdKey(b)].at);
  if (ends.length) room.holdTimer = setTimeout(() => {
    if (room.game !== g || room.paused) return;
    for (const b of g.open().filter(b => b.stage === 'respond' && silent(room, g, b) && room.holds[holdKey(b)] && room.holds[holdKey(b)].at <= Date.now())) g.letGo(b.uid);
    broadcast(room);
  }, Math.max(1, Math.min(...ends) - now + 2));
}
// "let it go" during the wait: remember it and say nothing to the table yet. Returns true if there was something to hold back.
function letItGo(room, pid) {
  const g = room.game, b = g.hold && g.pendingFor(pid), h = b && b.stage === 'respond' && (room.holds || {})[holdKey(b)];
  if (!h || Date.now() >= h.at) return false;
  h.no = true; return true;
}
const answered = (room, pid) => { const g = room.game, b = g.hold && g.pendingFor(pid); return !!(b && b.stage === 'respond' && silent(room, g, b)); }; // nothing left for this player to decide
function scheduleBots(room) {
  const g = room.game; if (!g || room.timer || g.phase === 'over' || room.paused) return;
  const who = room.members.find(m => m.bot && g.waiting().includes(m.id) && !answered(room, m.id));
  if (!who) return;
  room.timer = setTimeout(() => {
    room.timer = null;
    if (room.game !== g || g.phase === 'over') return;
    if (!g.waiting().includes(who.id) || answered(room, who.id)) return broadcast(room);
    try {
      const m = botMove(g, who.id, who.auto ? 'normal' : who.diff || 'normal'), before = g.lastPlay && g.lastPlay.seq;
      if (m.type === 'respond' && !m.nope && letItGo(room, who.id)) return broadcast(room);
      let err = g.act(who.id, m);
      botTalk(room, g, who, before);
      if (err) {
        const pd = g.pendingFor(who.id);
        const fb = g.phase === 'pass' ? { type: 'pass', cards: g.P(who.id).hand.slice(0, PASS).map(c => c.id) } : pd ? (pd.stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(who.id), pd.amount) } : { type: 'respond', nope: false })
          : g.phase === 'discard' ? { type: 'discard', cards: g.P(who.id).hand.slice(0, g.P(who.id).hand.length - 7).map(c => c.id) } : { type: 'end' };
        err = g.act(who.id, fb);
        if (err) console.error('bot stuck', err, m);
      }
    } catch (e) { console.error(e); }
    broadcast(room);
  }, ((SPEED[room.settings.speed] || 1800) + Math.random() * 400) / ((g.pending && g.pending.bills) || g.phase === 'pass' ? 3 : 1)); // whole-table bills and passing: bots don't hold people up
}
// Turn timer: each human decision (your turn, a Nope! choice, a payment, a discard) gets settings.timer seconds
function clearClock(room) { clearTimeout(room.clock); room.clock = null; room.clockKey = null; room.deadline = null; }
function armClock(room) {
  const g = room.game, secs = room.settings.timer | 0;
  if (!g || g.phase === 'over' || !secs) return clearClock(room);
  const who = room.members.find(m => !m.bot && g.waiting().includes(m.id));
  if (!who) return clearClock(room);
  // a whole-table charge has one clock for everybody; a Nope! starts it again so the other side gets time to answer
  const needs = who.id, pd = g.pending, key = g.phase === 'pass' ? 'pass' : pd && pd.bills ? [g.turnNo, pd.uid, pd.nopes || 0].join('|') : [g.turnNo, needs, g.phase, g.seq || 0, g.playsLeft, g.P(needs).hand.length, pd ? pd.uid + pd.stage + pd.idx + pd.responder : ''].join('|');
  if (key === room.clockKey) return;
  const ms = room.resumeMs || secs * 1000; room.resumeMs = null;
  clearTimeout(room.clock); room.clockKey = key; room.deadline = Date.now() + ms;
  room.clock = setTimeout(() => { try { timeout(room, g, who, key); } catch (e) { console.error(e); } }, ms + 300);
}
function timeout(room, g, who, key) {
  if (room.game !== g || room.clockKey !== key || g.phase === 'over' || room.paused) return;
  // the clock ran out twice for every player and nobody has touched the game: stop, instead of playing it out by itself
  room.missed = (room.missed || 0) + 1;
  if (room.missed > 2 * room.members.filter(m => !m.bot).length) { room.missed = 0; room.paused = { by: '', left: 0 }; g.say('⏸ Paused: nobody was playing', 'big'); return broadcast(room); }
  const pd = g.pending, p = g.P(who.id);
  if (pd && pd.bills) return timeoutTable(room, g);
  if (g.phase === 'pass') { // pick for everyone who hasn't
    for (const m of room.members.filter(x => !x.bot && g.waiting().includes(x.id))) { g.say(`⏱ ${m.name} ran out of time`, 'big'); g.act(m.id, botMove(g, m.id)); }
    room.clockKey = null; return broadcast(room);
  }
  g.say(`⏱ ${who.name} ran out of time`, 'big');
  if (pd && pd.stage === 'pay') g.act(who.id, { type: 'pay', cards: choosePay(g, p, pd.amount) });
  else if (pd) g.act(who.id, { type: 'respond', nope: false });
  else {
    if (g.phase === 'play') g.act(who.id, { type: 'end' });
    if (g.phase === 'discard' && g.cur === p) g.act(who.id, botMove(g, who.id));
  }
  room.clockKey = null; broadcast(room);
}
// time's up on a whole-table charge: settle for everyone who hasn't answered
function timeoutTable(room, g) {
  for (const m of room.members.filter(x => !x.bot && g.waiting().includes(x.id))) {
    if (g.phase === 'over' || !g.pendingFor(m.id)) continue;
    g.say(`⏱ ${m.name} ran out of time`, 'big');
    for (let b; g.phase !== 'over' && (b = g.pendingFor(m.id));)
      if (g.act(m.id, b.stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(m.id), b.amount) } : { type: 'respond', nope: false })) break;
  }
  room.clockKey = null; broadcast(room);
}
let chatId = 0;
function chat(room, who, text) { (room.chat = room.chat || []).push({ id: ++chatId, by: who.id, name: who.name, text, ts: Date.now() }); if (room.chat.length > 100) room.chat.shift(); }
const TAUNTS = {
  dealbreaker: ['Thanks for building that for me 😈', "That set looks better on my side.", 'Heist complete. 💰'],
  sly: ['Mine now 😏', 'Swiped!', "You weren't using that, right?"],
  forced: ['Fair trade. Mostly. 😇', 'Swapsies!'],
  debt: ['Pay up 💸', 'Debt collector has arrived.'],
  birthday: ['🎂 Where are my presents?'],
  nope: ['NOPE. 🙅', 'Not today.', 'Nice try.'],
};
function botTalk(room, g, who, before) {
  const lp = g.lastPlay; if (!lp || lp.seq === before || lp.by !== who.id) return;
  const lines = TAUNTS[lp.card.action]; if (lines && Math.random() < .45) chat(room, who, lines[Math.floor(Math.random() * lines.length)]);
}
// someone leaves for good: mid-game a bot takes their seat; a room with no humans left is closed
function removeMember(room, who) {
  who.ws = null; who.token = null;
  const g = room.game;
  if (g && g.phase !== 'over') { who.bot = true; who.auto = false; who.left = true; g.say(`🚪 ${who.name} left — a bot took their seat`, 'big'); }
  else room.members = room.members.filter(x => x !== who);
  if (room.host === who.id) { const h = room.members.find(x => !x.bot); if (h) room.host = h.id; }
  if (!room.members.some(x => !x.bot)) { clearTimeout(room.timer); room.timer = null; clearClock(room); room.game = null; rooms.delete(room.code); return; }
  room.paused = null; startIfReady(room); broadcast(room);
}
function startGame(room) { clearTimeout(room.timer); room.timer = null; clearClock(room); room.paused = null;
  room.members = room.members.filter(m => !m.left); room.ready = {}; room.missed = 0; room.actAt = Date.now(); // a bot that covered for someone who left goes too
  for (const m of room.members) if (m.auto) { m.bot = false; m.auto = false; }
  if (room.members.length < 2) { room.game = null; return; } // nobody left to play: back to the lobby
  if (room.settings.pass) room.passTo = room.passTo === 'left' ? 'right' : 'left'; // the side changes every game
  room.game = new Game(room.members.map(m => ({ id: m.id, name: m.name, bot: m.bot })), { pass: room.settings.pass && room.passTo, track: true, hold: true });
  room.game.gid = Date.now().toString(36); } // one id per game, so a game brought back by a restart can never be reported twice
// After a game everyone says they're ready, and the next one starts by itself once all of them have.
const humans = room => room.members.filter(m => !m.left && (!m.bot || m.auto));
function startIfReady(room) { if (room.game && room.game.phase === 'over' && humans(room).length && humans(room).every(m => room.ready && room.ready[m.id])) startGame(room); }

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 }); // the biggest real message is a room snapshot (about 10 KB)
const MAX_ROOMS = 3000;
wss.on('connection', ws => {
  let room = null, me = null;
  const err = (msg, fatal) => ws.send(JSON.stringify({ t: 'error', msg, fatal }));
  const joined = () => ws.send(JSON.stringify({ t: 'joined', code: room.code, token: me.token, id: me.id }));
  ws.on('error', () => ws.terminate()); // broken or oversized frame: drop this socket, not the server
  // Message budget: 40 at once, 10 a second after that. Opening or joining a table costs 8, so codes can't be guessed quickly.
  let budget = 40, last = Date.now();
  ws.on('message', raw => {
    const now = Date.now(); budget = Math.min(40, budget + (now - last) / 100); last = now;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    budget -= ['create', 'join', 'restore'].includes(m.t) ? 8 : 1;
    if (budget < -200) return ws.terminate();
    if (budget < 0) return;
    try { handle(m); } catch (e) { console.error('bad message', m.t, e.message); }
  });
  const handle = m => {
    const account = require('./admission')(m.access,'deal-rush') || (!NEXUS_KEY && !IS_PROD ? { uid: 'local', name: cleanName(m.name || 'Player'), nx: null } : null);
    if (['create','join','restore','leave','check'].includes(m.t) && !account) return err('Sign in again at Nick’s Nexus to play.');
    const card = cleanCard(m.card), nx = account?.nx, name = cleanName(account?.name);
    if(card)card.name=name;
    if (m.t === 'create') {
      if (rooms.size >= MAX_ROOMS) return err('The server is full. Try again in a few minutes.');
      room = { code: newCode(), members: [], game: null, timer: null, settings: { timer: 60, speed: 'normal', diff: level(m.diff) || 'normal' } };
      me = { id: id(), token: id() + id(), uid:account.uid, name, ws, nx, card }; room.host = me.id; room.members.push(me);
      for (let i = 0; i < Math.min(4, Math.max(0, m.bots | 0)); i++) addBot(room);
      rooms.set(room.code, room); joined();
      if (m.start && room.members.length >= 2) startGame(room);
      return broadcast(room);
    }
    if (m.t === 'join') {
      const r = rooms.get(String(m.code || '').toUpperCase()); if (!r) return err('Room not found', true);
      const back = (m.token && r.members.find(x => x.token === m.token)) || r.members.find(x => x.uid === account.uid && x.token && !x.left); // signed in is enough: an invite link gives you your own seat back
      if (back && back.uid !== account.uid) return err('This seat belongs to another account.',true);
      if (back) { room = r; me = back; me.ws = ws; if (nx) { me.nx = nx; me.card = card; } joined(); return broadcast(room); }
      if (r.game && r.game.phase !== 'over') return err('That game already started', true);
      if (r.members.length >= 5) return err('Room is full (5 max)', true);
      room = r; me = { id: id(), token: id() + id(), uid:account.uid, name, ws, nx, card }; room.members.push(me); joined();
      return broadcast(room);
    }
    if (m.t === 'restore') {
      const data = unseal(m.snap);
      if (!data || !data.members || !data.members.some(x => x.uid===account.uid && x.token && x.token === m.token)) return err('Room not found', true);
      if (!rooms.has(data.code) && data.game && data.game.phase !== 'over' && !data.game.gid) return err('That game is over', true); // an old save would play its ending again
      if (!rooms.has(data.code) && humans(data).length > 1 && Date.now() - data.at > 1440 * MIN) return err('Room not found', true);
      const r = rooms.get(data.code) || restoreRoom(data), back = r.members.find(x => x.token === m.token);
      if (!back||back.uid!==account.uid) return err('Room not found', true);
      room = r; me = back; me.ws = ws; joined(); return broadcast(room);
    }
    if (m.t === 'check') { // a page opening with a saved game asks whether it's still going, before offering it
      const r = rooms.get(String(m.code || '').toUpperCase()) || unseal(m.snap), mine = r && r.code === m.code && m.token && r.members.some(x => x.token === m.token && x.uid === account.uid);
      return ws.send(JSON.stringify({ t: 'check', code: m.code, alive: !!mine && alive(r) }));
    }
    if (m.t === 'leave') {
      const r = rooms.get(String(m.code || '').toUpperCase()), who = r && m.token && r.members.find(x => x.token === m.token);
      if (who && who.uid===account.uid) {
        who.forfeit = !!(r.game && r.game.phase !== 'over' && r.members.some(x=>x!==who&&(!x.bot||x.auto)));
        removeMember(r, who);
      }
      if (room === r) { room = null; me = null; }
      return ws.send(JSON.stringify({ t: 'left' }));
    }
    if (!room || !me || !room.members.includes(me)) return; // (removed by the host)
    const host = room.host === me.id || (hostOffline(room) && !me.bot), lobby = !room.game;
    if (host && room.host !== me.id && hostOffline(room)) room.host = me.id; // host left: next player takes over
    if (m.t === 'addBot' && host && lobby && room.members.length < 5) { addBot(room); return broadcast(room); }
    if (m.t === 'botDiff' && host && lobby && level(m.diff)) { const b = room.members.find(x => x.id === m.id && x.bot); if (b) b.diff = m.diff; return broadcast(room); }
    if (m.t === 'removeBot' && host && lobby) { const i = room.members.map(x => x.bot).lastIndexOf(true); if (i >= 0) room.members.splice(i, 1); return broadcast(room); }
    if (m.t === 'kick' && host && lobby) { const out = room.members.find(x => x.id === m.id && x.id !== me.id); if (out && online(out)) out.ws.send(JSON.stringify({ t: 'error', msg: 'The host removed you from the room', fatal: true })); room.members = room.members.filter(x => x.id !== m.id || x.id === me.id); return broadcast(room); }
    if (m.t === 'start' && host && lobby) { if (room.members.length < 2) return err('Need at least 2 players'); startGame(room); return broadcast(room); }
    if (m.t === 'ready' && room.game && room.game.phase === 'over') {
      room.ready = room.ready || {}; if (room.ready[me.id]) delete room.ready[me.id]; else room.ready[me.id] = true;
      startIfReady(room); return broadcast(room);
    }
    if (m.t === 'startReady' && host && room.game && room.game.phase === 'over') { // go without the people who aren't answering
      const out = humans(room).filter(x => !(room.ready || {})[x.id]);
      if (room.members.filter(x => !x.left).length - out.length < 2) return err('Need at least 2 players');
      for (const x of out) if (online(x)) x.ws.send(JSON.stringify({ t: 'error', msg: 'The next game started without you. Ask for a new invite when it ends.', fatal: true }));
      room.members = room.members.filter(x => !out.includes(x)); if (!room.members.some(x => x.id === room.host)) room.host = me.id;
      startGame(room); return broadcast(room);
    }
    if (m.t === 'rematch' && host && room.game) { startGame(room); if (room.game) room.game.say(`🔄 ${me.name} restarted the game`, 'big'); return broadcast(room); }
    if (m.t === 'settings' && host) {
      if ([0, 20, 30, 40, 60, 90].includes(m.timer)) room.settings.timer = m.timer;
      if (Object.hasOwn(SPEED, m.speed)) room.settings.speed = m.speed;
      if (typeof m.pass === 'boolean') room.settings.pass = m.pass; // from the next deal
      if (level(m.diff) && !room.game) { room.settings.diff = m.diff; for (const x of room.members) if (x.bot && !x.auto) x.diff = m.diff; }
      room.clockKey = null; return broadcast(room);
    }
    if (m.t === 'lobby' && host && room.game) { clearTimeout(room.timer); room.timer = null; clearClock(room); room.paused = null; room.game = null;
      room.members = room.members.filter(x => !x.left);
      for (const x of room.members) if (x.auto) { x.bot = false; x.auto = false; } return broadcast(room); }
    if (m.t === 'pause' && room.game && room.game.phase !== 'over' && !room.paused) {
      room.paused = { by: me.name, left: room.deadline ? Math.max(3000, room.deadline - Date.now()) : 0 };
      room.game.say(`⏸ ${me.name} paused the game`, 'big'); return broadcast(room);
    }
    if (m.t === 'resume' && room.paused) {
      room.resumeMs = room.paused.left || null; room.clockKey = null; room.paused = null; room.missed = 0; room.actAt = Date.now();
      room.game.say(`▶️ ${me.name} resumed the game`, 'big'); return broadcast(room);
    }
    if (m.t === 'autoplay' && room.game && host) { // a bot plays for someone who dropped out
      const t = room.members.find(x => x.id === m.id && !x.bot); if (!t) return;
      t.bot = true; t.auto = true; room.game.say(`🤖 A bot is now playing for ${t.name}`, 'big'); return broadcast(room);
    }
    if (m.t === 'reclaim' && me.auto) { me.bot = false; me.auto = false; room.game && room.game.say(`🙋 ${me.name} is back in control`, 'big'); clearTimeout(room.timer); room.timer = null; return broadcast(room); }
    if (m.t === 'resetScores' && host) { room.wins = {}; room.games = 0; room.luck = {}; return broadcast(room); }
    if (m.t === 'chat') { const text = String(m.text || '').trim().slice(0, 160); if (!text) return; chat(room, me, text); return broadcast(room); }
    if (m.t === 'act' && room.game) { if (room.paused) return err('Game is paused'); if (me.bot) return err('A bot is playing for you. Take back control first.'); const e = m.move && m.move.type === 'respond' && !m.move.nope && letItGo(room, me.id) ? null : room.game.act(me.id, m.move); if (e) err(e); else { room.missed = 0; room.actAt = Date.now(); } return broadcast(room); }
  };
  ws.on('close', () => { if (room) try { broadcast(room); } catch (e) { console.error(e); } });
});
setInterval(() => { // clean up empty rooms
  for (const [c, r] of rooms) if (!r.members.some(m => !m.bot && m.ws && m.ws.readyState === 1)) { r.idle = (r.idle || 0) + 1; if (r.idle > 30) rooms.delete(c); } else r.idle = 0;
}, 60000);

server.listen(PORT, () => console.log(`Deal Rush running on http://localhost:${PORT}`));
