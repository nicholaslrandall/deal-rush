// Nothing a stranger sends may take the server down or open a saved game: bad addresses, bad sockets, forged snapshots.
// Run: node test/server.test.js
const assert = require('node:assert/strict'), { spawn } = require('node:child_process'), crypto = require('node:crypto'), net = require('node:net'), path = require('node:path'), zlib = require('node:zlib'), WebSocket = require('ws');
const { Game } = require('../game');
const PORT = 3196, wait = ms => new Promise(r => setTimeout(r, ms));
let child;
const boot = env => new Promise(r => { child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, NEXUS_KEY: '', SNAP_KEY: '', RENDER: '', ...env }, stdio: ['ignore', 'pipe', 'ignore'] }); child.stdout.once('data', () => r()); });
const stop = () => new Promise(r => { child.once('exit', r); child.kill(); });
const raw = text => new Promise(r => { let out = ''; const c = net.connect(PORT, 'localhost', () => c.write(text)); c.on('data', d => out += d); c.on('error', () => r(out)); c.on('close', () => r(out)); });
const get = p => raw(`GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
const open = () => new Promise((ok, no) => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); ws.got = []; ws.on('message', d => ws.got.push(JSON.parse(d))); ws.on('error', no); ws.on('open', () => { ws.off('error', no); ws.on('error', () => {}); ok(ws); }); });
const say = async (ws, m) => { ws.send(typeof m === 'string' ? m : JSON.stringify(m)); await wait(40); };
setTimeout(() => { console.error('timed out'); child && child.kill(); process.exit(1); }, 30000).unref();

(async () => {
  await boot();
  // web addresses
  for (const p of ['/%', '/%00', '/%E0%A4%A']) assert.match(await get(p), /^HTTP\/1\.1 400/, p);
  for (const p of ['/../server.js', '/..%2fserver.js', '/%2e%2e/package.json', '/decks']) assert.match(await get(p), /^HTTP\/1\.1 (403|404)/, p);
  const page = await fetch(`http://localhost:${PORT}/app.js`); assert.equal(page.status, 200);
  assert.equal((await fetch(`http://localhost:${PORT}/app.js`, { headers: { 'If-None-Match': page.headers.get('etag') } })).status, 304);

  // sockets
  const create = { t: 'create', name: 'A', bots: 2, start: true };
  let ws = await open();
  for (const m of ['null', '7', '[]', '{', { t: 'join', code: { toString: 1 } }, create, { t: 'act', move: { type: 'pay', cards: 5 } }, { t: 'act', move: { type: 'move', color: '__proto__' } }, { t: 'act' }, { t: 'chat', text: { toString: 1 } }]) await say(ws, m);
  await say(ws, { t: 'settings', speed: 'constructor' });
  assert.equal(ws.got.filter(m => m.room).at(-1).room.settings.speed, 'normal');
  ws._socket.write(Buffer.from([0xff, 0xff, 0xff, 0xff])); await wait(80);
  ws = await open(); ws.send('x'.repeat(300 * 1024)); await wait(80); assert.notEqual(ws.readyState, 1, 'oversized message closes the socket');
  // guessing room codes runs out of budget
  ws = await open(); for (let i = 0; i < 60; i++) ws.send(JSON.stringify({ t: 'join', code: 'ZZZZ' })); await wait(150);
  assert.ok(ws.got.length <= 6, 'join attempts are limited, got ' + ws.got.length); ws.close();
  assert.match(await get('/healthz'), /"ok":true/, 'still up'); assert.equal(child.exitCode, null);
  await stop();

  // a snapshot sealed with a key anyone can read in this repo opens nothing
  const forge = key => {
    const data = { v: 1, code: 'HACK', host: 'h', members: [{ id: 'h', token: 't', uid: 'local', name: 'H' }], game: null };
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv), body = Buffer.concat([c.update(zlib.deflateSync(JSON.stringify(data))), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
  };
  const sha = s => crypto.createHash('sha256').update(s).digest();
  const restore = async key => { const s = await open(); await say(s, { t: 'restore', snap: forge(key), token: 't' }); s.close(); return s.got[0].t; };
  await boot();
  for (const guess of ['deal-rush-snapshot-key-v1', '', 'undefined']) assert.equal(await restore(sha(guess)), 'error');
  await stop();
  await boot({ SNAP_KEY: 'mine' }); assert.equal(await restore(sha('mine')), 'joined', 'the real key works'); await stop();

  // with hub accounts: the snapshot key comes from the hub key, and a player the host removed can't keep talking to the room
  await boot({ NEXUS_KEY: 'hubkey' });
  const ticket = uid => { const p = Buffer.from(JSON.stringify({ game: 'deal-rush', uid, name: uid, nx: 'n', exp: Date.now() + 60000 })).toString('base64url'); return p + '.' + crypto.createHmac('sha256', 'hubkey').update('seat.' + p).digest('base64url'); };
  const host = await open(), guest = await open(), room = () => host.got.filter(m => m.room).at(-1).room;
  await say(host, { t: 'create', bots: 0 }); assert.equal(host.got.at(-1).t, 'error', 'no ticket, no seat');
  await say(host, { t: 'create', access: ticket('Host'), bots: 0 });
  await say(guest, { t: 'join', code: room().code, access: ticket('Guest') });
  assert.equal(room().members.length, 2);
  await say(host, { t: 'kick', id: room().members[1].id });
  assert.equal(guest.got.at(-1).fatal, true, 'the removed player is told');
  await say(guest, { t: 'chat', text: 'still here' });
  assert.equal(room().members.length, 1); assert.equal(room().chat.length, 0);
  await stop();

  // rules engine: odd payments are refused, not thrown
  const g = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]), money = (id, value) => ({ id, type: 'money', value });
  g.turn = 0; g.players[1].hand = []; g.players[1].bank = [money('m1', 5), money('m2', 5)];
  g.players[0].hand = [{ id: 'd', type: 'action', action: 'debt', name: 'Collect', value: 3 }]; g.playsLeft = 3; g.phase = 'play';
  assert.equal(g.act('a', { type: 'play', card: 'd', target: 'b' }), null);
  for (const cards of [5, 'x', { a: 1 }, null, [null], [{}]]) assert.ok(g.act('b', { type: 'pay', cards }), 'refused');
  assert.equal(g.act('b', { type: 'pay', cards: ['m1'] }), null);
  console.log('server safety test passed'); process.exit(0);
})().catch(e => { console.error(e); child && child.kill(); process.exit(1); });
