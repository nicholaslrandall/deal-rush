// A finished game stays finished: restarts never replay or re-report it, idle tables stop, dead games aren't offered, and the next game waits for everyone.
// Run: node test/endgame.test.js
const assert = require('node:assert/strict'), { spawn } = require('node:child_process'), crypto = require('node:crypto'), http = require('node:http'), path = require('node:path'), zlib = require('node:zlib'), WebSocket = require('ws');
const { Game, buildDeck } = require('../game');
const PORT = 3193, HUB = 3192, wait = ms => new Promise(r => setTimeout(r, ms)), MIN = 60000, reports = [];
let child;
const hub = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { reports.push(JSON.parse(b)); r.end('{}'); }); }).listen(HUB);
const boot = () => new Promise(r => { child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, NEXUS_URL: `http://localhost:${HUB}`, NEXUS_KEY: 'k', SNAP_KEY: 'mine', TEST_FAST_BOTS: '1', RENDER: '' }, stdio: ['ignore', 'pipe', 'inherit'] }); child.stdout.once('data', () => r()); });
const stop = () => new Promise(r => { child.once('exit', r); child.kill(); });
const ticket = uid => { const p = Buffer.from(JSON.stringify({ game: 'deal-rush', uid, name: uid, nx: 'n', exp: Date.now() + 9e6 })).toString('base64url'); return p + '.' + crypto.createHmac('sha256', 'k').update('seat.' + p).digest('base64url'); };
const open = uid => new Promise(ok => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); ws.got = []; ws.access = ticket(uid); ws.on('message', d => ws.got.push(JSON.parse(d))); ws.on('open', () => ok(ws)); });
const say = async (ws, m) => { const n = ws.got.length; ws.send(JSON.stringify({ access: ws.access, ...m })); for (let i = 0; i < 200 && ws.got.length === n; i++) await wait(20); await wait(60); return ws.got.at(-1); }; // waits for the answer, however busy the computer is
const state = ws => ws.got.filter(m => m.t === 'state').at(-1);
const KEY = crypto.createHash('sha256').update('mine').digest();
// a sealed table where player A is one card away from winning
function table(code, people, { age = 0, timer = 0, gid = 'gid' + code, more = {} } = {}) {
  const members = people.map((n, i) => ({ id: n, name: n, uid: n, token: 'tok' + n, nx: 'n', bot: false })), g = new Game(members), d = buildDeck(), a = g.players[0];
  a.sets = {}; for (const c of ['brown', 'utility', 'darkblue']) for (const x of d.filter(x => x.type === 'prop' && x.colors[0] === c)) g.place(a, x, c);
  const last = a.sets.darkblue.cards.pop(); a.hand = [last]; g.turn = 0; g.phase = 'play'; g.playsLeft = 3; if (gid) g.gid = gid;
  const at = Date.now() - age, data = { v: 1, code, host: people[0], settings: { timer, speed: 'normal' }, wins: {}, games: 0, members, game: JSON.parse(JSON.stringify(g)), at, actAt: at, ...more };
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv), body = Buffer.concat([c.update(zlib.deflateSync(JSON.stringify(data))), c.final()]);
  return { snap: Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'), win: { t: 'act', move: { type: 'prop', card: last.id } } };
}
setTimeout(() => { console.error('timed out'); child && child.kill(); process.exit(1); }, 50000).unref();

