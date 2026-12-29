// Nobody can tell who holds a Nope! from how long a play takes: anything that could be Noped waits 3 to 5 seconds either way.
// Run: node test/nope-wait.test.js   (about 9 seconds, it uses the real wait)
const assert = require('node:assert/strict'), { spawn } = require('node:child_process'), crypto = require('node:crypto'), path = require('node:path'), zlib = require('node:zlib'), WebSocket = require('ws');
const { Game, buildDeck } = require('../game');
const PORT = 3196, KEY = crypto.createHash('sha256').update('mine').digest(), wait = ms => new Promise(r => setTimeout(r, ms));
const env = { ...process.env, PORT, NEXUS_URL: 'http://localhost:9', NEXUS_KEY: 'k', SNAP_KEY: 'mine', RENDER: '' }; delete env.TEST_FAST_BOTS;
const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'ignore'] });
const quit = e => { srv.kill(); if (e) { console.error(e); process.exit(1); } console.log('nope wait test passed'); process.exit(0); };
setTimeout(() => quit('timed out'), 45000);
const ticket = uid => { const p = Buffer.from(JSON.stringify({ game: 'deal-rush', uid, name: uid, nx: 'n', exp: Date.now() + 9e6 })).toString('base64url'); return p + '.' + crypto.createHmac('sha256', 'k').update('seat.' + p).digest('base64url'); };
const deck = buildDeck(), nopes = deck.filter(c => c.action === 'nope'), cash = deck.filter(c => c.type === 'money' && c.value === 1), five = deck.filter(c => c.type === 'money' && c.value === 2), card = a => deck.find(c => c.action === a), street = deck.find(c => c.type === 'prop' && c.colors[0] === 'red');

// a table where A is about to play `play`; `hold` lists who has a Nope!
async function table(code, play, { hold = [], bots = [], n = 3 } = {}) {
  const names = ['A', 'B', 'C'].slice(0, n), members = names.map(x => ({ id: x, name: x, uid: bots.includes(x) ? undefined : code + x, token: bots.includes(x) ? undefined : 't' + x, nx: 'n', bot: bots.includes(x), diff: 'hard' }));
  const g = new Game(members, { track: true, hold: true }), sealed = () => { const at = Date.now(), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv), body = Buffer.concat([c.update(zlib.deflateSync(JSON.stringify({ v: 1, code, host: 'A', settings: { timer: 60, speed: 'normal' }, wins: {}, games: 0, members, game: g, at, actAt: at }))), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'); };
  g.turn = 0; g.phase = 'play'; g.playsLeft = 3; g.gid = code; g.players.forEach((p, i) => { p.sets = {}; p.bank = [five[i]]; p.hand = [cash[i], hold.includes(p.id) ? nopes[i] : cash[i + 3]]; }); g.players[0].hand.push(card(play)); g.place(g.players[1], street, 'red');
  const ws = {}; for (const x of names.filter(x => !bots.includes(x))) {
    ws[x] = new WebSocket(`ws://localhost:${PORT}/ws`); ws[x].on('message', d => { const m = JSON.parse(d); if (m.t === 'state') { ws[x].last = m.game; (ws[x].seen = ws[x].seen || []).push(m.game); } }); await new Promise(r => ws[x].on('open', r));
    ws[x].send(JSON.stringify(x === 'A' ? { t: 'restore', snap: sealed(), token: 'tA', access: ticket(code + x) } : { t: 'join', code, token: 't' + x, access: ticket(code + x) })); await wait(80);
  }
  const act = (x, move) => ws[x].send(JSON.stringify({ t: 'act', move })), see = x => ws[x].last;
  const settled = async (x, ok = v => !v.pending) => { const t = Date.now(); while (!ok(see(x))) { if (Date.now() - t > 9000) throw Error(code + ' never settled'); await wait(15); } return Date.now() - t; };
  act('A', { type: 'play', card: card(play).id, target: 'B', take: street.id }); await settled('A', v => v.pending); return { act, see, settled };
}
{ const g = new Game([{ id: 'a' }, { id: 'b' }], { hold: true }); g.cur.hand.push(card('passgo')); g.act(g.cur.id, { type: 'play', card: card('passgo').id }); assert.equal(g.pending, null, "Payday can't be Noped, so it never waits"); }
const inWait = ms => assert.ok(ms > 2700 && ms < 5500, `waited ${ms} ms`), took = v => v.players[0].sets.red ? 'taken' : 'kept';

srv.stdout.once('data', () => Promise.all([
  (async () => { // the same steal on someone without a Nope! and on someone who has one and lets it go at once
    const [no, yes] = await Promise.all([table('AAAA', 'sly'), table('BBBB', 'sly', { hold: ['B'] })]);
    assert.equal(no.see('B').answered, true); assert.equal(yes.see('B').answered, false);
    const times = Promise.all([no.settled('C'), yes.settled('C')]); yes.act('B', { type: 'respond', nope: false }); await wait(400);
    assert.equal(yes.see('B').answered, true); const outside = t => ['A', 'C'].map(x => { const { pending, needs, waiting, answered, players, log } = t.see(x); return JSON.stringify({ pending, needs, waiting, answered, n: players.map(p => p.handCount), log: log.slice(-1) }); });
    assert.deepEqual(outside(no), outside(yes), 'the rest of the table sees exactly the same thing');
    (await times).forEach(inWait); assert.equal(took(no.see('C')), 'taken'); assert.equal(took(yes.see('C')), 'taken');
  })(),
  (async () => { // a Nope! lands at once; the other side then gets the same wait, with or without one of their own
    const t = await table('CCCC', 'sly', { hold: ['B'] }); t.act('B', { type: 'respond', nope: true }); await wait(300);
    assert.equal(t.see('C').pending.responder, 'A'); assert.equal(t.see('A').answered, true); inWait(300 + await t.settled('C')); assert.equal(took(t.see('C')), 'kept');
  })(),
  (async () => { // changing your mind before the wait is over still works
    const t = await table('DDDD', 'sly', { hold: ['B'] }); t.act('B', { type: 'respond', nope: false }); await wait(300); t.act('B', { type: 'respond', nope: true }); await wait(300);
    assert.equal(t.see('C').pending.responder, 'A'); await t.settled('C'); assert.equal(took(t.see('C')), 'kept');
  })(),
  (async () => { // charging the whole table
    const t = await table('EEEE', 'birthday', { hold: ['B'] }); assert.deepEqual(t.see('A').waiting, ['B', 'C']); t.act('B', { type: 'respond', nope: false }); await wait(500);
    assert.deepEqual(t.see('A').waiting, ['B', 'C'], 'still looks open for both'); inWait(500 + await t.settled('B', v => v.waiting.length < 2 && v.pending.stage === 'pay')); await wait(50);
    assert.deepEqual(t.see('A').waiting, ['B'], 'C had one card, so it just went'); t.act('B', { type: 'pay', cards: [five[1].id] }); await t.settled('A'); assert.equal(t.see('A').players[0].bank.length, 3);
  })(),
  (async () => { const t = await table('FFFF', 'sly', { bots: ['B', 'C'] }); inWait(await t.settled('A')); assert.equal(took(t.see('A')), 'taken'); })(), // bots wait too
]).then(() => quit(), quit));
