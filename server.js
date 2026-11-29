const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Game } = require('./game');
const { botMove, choosePay } = require('./bot');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  let f = decodeURIComponent(req.url.split('?')[0]); if (f === '/') f = '/index.html';
  const fp = path.join(PUB, path.normalize(f));
  if (!fp.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const rooms = new Map();
const BOT_NAMES = ['Ava', 'Max', 'Leo', 'Zoe', 'Kit', 'Rex'];
const id = () => crypto.randomBytes(6).toString('hex');
function newCode() { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join(''); } while (rooms.has(c)); return c; }
function addBot(room) {
  const used = new Set(room.members.map(m => m.name));
  const name = 'Bot ' + (BOT_NAMES.find(n => !used.has('Bot ' + n)) || room.members.length);
  room.members.push({ id: id(), name, bot: true });
}
function roomInfo(room) { return { code: room.code, host: room.host, members: room.members.map(m => ({ id: m.id, name: m.name, bot: m.bot, online: m.bot || !!(m.ws && m.ws.readyState === 1) })) }; }
function broadcast(room) {
  const info = roomInfo(room);
  for (const m of room.members) if (!m.bot && m.ws && m.ws.readyState === 1)
    m.ws.send(JSON.stringify({ t: 'state', room: info, game: room.game ? room.game.view(m.id) : null }));
  scheduleBots(room);
}
function scheduleBots(room) {
  const g = room.game; if (!g || room.timer || g.phase === 'over') return;
  const who = room.members.find(m => m.id === g.needs());
  if (!who || !who.bot) return;
  room.timer = setTimeout(() => {
    room.timer = null;
    if (room.game !== g || g.phase === 'over') return;
    try {
      const m = botMove(g, who.id);
      let err = g.act(who.id, m);
      if (err) {
        const pd = g.pending;
        const fb = pd ? (pd.stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(who.id), pd.amount) } : { type: 'respond', nope: false })
          : g.phase === 'discard' ? { type: 'discard', cards: g.P(who.id).hand.slice(0, g.P(who.id).hand.length - 7).map(c => c.id) } : { type: 'end' };
        err = g.act(who.id, fb);
        if (err) console.error('bot stuck', err, m);
      }
    } catch (e) { console.error(e); }
    broadcast(room);
  }, 1000 + Math.random() * 500);
}
function startGame(room) { room.game = new Game(room.members.map(m => ({ id: m.id, name: m.name, bot: m.bot }))); }

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', ws => {
  let room = null, me = null;
  const err = (msg, fatal) => ws.send(JSON.stringify({ t: 'error', msg, fatal }));
  const joined = () => ws.send(JSON.stringify({ t: 'joined', code: room.code, token: me.token, id: me.id }));
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const name = String(m.name || 'Player').slice(0, 16).trim() || 'Player';
    if (m.t === 'create') {
      room = { code: newCode(), members: [], game: null, timer: null };
      me = { id: id(), token: id() + id(), name, ws }; room.host = me.id; room.members.push(me);
      for (let i = 0; i < Math.min(4, Math.max(0, m.bots | 0)); i++) addBot(room);
      rooms.set(room.code, room); joined();
      if (m.start && room.members.length >= 2) startGame(room);
      return broadcast(room);
    }
    if (m.t === 'join') {
      const r = rooms.get(String(m.code || '').toUpperCase()); if (!r) return err('Room not found', true);
      const back = m.token && r.members.find(x => x.token === m.token);
      if (back) { room = r; me = back; me.ws = ws; joined(); return broadcast(room); }
      if (r.game && r.game.phase !== 'over') return err('That game already started', true);
      if (r.members.length >= 5) return err('Room is full (5 max)', true);
      room = r; me = { id: id(), token: id() + id(), name, ws }; room.members.push(me); joined();
      return broadcast(room);
    }
    if (!room || !me) return;
    const host = room.host === me.id, lobby = !room.game;
    if (m.t === 'addBot' && host && lobby && room.members.length < 5) { addBot(room); return broadcast(room); }
    if (m.t === 'removeBot' && host && lobby) { const i = room.members.map(x => x.bot).lastIndexOf(true); if (i >= 0) room.members.splice(i, 1); return broadcast(room); }
    if (m.t === 'kick' && host && lobby) { room.members = room.members.filter(x => x.id !== m.id || x.id === me.id); return broadcast(room); }
    if (m.t === 'start' && host && lobby) { if (room.members.length < 2) return err('Need at least 2 players'); startGame(room); return broadcast(room); }
    if (m.t === 'rematch' && host && room.game && room.game.phase === 'over') { startGame(room); return broadcast(room); }
    if (m.t === 'lobby' && host && room.game && room.game.phase === 'over') { room.game = null; return broadcast(room); }
    if (m.t === 'act' && room.game) { const e = room.game.act(me.id, m.move); if (e) err(e); return broadcast(room); }
  });
  ws.on('close', () => { if (room) broadcast(room); });
});
setInterval(() => { // clean up empty rooms
  for (const [c, r] of rooms) if (!r.members.some(m => !m.bot && m.ws && m.ws.readyState === 1)) { r.idle = (r.idle || 0) + 1; if (r.idle > 30) rooms.delete(c); } else r.idle = 0;
}, 60000);

server.listen(PORT, () => console.log(`Deal Rush running on http://localhost:${PORT}`));
