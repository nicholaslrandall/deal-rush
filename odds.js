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
// What a card is worth on an average draw, by number of players: this is the "cards" part of luck. Whatever a draw was worth beyond that is timing:
// it matched your sets, there was something to steal, or it came too late. Made by tools/fit-worth.js
const WORTH = {
  2: { cash1: -0.042, cash3: -0.042, cash10: -0.024, prop: -0.017, wild: -0.012, wildany: 0.018, dealbreaker: 0.173, nope: 0.067, sly: 0.024, forced: -0.03, debt: 0.031, birthday: -0.01, passgo: -0.025, house: -0.04, hotel: -0.043, doublerent: -0.029, rent: -0.013, rentany: 0.012 },
  3: { cash1: -0.041, cash3: -0.042, cash10: -0.03, prop: -0.017, wild: -0.012, wildany: 0.006, dealbreaker: 0.187, nope: 0.042, sly: 0.012, forced: -0.039, debt: 0.022, birthday: 0.021, passgo: -0.025, house: -0.047, hotel: -0.045, doublerent: -0.023, rent: 0.007, rentany: 0.026 },
  4: { cash1: -0.034, cash3: -0.034, cash10: -0.023, prop: -0.017, wild: -0.015, wildany: -0.007, dealbreaker: 0.158, nope: 0.027, sly: -0.001, forced: -0.038, debt: 0.003, birthday: 0.042, passgo: -0.023, house: -0.038, hotel: -0.04, doublerent: -0.012, rent: 0.03, rentany: 0.021 },
  5: { cash1: -0.029, cash3: -0.026, cash10: -0.023, prop: -0.018, wild: -0.017, wildany: -0.017, dealbreaker: 0.137, nope: 0.027, sly: -0.006, forced: -0.039, debt: -0.002, birthday: 0.048, passgo: -0.023, house: -0.034, hotel: -0.034, doublerent: -0.01, rent: 0.042, rentany: 0.022 },
};
const kind = c => c.type === 'money' ? (c.value < 3 ? 'cash1' : c.value < 10 ? 'cash3' : 'cash10') : c.type === 'action' ? c.action : c.type + (c.any ? 'any' : '');
const worth = (n, c) => (WORTH[n] || {})[kind(c)] || 0, total = (n, cs) => cs.reduce((s, c) => s + worth(n, c), 0);
const watch = {}; // tools/fit-worth.js listens in here
// Everything that moved player i's chance ends up in one part: cards, timing, others' draws, passing, own turns, others' turns
const PARTS = ['cards', 'timing', 'draws', 'pass', 'mine', 'theirs'];
function own(g, i, got, sure, pool, need, d) {
  const n = g.players.length, usual = total(n, sure) + need * total(n, pool) / (pool.length || 1), cards = total(n, got) - usual;
  if (watch.own) watch.own(n, got, sure, pool, need, d);
  g.odds.parts.cards[i] += cards; g.odds.parts.timing[i] += d - cards;
}
// moments worth telling afterwards: the biggest swings, from one draw or one card played
function moment(g, by, how, cards, d) {
  const m = g.odds.moments; m.push({ t: g.turnNo || 1, by: g.players[by].id, how, cards, d: d.map(x => Math.round(x * 100)) });
  if (m.length > 10) { const size = x => Math.max(...x.d.map(Math.abs)); m.splice(m.indexOf(m.reduce((a, b) => size(b) < size(a) ? b : a)), 1); }
}
// the chance moved because of the cards played, stolen, paid or blocked during `who`'s turn
function turns(g, now) {
  const o = g.odds, passing = o.who === null;
  now.forEach((x, i) => { o.parts[passing ? 'pass' : i === o.who ? 'mine' : 'theirs'][i] += x - o.last[i]; });
  o.last = now;
}
// player i's average chance if their opening hand had been any other five cards
function redeal(g, i) {
  const n = g.players.length, first = g.turn, pool = [...g.deck, ...g.players[i].hand], B = g.players.map((q, j) => base(g, q, j)); let sum = 0;
  for (let s = 0; s < SAMPLES; s++) {
    const left = pool.slice(), pick = k => Array.from({ length: k }, () => { const at = Math.floor(Math.random() * left.length), c = left[at]; left[at] = left[left.length - 1]; left.pop(); return c; });
    const mine = pick(g.players[i].hand.length), start = [...(i === first ? mine : g.players[first].hand), ...pick(2)], t = Object.create(g, { deck: { value: left } });
    if (i !== first) B[i] = base(t, { ...g.players[i], hand: mine }, i);
    B[first] = base(t, { ...g.players[first], hand: start }, first); sum += chances(t, B)[i] / SAMPLES;
  }
  return sum;
}
// the opening hands and who goes first: everyone starts level
function open(g) {
  const n = g.players.length, zero = () => g.players.map(() => 0);
  g.odds = { luck: zero(), run: [], parts: Object.fromEntries(PARTS.map(k => [k, zero()])), moments: [], last: null, who: null };
  const t = Object.create(g, { turnNo: { value: 1 }, playsLeft: { value: 3 } }), now = average(t, g.cur, 2, g.cur.hand, g.deck, g.discard);
  g.odds.last = now;
  now.forEach((x, i) => {
    const d = x - redeal(t, i), hand = g.players[i].hand;
    own(g, i, hand, [], [...g.deck, ...hand], hand.length, d); g.odds.parts.draws[i] += x - 1 / n - d; g.odds.luck[i] = x - 1 / n;
  });
}
// after any draw; `was` is the hand, deck and discards from just before it
function drew(g, p, k, was) {
  const o = g.odds, first = o.parts && o.who === null && !g.passes; // the first draw straight after the deal: open() already has its average
  const now = chances(g), before = first ? o.last : average(g, p, k, was.hand, was.deck, was.discard), i = g.players.indexOf(p), d = now.map((x, j) => x - before[j]);
  d.forEach((x, j) => { o.luck[j] += x; });
  o.run.push(now.map(x => Math.round(x * 100))); if (o.run.length > 100) o.run.shift(); // win chances through the game, for looking back at it
  if (!o.parts) return; // a game that started before the parts existed
  turns(g, before); o.last = now; o.who = i;
  const got = p.hand.slice(was.hand.length), short = k > was.deck.length;
  own(g, i, got, short ? was.deck : [], short ? was.discard : was.deck, short ? got.length - was.deck.length : got.length, d[i]);
  d.forEach((x, j) => { if (j !== i) o.parts.draws[j] += x; });
  moment(g, i, 'draw', got, d);
}
// after every move that settled: what the last card played did to everyone's chances
function moved(g) {
  const o = g.odds; if (!o.parts || g.phase === 'pass' || g.pending || (g.phase !== 'play' && g.phase !== 'over')) return;
  const lp = g.lastPlay, now = chances(g), d = now.map((x, i) => x - o.last[i]);
  if (lp && lp.seq !== o.seq && lp.turn === g.turnNo) { moment(g, g.players.findIndex(p => p.id === lp.by), lp.how, [lp.card], d); o.seq = lp.seq; }
  turns(g, now);
}
// wins each player's luck was worth: an even share, plus every lucky or unlucky draw at the table. Adds up to 1; can pass 0 or 1 when good play turned it around
function luckyWins(g) { return Object.fromEntries(g.players.map((p, i) => [p.id, 1 / g.players.length + g.odds.luck[i]])); }
// the whole story, for the end screen: each player's parts in points (they add up from an even share to 100 or 0) and the biggest moments
function story(g) {
  if (!g.odds || !g.odds.parts || g.phase !== 'over') return null;
  return { parts: Object.fromEntries(g.players.map((p, i) => [p.id, Object.fromEntries(PARTS.map(k => [k, g.odds.parts[k][i] * 100]))])), moments: g.odds.moments };
}
module.exports = { features, chances, open, drew, moved, luckyWins, story, kind, watch, PARTS };
