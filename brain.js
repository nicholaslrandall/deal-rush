// Reads a table the way a strong player does, and judges moves by what they do to your chance to win.
// Two small neural networks (odds-model.json, made by tools/self-play.js and tools/fit-model.py) learned this from games a bot played against itself:
//   own: one player's chance from only what that player can see. Judges decisions, so nobody is blamed for cards they couldn't know about.
//   all: everyone's chance with every hand open. Draws the chart and measures the luck of a draw.
const { Game, buildDeck, COLORS, ALL } = require('./game'), { botMove, choosePay } = require('./bot');
const SIZE = ALL.map(c => COLORS[c].size), AT = Object.fromEntries(ALL.map((c, i) => [c, i])), KINDS = ALL.length, DECK = buildDeck();
const ACTS = ['dealbreaker', 'nope', 'sly', 'forced', 'debt', 'birthday', 'passgo', 'house', 'hotel', 'doublerent'], HEIST = 0, NOPE = 1, SWIPE = 2, SWAP = 3, DEBT = 4, PARTY = 5, PAYDAY = 6, HOUSE = 7, HOTEL = 8, DOUBLE = 9;
const bits = x => { let n = 0; while (x) { x &= x - 1; n++; } return n; }, few = (x, most) => Math.min(most, x), yes = x => x ? 1 : 0;