(async () => {
  await boot();
  // win, then restart the server three times: one report, still on the end screen
  let t = table('AAAA', ['A', 'B']), a = await open('A'), b = await open('B');
  await say(a, { t: 'restore', snap: t.snap, token: 'tokA' }); await say(b, { t: 'join', code: 'AAAA', token: 'tokB' });
  await say(a, t.win); assert.equal(state(a).game.winner, 'A');
  let snap = state(a).snap; assert.ok(snap, 'finished games are saved as finished');
  for (let i = 0; i < 2; i++) {
    await stop(); await boot(); a = await open('A'); b = await open('B');
    await say(a, { t: 'restore', snap, token: 'tokA' }); assert.equal(state(a).game.winner, 'A'); assert.equal(state(a).room.wins.A, 1); snap = state(a).snap;
  }
  await wait(100); assert.equal(reports.length, 1, 'one game, one report');
  // the side cards are passed to switches every game, also after a restart
  const p = table('PPPP', ['A', 'B'], { more: { settings: { timer: 0, speed: 'normal', pass: true }, passTo: 'left' } });
  await say(a, { t: 'restore', snap: p.snap, token: 'tokA' }); await say(a, p.win); const won = state(a).snap; reports.pop();
  await stop(); await boot(); a = await open('A'); b = await open('B'); await say(a, { t: 'restore', snap: won, token: 'tokA' }); await say(b, { t: 'join', code: 'PPPP', token: 'tokB' });
  await say(a, { t: 'ready' }); await say(b, { t: 'ready' }); assert.equal(state(a).game.phase, 'pass'); assert.equal(state(a).game.passTo, 'right');
  // even an old save of the same game reports under the same id, which the hub ignores
  await stop(); await boot(); a = await open('A'); b = await open('B');
  await say(a, { t: 'restore', snap: t.snap, token: 'tokA' }); await say(a, t.win); await wait(100);
  assert.equal(reports.length, 2); assert.equal(reports[0].matchId, reports[1].matchId);

  // ready up: starts only when both are ready, and can be taken back
  await say(b, { t: 'join', code: 'AAAA' }); assert.equal(b.got.filter(m => m.t === 'joined').at(-1).id, 'B', 'an invite link gives you your own seat back');
  await say(a, { t: 'ready' }); assert.deepEqual(state(b).room.ready, ['A']); await say(a, { t: 'ready' }); assert.deepEqual(state(b).room.ready, []);
  await say(a, { t: 'ready' }); assert.equal(state(a).game.winner, 'A'); await say(b, { t: 'ready' });
  assert.equal(state(a).game.winner, null, 'next game started'); assert.deepEqual(state(a).room.ready, []);

  // start without someone; someone who left doesn't come back as a bot
  t = table('BBBB', ['A', 'B', 'C', 'D']); const s = await Promise.all(['A', 'B', 'C', 'D'].map(open));
  await say(s[0], { t: 'restore', snap: t.snap, token: 'tokA' }); for (const [i, n] of [[1, 'B'], [2, 'C'], [3, 'D']]) await say(s[i], { t: 'join', code: 'BBBB', token: 'tok' + n });
  await say(s[3], { t: 'leave', code: 'BBBB', token: 'tokD' }); await say(s[0], t.win); assert.equal(state(s[0]).game.winner, 'A');
  await say(s[0], { t: 'ready' }); assert.equal((await say(s[0], { t: 'startReady' })).msg, 'Need at least 2 players');
  await say(s[1], { t: 'ready' }); assert.equal(state(s[0]).game.winner, 'A', 'still waiting for C, not for D');
  await say(s[0], { t: 'startReady' }); assert.deepEqual(state(s[0]).game.players.map(p => p.id), ['A', 'B']); assert.equal(s[2].got.at(-1).fatal, true);

  // is a saved game still going?
  const check = async (o, code = 'ZZZZ') => (await say(a, { t: 'check', code, token: 'tokA', snap: o && o.snap })).alive;
  assert.equal(await check(null, 'BBBB'), true); assert.equal(await check(null, 'QQQQ'), false); assert.equal(await check(table('ZZZZ', ['A', 'B'])), true);
  assert.equal(await check(table('ZZZZ', ['A', 'B'], { age: 16 * MIN })), false, 'friends moved on');
  assert.equal(await check(table('ZZZZ', ['A', 'B'], { age: 60 * MIN, more: { paused: { by: 'B' } } })), true, 'someone paused it');
  const seat = o => ({ id: 'B', name: 'B', uid: 'B', token: null, bot: true, ...o }), me = { id: 'A', name: 'A', uid: 'A', token: 'tokA', bot: false };
  assert.equal(await check(table('ZZZZ', ['A', 'B'], { age: 60 * MIN, more: { members: [me, seat({ left: true })] } })), false, 'friends left, bots cover');
  assert.equal(await check(table('ZZZZ', ['A', 'B'], { age: 600 * MIN, more: { members: [me, seat({})] } })), true, 'your own bot game keeps for a day');
  // saves from the old version can be from just before the win: never offered, never replayed
  const old = table('ZZZZ', ['A', 'B'], { gid: null }); assert.equal(await check(old), false);
  assert.equal((await say(a, { t: 'restore', snap: old.snap, token: 'tokA' })).fatal, true);
 assert.equal(await check({ snap }, 'AAAA'), true, 'the room itself beats an old save');
  const over = table('ZZZZ', ['A', 'B'], { more: { game: { phase: 'over' } } }); assert.equal(await check(over), false, 'finished');

  // back after a long gap: paused until someone presses Resume. After a quick restart: straight on.
  a = await open('A'); await say(a, { t: 'restore', snap: table('CCCC', ['A', 'B'], { age: 5 * MIN }).snap, token: 'tokA' }); assert.ok(state(a).room.paused);
  await say(a, { t: 'resume' }); assert.equal(state(a).room.paused, null);
  a = await open('A'); await say(a, { t: 'restore', snap: table('DDDD', ['A', 'B'], { age: MIN, timer: 1 }).snap, token: 'tokA' }); assert.equal(state(a).room.paused, null);
  await wait(7500); assert.ok(state(a).room.paused, 'a table nobody touches stops by itself'); assert.ok(state(a).game.turnNo <= 6);
  await stop(); hub.close(); console.log('end of game test passed'); process.exit(0);
})().catch(e => { console.error(e); child && child.kill(); process.exit(1); });
