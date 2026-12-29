// Charging the whole table: everyone answers at the same time, in any order.
const assert = require('assert');
const { Game } = require('../game');
let n = 0;
const money = v => ({ id: 'm' + n++, type: 'money', value: v, name: v + 'M' }), nope = () => ({ id: 'n' + n++, type: 'action', action: 'nope', value: 4, name: 'Nope!' });
const prop = (c, v = 1) => ({ id: 'q' + n++, type: 'prop', colors: [c], value: v, name: c });
// a is charging; b, c and d each hold the given hand and bank
function table({ a = [], b = [], c = [], d = [] } = {}, banks = {}) {
  const g = new Game(['a', 'b', 'c', 'd'].map(id => ({ id, name: id.toUpperCase() })));
  g.players.forEach(p => { p.hand = { a, b, c, d }[p.id].slice(); p.bank = (banks[p.id] || (p.id === 'a' ? [] : [5, 1, 1])).map(v => typeof v === 'number' ? money(v) : v); p.sets = {}; });
  g.turn = 0; g.phase = 'play'; g.playsLeft = 2;
  g.P('a').hand.push({ id: 'party', type: 'action', action: 'birthday', value: 2, name: 'Party' }, money(1));
  assert(!g.act('a', { type: 'play', card: 'party' })); return g;
}
const pay = (g, id) => g.act(id, { type: 'pay', cards: g.P(id).bank.filter(x => x.value === 5).map(x => x.id) });
const got = g => g.P('a').bank.filter(x => x.value === 5).length;

let g = table(); // everyone is asked at once and can pay in any order
assert.deepStrictEqual(g.waiting(), ['b', 'c', 'd']);
for (const id of ['b', 'c', 'd']) { const v = g.view(id); assert.strictEqual(v.needs, id); assert.strictEqual(v.pending.stage, 'pay'); assert.deepStrictEqual(v.pending.targets, [id]); }
assert(!pay(g, 'd')); assert.deepStrictEqual(g.waiting(), ['b', 'c']); assert(pay(g, 'd'), 'paid twice');
assert(g.act('a', { type: 'end' }), 'turn went on before everyone paid');
assert(!pay(g, 'b')); assert(!pay(g, 'c')); assert.strictEqual(g.pending, null); assert.strictEqual(got(g), 3); assert.deepStrictEqual(g.waiting(), ['a']);

g = table({ b: [nope()] }); // one Nope! only protects that player, and doesn't hold the others up
assert.strictEqual(g.view('b').pending.stage, 'respond'); assert(!pay(g, 'c'));
assert(!g.act('b', { type: 'respond', nope: true })); assert.deepStrictEqual(g.waiting(), ['d']); assert(!pay(g, 'd')); assert.strictEqual(g.pending, null); assert.strictEqual(got(g), 2);

g = table({ a: [nope()], b: [nope()], c: [nope()] }); // two Nope!s, but the charger can only answer one of them
assert(!g.act('b', { type: 'respond', nope: true })); assert(!g.act('c', { type: 'respond', nope: true })); assert.deepStrictEqual(g.waiting(), ['a', 'd']);
assert.deepStrictEqual(g.view('a').pending.targets, ['b']); assert(!g.act('a', { type: 'respond', nope: true }));
assert.deepStrictEqual(g.waiting(), ['b', 'd'], 'C should be safe once the charger is out of Nope!s'); assert(!pay(g, 'b')); assert(!pay(g, 'd')); assert.strictEqual(g.pending, null); assert.strictEqual(got(g), 2);

g = table({}, { b: [1], c: [] }); // broke players settle on their own
assert.deepStrictEqual(g.waiting(), ['d']); assert.strictEqual(g.P('b').bank.length, 0); assert(!pay(g, 'd')); assert.strictEqual(g.pending, null);

g = table(); // a payment that finishes the charger's third set ends the game there and then
g.P('a').sets = {}; for (const [c, k] of [['brown', 2], ['utility', 2], ['darkblue', 1]]) for (let i = 0; i < k; i++) g.place(g.P('a'), prop(c), c);
const last = prop('darkblue', 4); g.place(g.P('c'), last, 'darkblue');
assert(!g.act('c', { type: 'pay', cards: [last.id] })); assert.strictEqual(g.winner, 'a'); assert.deepStrictEqual(g.waiting(), []); assert(pay(g, 'b'), 'paid after the game ended');

g = table(); // a game saved mid-charge by the old version (one player at a time) still finishes
g.pending = { uid: 1, kind: 'pay', actor: 'a', targets: ['b', 'c', 'd'], idx: 1, amount: 2, reason: 'party', blocked: false, responder: 'c', stage: 'pay' };
g = Object.assign(Object.create(Game.prototype), JSON.parse(JSON.stringify(g)));
assert.deepStrictEqual(g.waiting(), ['c']); assert(!pay(g, 'c')); assert.deepStrictEqual(g.waiting(), ['d']); assert(!pay(g, 'd')); assert.strictEqual(g.pending, null);
g = table({ b: [nope()] }); g = Object.assign(Object.create(Game.prototype), JSON.parse(JSON.stringify(g))); // and so does a new one
assert(!g.act('b', { type: 'respond', nope: false })); assert(!pay(g, 'b')); assert(!pay(g, 'c')); assert(!pay(g, 'd')); assert.strictEqual(g.pending, null);

// One bill: with nothing to choose, it is paid without asking. b has to pay 5M.
const owe = (bank, sets = [], hand = []) => {
  const g = new Game(['a', 'b'].map(id => ({ id, name: id }))), [x, y] = g.players; g.turn = 0; g.phase = 'play'; g.playsLeft = 3;
  x.hand = [{ id: 'debt', type: 'action', action: 'debt', name: 'Collect', value: 3 }, money(1)]; x.bank = []; y.bank = bank.map(money); y.hand = hand; sets.forEach(p => g.place(y, p, p.colors[0]));
  assert(!g.act('a', { type: 'play', card: 'debt', target: 'b' })); return g;
};
const left = g => g.payable(g.P('b')).length;
for (const [bank, sets, all] of [[[1, 2], [], true], [[5], [], true], [[3, 4], [], true], [[10], [], true], [[3], [prop('red', 3)], true], [[1], [prop('red', 3)], true], [[3, 4, 1], [], false], [[5, 1], [], false], [[5, 5], [], false]]) {
  g = owe(bank, sets); assert.strictEqual(g.pending === null, all, JSON.stringify(bank)); assert.strictEqual(left(g) === 0, all);
}
g = owe([1, 2], [], [nope()]); assert.strictEqual(g.pendingFor('b').stage, 'respond', 'a Nope! still gets its chance'); assert(!g.act('b', { type: 'respond', nope: false })); assert.strictEqual(left(g), 0); assert.strictEqual(g.pending, null);
console.log('whole-table charge test passed');