// ---------- reading the table ----------
// How close do these cards come to three full sets, using the wilds as well as possible? -> [full sets, cards missing, colors that would help (one bit each)]
const count = new Int8Array(KINDS);
function reach(cards) {
  count.fill(0); const wild = []; let any = 0, full = 0, miss = 99, help = 0;
  for (const c of cards) if (c.type === 'prop') count[AT[c.colors[0]]]++; else if (c.any) any++; else if (c.type === 'wild') wild.push(c);
  const go = i => {
    if (i < wild.length) { for (const c of wild[i].colors) { const k = AT[c]; count[k]++; go(i + 1); count[k]--; } return; }
    let a = 9, b = 9, c = 9; // the three colors that need the fewest cards
    for (let k = 0; k < KINDS; k++) { const need = Math.max(0, SIZE[k] - count[k]); if (need < a) { c = b; b = a; a = need; } else if (need < b) { c = b; b = need; } else if (need < c) c = need; }
    let left = any, m = 0, f = 0;
    for (const need of [a, b, c]) { let q = need; while (left && q > 0 && q < 4) { q--; left--; } if (!q) f++; m += q; }
    if (f > full) full = f;
    if (m <= miss) { if (m < miss) help = 0; miss = m; for (let k = 0; k < KINDS; k++) { const need = SIZE[k] - count[k]; if (need > 0 && need <= c) help |= 1 << k; } }
  };
  go(0); return [full, miss, help];
}
// one player's side of the table; `see` adds their hand
function side(g, p, i, see) {
  const n = g.players.length, b = { see, done: 0, near: 0, loose: 0, looseColors: 0, extra: 0, buildings: 0, topRent: 0, bestSet: 0, worth: 0, bank: 0, small: 0, bills: p.bank.length }, board = [];
  for (const c in p.sets) {
    const s = p.sets[c], k = AT[c], r = g.rent(p, c);
    for (const x of s.cards) { board.push(x); b.worth += x.value; }
    if (s.house) { b.buildings++; b.worth += 3; } if (s.hotel) { b.buildings++; b.worth += 4; }
    if (r > b.topRent) b.topRent = r;
    if (g.complete(p, c)) { b.done++; b.extra += s.cards.length - SIZE[k]; if (r > b.bestSet) b.bestSet = r; }
    else { b.loose += s.cards.length; b.looseColors |= 1 << k; if (s.cards.length >= SIZE[k] - 1) b.near++; }
  }
  for (const c of p.bank) { b.bank += c.value; if (c.value <= 2) b.small++; }
  const [full, miss, help] = reach(board);
  Object.assign(b, { boardMiss: miss, full, miss, help, step: 0, hand: p.hand.length, wait: (i - g.turn + n) % n, has: new Int8Array(ACTS.length), cash: 0, rents: 0, anyRents: 0, charge: 0, props: 0 });
  b.plays = b.wait || g.phase !== 'play' ? 0 : g.playsLeft;
  if (!see) return b;
  for (const c of p.hand) {
    if (c.type === 'action') b.has[ACTS.indexOf(c.action)]++;
    else if (c.type === 'money') b.cash += c.value;
    else if (c.type === 'rent') { b.rents++; if (c.any) b.anyRents++; for (const k of c.colors) if (p.sets[k]) b.charge = Math.max(b.charge, g.rent(p, k) * (c.any ? 1 : Math.min(2, n - 1) * .8 + .2)); }
    else if (c.type !== 'hidden') b.props++;
  }
  [b.full, b.miss, b.help] = reach([...board, ...p.hand]); b.step = Math.max(0, miss - b.miss);
  return b;
}
// every card player i can't see
function unseen(g, i) {
  const seen = new Set([...g.players[i].hand, ...g.discard].map(c => c.id));
  for (const p of g.players) { for (const c of p.bank) seen.add(c.id); for (const k in p.sets) { const s = p.sets[k]; for (const c of s.cards) seen.add(c.id); if (s.house) seen.add(s.house.id); if (s.hotel) seen.add(s.hotel.id); } }
  return DECK.filter(c => !seen.has(c.id));
}
function tally(cards) {
  const t = { n: cards.length, heists: 0, nopes: 0, props: 0, any: 0, colors: new Int8Array(KINDS) };
  for (const c of cards) if (c.action === 'dealbreaker') t.heists++; else if (c.action === 'nope') t.nopes++; else if (c.type === 'prop' || c.type === 'wild') { t.props++; if (c.any) t.any++; else for (const k of c.colors) t.colors[AT[k]]++; }
  return t;
}
const threat = b => b.done * 10 + b.near * 3 - b.miss * 2 + b.has[HEIST] * 3 + (b.miss === 0 ? 8 : 0) + b.bank * .1 + b.hand * .2;
// Player i's spot as a row of numbers. A card only counts for what it can do here: a Heist needs a set to take, a Swipe needs a card you want, a Nope! needs something to guard.
function row(g, sides, i, left) {
  const b = sides[i], n = sides.length, h = b.has, o = sides.filter((_, j) => j !== i).sort((x, y) => threat(y) - threat(x));
  let targets = 0, almost = 0, take = 0, heists = 0, nopes = 0, prize = 0;
  for (const x of o) { targets += x.done; almost += x.near; prize = Math.max(prize, x.bestSet); take += bits(x.looseColors & b.help); heists += x.has[HEIST]; nopes += x.has[NOPE]; }
  let outs = left.any; for (let k = 0; k < KINDS; k++) if (b.help >> k & 1) outs += left.colors[k]; // cards still out there that you need
  const size = left.n || 1, more = left.heists / size, ready = b.miss === 0 && b.see, now = b.wait === 0, act = now && b.plays, live = h[HEIST] && targets, heistWins = live && b.done === 2, swipeWins = h[SWIPE] && b.miss === 1 && take;
  const f = [
    yes(b.done === 1), yes(b.done === 2), b.done, b.near / 2, b.loose / 6, b.boardMiss / 5, b.extra, b.buildings, b.topRent / 6, b.bestSet / 8, few(b.bank, 20) / 10, yes(b.bank < 2), yes(b.bank < 5), b.bills / 5, few(b.worth, 30) / 15, b.small / 4,
    b.full, b.miss / 5, yes(b.miss === 0), yes(b.miss === 1), yes(b.miss === 2), b.step / 4, yes(ready && now && b.step <= b.plays), yes(ready && b.step <= 3), ready && !now && b.step <= 3 ? (n - b.wait) / n : 0,
    few(h[HEIST], 2), yes(h[NOPE]), yes(h[NOPE] > 1), h[SWIPE] / 2, h[SWAP] / 2, h[DEBT] / 2, h[PARTY] / 2, h[PAYDAY] / 3, h[HOUSE], h[HOTEL], h[DOUBLE], b.cash / 6, b.rents / 2, b.anyRents, b.charge / 6, h[DOUBLE] && b.rents ? b.charge / 6 : 0, b.props / 3, b.hand / 7, yes(b.hand > 7),
    yes(now), b.plays / 3, b.wait / 3, yes(b.wait === 1),
    h[HEIST] ? few(targets, 3) : 0, yes(h[HEIST] && !targets), h[HEIST] && !targets ? few(almost, 3) : 0, yes(heistWins), yes(heistWins && act), yes(live && b.done === 1), live ? prize / 8 : 0, yes(live && act),
    few(take, 6) / 3, h[SWIPE] ? few(take, 4) / 2 : 0, yes(swipeWins), yes(swipeWins && act), yes(h[SWAP] && take && b.miss === 1 && b.loose > 1), outs / 12, outs / size * 5, b.miss === 1 ? outs / size * 5 : 0,
    h[NOPE] ? b.done : 0, b.done * few(heists, 2), b.done ? more * 20 : 0, b.done * yes(b.see && !h[NOPE]) * (heists + more * o.reduce((s, x) => s + (x.see ? 0 : x.hand), 0)), h[NOPE] ? 0 : yes(b.done === 2)];
  for (let q = 0; q < 2; q++) { // the two biggest threats
    const x = o[q]; if (!x) { for (let z = 0; z < 21; z++) f.push(0); continue; } const set = x.miss === 0 && x.see;
    f.push(1, x.done, yes(x.done === 2), x.near / 2, x.boardMiss / 5, x.miss / 5, yes(x.miss <= 1), yes(set && x.step <= 3), yes(set && x.wait === 0 && x.step <= x.plays), x.wait / 3, yes(x.wait === 0), x.plays / 3, few(x.bank, 20) / 10, x.topRent / 6, x.hand / 7,
      x.has[HEIST], x.has[NOPE], yes(x.has[HEIST] && b.done), yes(x.has[HEIST] && x.done === 2 && targets - x.done + b.done), x.charge / 6, few(x.worth, 20) / 15);
  }
  const mean = fn => o.reduce((s, x) => s + fn(x), 0) / o.length;
  f.push(mean(x => x.done), mean(x => x.miss) / 5, mean(x => x.bank) / 10, mean(x => x.hand) / 7, mean(x => x.has[SWIPE] + x.has[SWAP]), mean(x => x.rents), targets, almost / 3, heists, nopes,
    yes(n === 2), yes(n === 3), yes(n === 4), yes(n === 5), few(g.turnNo / n, 20) / 10, g.deck.length / 60, left.heists, left.nopes / 2, left.props / size, g.discard.length / 40);
  return f;
}
const ownRow = (g, i) => row(g, g.players.map((p, j) => side(g, p, j, j === i)), i, tally(unseen(g, i)));
const sidesOf = g => g.players.map((p, i) => side(g, p, i, true));
const allRows = (g, sides = sidesOf(g), left = tally(g.deck)) => sides.map((_, i) => row(g, sides, i, left));

