// Win chances from the whole table, and how much of a game was luck.
// chances(g) looks at everything: sets, banks, hands (a Heist you hold, a Nope! against you), whose turn it is, plays left and what is still in the deck.
// Luck is measured one draw at a time: your chance after the draw, minus the average over every way that draw could have gone.
// So Heist on turn 2 with nothing to steal is worth less than Heist when it takes the winning set, and a better player never looks luckier.
// Everything else (what got played, stolen, blocked or paid) counts as play. Sees hidden cards: never send any of it out before the game is over.
const { COLORS, ALL } = require('./game'), MODEL = require('./odds-model.json'); // made by tools/fit-odds.js and tools/fit-odds.py
const SIZE = ALL.map(c => COLORS[c].size), AT = Object.fromEntries(ALL.map((c, i) => [c, i])), SAMPLES = 200;
const num = a => a.reduce((s, c) => s + (c ? c.value || 0 : 0), 0);
// How close do these cards come to three full sets? Tries every way to use the wilds. -> [full sets, cards still missing]
function reach(cards) {
  const n = SIZE.map(() => 0), real = SIZE.map(() => 0), wild = []; let any = 0;
  for (const c of cards) if (c.type === 'prop') { n[AT[c.colors[0]]]++; real[AT[c.colors[0]]]++; } else if (c.any) any++; else if (c.type === 'wild') wild.push([AT[c.colors[0]], AT[c.colors[1]]]);
  let full = 0, miss = 99;
  const go = i => {
    if (i < wild.length) { for (const k of wild[i]) { n[k]++; go(i + 1); n[k]--; } return; }
    const need = n.map((x, k) => Math.max(0, SIZE[k] - x)).sort((a, b) => a - b); // any-color wilds fill the closest sets, but never a whole one
    let a = any, f = 0, m = 0; for (let k = 0; k < 3; k++) { let q = need[k]; while (a && q && q < 4) { q--; a--; } if (!q) f++; m += q; }
    if (m < miss) miss = m; if (f > full) full = f;
  };
  go(0); return [full, miss];
}
const KIND = ['dealbreaker', 'nope', 'sly', 'forced', 'debt', 'birthday', 'passgo', 'house', 'hotel', 'doublerent'];
function base(g, p, i) {
  const board = [], h = KIND.map(() => 0); let bld = 0, topRent = 0, near = 0, loose = 0;
  const done = g.completeColors(p);
  for (const c of Object.keys(p.sets)) { const s = p.sets[c]; board.push(...s.cards); bld += !!s.house + !!s.hotel; topRent = Math.max(topRent, g.rent(p, c)); if (!done.includes(c)) { loose += s.cards.length; if (s.cards.length === COLORS[c].size - 1) near++; } }
  let cash = 0, charge = 0, rents = 0, props = 0;
  for (const c of p.hand) { if (c.type === 'action') h[KIND.indexOf(c.action)]++; else if (c.type === 'money') cash += c.value; else if (c.type === 'rent') { rents++; for (const k of c.colors) charge = Math.max(charge, g.rent(p, k)); } else props++; }
  const [bf, bm] = reach(board), [pf, pm] = reach([...board, ...p.hand]), n = g.players.length, wait = (i - g.turn + n) % n, plays = wait ? 0 : g.playsLeft;
  return { done: done.length, near, loose, bm, pf, pm, bf, bank: num(p.bank), topRent, bld, h, cash, charge, rents, props, hand: p.hand.length, wait, plays, finish: pm === 0 && bm <= (wait ? 3 : plays) ? 1 : 0, step: Math.max(0, bm - pm) };
}
// one row of numbers per player: their own table, hand and timing, then what the others threaten, then what is left in the deck
function features(g, B = g.players.map((p, i) => base(g, p, i))) {
  const n = g.players.length, left = g.deck, L = left.length || 1;
  const dk = left.filter(c => c.action === 'dealbreaker').length, dp = left.filter(c => c.type === 'prop' || c.type === 'wild').length / L, dn = left.filter(c => c.action === 'nope').length;
  return B.map((b, i) => {
    const o = B.filter((_, j) => j !== i), mx = f => Math.max(...o.map(f)), av = f => o.reduce((s, x) => s + f(x), 0) / o.length;
    const [heist, nope, swipe, swap, debt, party, payday, house, hotel, dbl] = b.h, oh = mx(x => x.done);
    return [b.done, b.done >= 2 ? 1 : 0, b.near, b.loose / 5, b.bm / 4, b.pf, b.pm / 4, b.pm === 0 ? 1 : 0, b.finish, b.finish && !b.wait ? 1 : 0, b.step / 3, Math.min(b.bank, 15) / 8, b.bank < 3 ? 1 : 0, b.topRent / 5, b.bld,
      heist, nope, swipe, swap, debt, party, payday, house + hotel, dbl, b.cash / 5, b.charge / 5, b.rents / 2, b.props / 3, b.hand / 7, b.wait / 2, b.wait ? 0 : 1, b.plays / 3,
      heist && oh ? 1 : 0, heist && oh && b.done >= 1 ? 1 : 0, heist && oh && b.done >= 2 ? 1 : 0, heist && oh && b.done >= 2 && !b.wait ? 1 : 0, nope && b.done ? b.done : 0, swipe * (b.near + (b.pm <= 1 ? 1 : 0)), 
      oh, mx(x => x.done >= 2 ? 1 : 0), mx(x => -x.bm) / 4, mx(x => -x.pm) / 4, mx(x => x.finish), av(x => x.finish), mx(x => x.finish * (3 - x.wait)) / 3, av(x => x.done), av(x => x.pm) / 4,
      Math.min(3, o.reduce((s, x) => s + x.h[0], 0)), b.done ? Math.min(3, o.reduce((s, x) => s + x.h[0], 0)) : 0, Math.min(3, o.reduce((s, x) => s + x.h[1], 0)), av(x => x.h[2] + x.h[3]), av(x => x.bank) / 8, mx(x => x.charge) / 5, av(x => x.rents) / 2, av(x => x.hand) / 7,
      n / 5, 1 / n, Math.min(20, g.turnNo / n) / 10, L / 60, dk, dp, dn / 3];
  });
}
function score(row) { // a small neural network: 62 numbers in, one score out
  let a = row.map((v, i) => (v - MODEL.mu[i]) / MODEL.sd[i]);
  MODEL.W.forEach((w, k) => {
    const o = MODEL.B[k].slice();
    for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < o.length; j++) o[j] += a[i] * w[i][j];
    a = k < MODEL.W.length - 1 ? o.map(x => Math.max(0, x)) : o;
  });
  return a[0];
}
function chances(g, B) {
  if (g.winner) return g.players.map(p => p.id === g.winner ? 1 : 0);
  const s = features(g, B).map(score), top = Math.max(...s), e = s.map(x => Math.exp(x - top)), all = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / all);
}
// everyone's average chance if player p now draws k cards at random (from the deck, then the reshuffled discards)
function average(g, p, k, hand, deck, discard) {
  const i = g.players.indexOf(p), B = g.players.map((q, j) => j === i ? null : base(g, q, j)), sum = g.players.map(() => 0);
  const short = k > deck.length, pool = short ? discard : deck, need = Math.min(pool.length, short ? k - deck.length : k), sure = short ? [...hand, ...deck] : hand;
  for (let s = 0; s < SAMPLES; s++) {
    const left = pool.slice(), got = [];
    for (let d = 0; d < need; d++) { const at = Math.floor(Math.random() * left.length); got.push(left[at]); left[at] = left[left.length - 1]; left.pop(); }
    const t = Object.create(g, { deck: { value: left } }); B[i] = base(t, { ...p, hand: [...sure, ...got] }, i);
    chances(t, B).forEach((x, j) => sum[j] += x / SAMPLES);
  }
  return sum;
}
const add = (g, now, before) => now.forEach((x, i) => { g.odds.luck[i] += x - before[i]; });
// the opening hands and who goes first: everyone starts level
function open(g) {
  const t = Object.create(g, { turnNo: { value: 1 }, playsLeft: { value: 3 } });
  add(g, average(t, g.cur, 2, g.cur.hand, g.deck, g.discard), g.players.map(() => 1 / g.players.length));
}
// after any draw; `was` is the hand, deck and discards from just before it
function drew(g, p, k, was) {
  const now = chances(g); add(g, now, average(g, p, k, was.hand, was.deck, was.discard));
  g.odds.run.push(now.map(x => Math.round(x * 100))); if (g.odds.run.length > 100) g.odds.run.shift(); // win chances through the game, for looking back at it
}
// wins each player's luck was worth: an even share, plus every lucky or unlucky draw at the table. Adds up to 1; can pass 0 or 1 when good play turned it around
function luckyWins(g) { return Object.fromEntries(g.players.map((p, i) => [p.id, 1 / g.players.length + g.odds.luck[i]])); }
module.exports = { features, chances, open, drew, luckyWins };