function network({ mu, sd, W, B }) {
  const layers = W.map((w, k) => ({ from: w.length, to: w[0].length, w: Float32Array.from(w.flat()), b: Float32Array.from(B[k]) }));
  return x => {
    let a = Float32Array.from(x, (v, i) => Math.max(-8, Math.min(8, (v - mu[i]) / sd[i])));
    layers.forEach(({ from, to, w, b }, k) => {
      const out = Float32Array.from(b);
      for (let i = 0; i < from; i++) if (a[i]) for (let j = 0, at = i * to; j < to; j++, at++) out[j] += a[i] * w[at];
      if (k < layers.length - 1) for (let j = 0; j < to; j++) if (out[j] < 0) out[j] = 0;
      a = out;
    });
    return a[0];
  };
}

// ---------- judging moves ----------
const HIDDEN = { type: 'hidden', value: 0, colors: [] }, loose = c => c.type === 'wild' ? { ...c } : c; // (placing a wild writes its color on the card)
// a copy to try things on; with `me`, everything that player can't see is blanked out
function copy(g, me) {
  const c = Object.create(Game.prototype), blank = a => Array(a.length).fill(HIDDEN);
  Object.assign(c, { deck: me === undefined ? g.deck.map(loose) : blank(g.deck), discard: g.discard.slice(), log: [], fx: [], say() {}, fxPush() {}, pending: null });
  for (const k of ['winner', 'turn', 'turnNo', 'playsLeft', 'phase', 'seq', 'uid']) c[k] = g[k];
  c.players = g.players.map((p, i) => { const sets = {}; for (const k in p.sets) sets[k] = { ...p.sets[k], cards: p.sets[k].cards.map(loose) }; return { id: p.id, name: p.name, bot: p.bot, hand: me === undefined || i === me ? p.hand.map(loose) : blank(p.hand), bank: p.bank.slice(), sets }; });
  if (g.pending) c.pending = { ...g.pending, ...(g.pending.bills && { bills: g.pending.bills.map(b => ({ ...b })) }) };
  return c;
}
// everyone still owing something pays sensibly and nobody says Nope!
function settle(c) {
  for (let k = 0; c.pending && c.phase !== 'over' && k < 40; k++) {
    const who = c.waiting()[0], pd = who && c.pendingFor(who); if (!pd) return;
    if (pd.stage !== 'pay') { if (c.act(who, { type: 'respond', nope: false })) return; }
    else if (c.act(who, botMove(c, who, 'hard')) && c.act(who, { type: 'pay', cards: choosePay(c, c.P(who), pd.amount) })) return;
  }
}
const kind = c => c.type === 'action' ? c.action : c.type === 'money' ? 'm' + c.value : c.type + (c.any ? 'any' : c.colors.join());
// every different thing a player could do with a turn right now
function moves(g, p) {
  const out = [{ type: 'end' }], others = g.players.filter(x => x !== p), mine = Object.keys(p.sets), tried = new Set();
  if (g.playsLeft > 0) for (const c of p.hand) {
    if (tried.has(kind(c))) continue; tried.add(kind(c)); const play = m => out.push({ type: 'play', card: c.id, ...m });
    if (c.type === 'prop') { out.push({ type: 'prop', card: c.id, color: c.colors[0] }); continue; }
    if (c.type === 'wild') { const to = c.any ? mine.filter(k => !g.complete(p, k)) : c.colors; for (const color of to.length || p.hand.length <= 7 ? to : [c.colors[0]]) out.push({ type: 'prop', card: c.id, color }); continue; }
    out.push({ type: 'bank', card: c.id });
    if (c.type === 'rent') {
      const color = c.colors.filter(k => g.rent(p, k) > 0).sort((a, b) => g.rent(p, b) - g.rent(p, a))[0], twice = g.playsLeft > 1 && p.hand.find(x => x.action === 'doublerent');
      if (color) for (const t of c.any ? others : [null]) for (const d of twice ? [null, twice] : [null]) play({ color, ...(t && { target: t.id }), ...(d && { double: d.id }) });
    }
    else if (c.action === 'passgo' || c.action === 'birthday') play();
    else if (c.action === 'debt') for (const t of others) play({ target: t.id });
    else if (c.action === 'house' || c.action === 'hotel') { for (const k of mine) if (g.complete(p, k) && k !== 'rail' && k !== 'utility' && (c.action === 'house' ? !p.sets[k].house : p.sets[k].house && !p.sets[k].hotel)) play({ color: k }); }
    else if (c.action === 'dealbreaker') { for (const t of others) for (const k in t.sets) if (g.complete(t, k)) play({ target: t.id, color: k }); }
    else if (c.action === 'sly' || c.action === 'forced') for (const t of others) for (const k in t.sets) if (!g.complete(t, k)) {
      const same = new Set();
      for (const x of t.sets[k].cards) {
        const like = x.type === 'prop' ? 'prop' : kind(x); if (same.has(like)) continue; same.add(like);
        if (c.action === 'sly') play({ target: t.id, take: x.id });
        else if (p.sets[k] || x.any) mine.filter(q => q !== k && !g.complete(p, q)).slice(0, 3).forEach(q => play({ target: t.id, take: x.id, give: p.sets[q].cards[0].id }));
      }
    }
  }
  for (const k of mine) for (const w of p.sets[k].cards) if (w.type === 'wild') for (const color of w.colors) if (color !== k && (p.sets[color] || (!w.any && p.hand.some(x => x.type === 'prop' && x.colors[0] === color)))) out.push({ type: 'move', card: w.id, color });
  return out;
}
class Brain {
  constructor(model) { this.own = network(model.own); this.all = model.all && network(model.all); }
  // everyone's chance with all the cards open; adds up to 1
  chances(g, sides, left) {
    if (g.winner) return g.players.map(p => p.id === g.winner ? 1 : 0);
    const s = allRows(g, sides, left).map(this.all), top = Math.max(...s), e = s.map(x => Math.exp(x - top)), sum = e.reduce((a, b) => a + b, 0);
    return e.map(x => x / sum);
  }
  // player i's chance from what they can see
  chance(g, i) { return g.winner ? yes(g.players[i].id === g.winner) : 1 / (1 + Math.exp(-this.own(ownRow(g, i)))); }
  // ...if they make this move. Counts the odds that a steal or bill gets Noped. -1: not allowed
  value(g, i, m, samples = 4) {
    const p = g.players[i], card = m.card && p.hand.find(c => c.id === m.card);
    if (m.type === 'play' && card && card.action === 'passgo') { // Payday: average over cards it could draw
      const list = unseen(g, i); let sum = 0;
      for (let s = 0; s < samples; s++) { const c = copy(g, i); for (let k = 1; k <= Math.min(2, c.deck.length); k++) c.deck[c.deck.length - k] = loose(list[Math.floor(Math.random() * list.length)] || HIDDEN); if (c.act(p.id, m)) return -1; sum += this.chance(c, i); }
      return sum / samples;
    }
    const c = copy(g, i); if (c.act(p.id, m)) return -1; settle(c);
    const through = this.chance(c, i); if (m.type !== 'play' || !m.target) return through;
    const left = tally(unseen(g, i)), held = 1 - Math.pow(1 - left.nopes / (left.n || 1), g.P(m.target).hand.length), stopped = held * (card.action === 'dealbreaker' ? 1 : .5); // a Heist always gets the Nope!, smaller things about half the time
    if (stopped < .01) return through;
    const d = copy(g, i), me = d.players[i]; for (const id of [m.card, m.double]) if (id) d.spend(me, me.hand.find(x => x.id === id)); d.after();
    return (1 - stopped) * through + stopped * this.chance(d, i);
  }
  // Nope! it or let it go: [chance if allowed, chance if blocked]
  answer(g, i) { return [false, true].map(nope => { const c = copy(g, i); c.act(g.players[i].id, { type: 'respond', nope }); settle(c); return this.chance(c, i); }); }
}
module.exports = { Brain, moves, copy, settle, side, sidesOf, row, ownRow, allRows, reach, unseen, tally, kind, AT, SIZE };
