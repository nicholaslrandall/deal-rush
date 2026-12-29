// The story of a game: everyone's chance to win after every card, and what each draw was worth right there.
// Luck is what the deck did: your chance after a draw, minus the average over the cards it could have been. It averages out to zero, so a better player never looks luckier.
// A card has no fixed value. It is priced at the table it arrived at, by swapping it for random cards. Two cards drawn together share what they did together (the Shapley value).
// Moves are not graded: played out, the moves the model called 10-point mistakes cost about 1 point.
// g.odds sees hidden cards: never send any of it out before the game is over.
const { COLORS, buildDeck } = require('./game'), { Brain, side, sidesOf, reach, tally, AT } = require('./brain');
const brain = new Brain(require('./odds-model.json')), SAMPLES = 100, DEALS = 40; // random hands to compare a draw and an opening hand with
const pts = x => Math.round(x * 1e4) / 100, chances = g => brain.chances(g);
const PARTS = ['cards', 'draws', 'pass', 'mine', 'theirs']; // own draws, others' draws, passing, own turns, others' turns. With an even share they add up to 100 or 0

// k different random cards from a list
function some(list, k) { const a = list.slice(), out = []; while (out.length < k && a.length) { const at = Math.floor(Math.random() * a.length); out.push(a[at]); a[at] = a[a.length - 1]; a.pop(); } return out; }
// what each of the cards player i just got did to everyone's chances -> one list per card, and their total
function price(g, i, got, kept, pool, times, next) {
  const p = g.players[i], n = g.players.length, sides = sidesOf(g), worth = got.map(() => Array(n).fill(0)), total = Array(n).fill(0);
  const at = (hand, extra) => {
    const gone = new Set([...hand, ...(extra || [])].map(c => c.id)), q = g.players[g.turn], s = sides.slice(); s[i] = side(g, { ...p, hand: extra && g.turn === i ? [...hand, ...extra] : hand }, i, true);
    if (extra && g.turn !== i) s[g.turn] = side(g, { ...q, hand: [...q.hand, ...extra] }, g.turn, true);
    return brain.chances(g, s, tally(pool.filter(c => !gone.has(c.id))));
  };
  for (let t = 0; t < times; t++) {
    const random = some(pool, got.length + (next || 0)), extra = next && random.splice(got.length), hand = random.slice(), order = some(got.map((_, k) => k), got.length); let was = at([...kept, ...hand], extra);
    for (const k of order) {
      const twin = hand.findIndex(c => c.id === got[k].id); if (twin >= 0) hand[twin] = hand[k]; else if (extra) { const e = extra.findIndex(c => c.id === got[k].id); if (e >= 0) extra[e] = hand[k]; } hand[k] = got[k]; // the same card can't be there twice
      const now = at([...kept, ...hand], extra); now.forEach((x, j) => { worth[k][j] += (x - was[j]) / times; total[j] += (x - was[j]) / times; }); was = now;
    }
  }
  return { worth, total };
}

// ---------- why a card was worth that, in words ----------
const has = (g, p, c) => p.sets[c] ? p.sets[c].cards.length : 0, called = c => COLORS[c].label, money = p => p.bank.reduce((s, c) => s + c.value, 0);
function why(g, i, c) {
  const p = g.players[i], others = g.players.filter(x => x !== p), done = g.completeColors(p).length, full = others.flatMap(o => g.completeColors(o).map(k => [o, k]));
  const need = reach([...Object.values(p.sets).flatMap(s => s.cards), ...p.hand.filter(x => x.id !== c.id)])[2], wants = others.flatMap(o => Object.keys(o.sets).filter(k => !g.complete(o, k) && need >> AT[k] & 1).map(k => [o, k]));
  const near = others.flatMap(o => Object.keys(o.sets).filter(k => !g.complete(o, k)).map(k => [COLORS[k].size - has(g, o, k), o, k])).sort((a, b) => a[0] - b[0])[0];
  if (c.type === 'money') return `${money(p)}M already banked`;
  if (c.type === 'rent') { const best = c.colors.filter(k => has(g, p, k)).sort((a, b) => g.rent(p, b) - g.rent(p, a))[0]; return best ? `Charges ${g.rent(p, best)}M on ${called(best)} right now` : 'None of its colors down yet'; }
  if (c.any) return near || Object.keys(p.sets).length ? 'Fits any set already started' : 'No set started yet';
  if (c.type === 'prop' || c.type === 'wild') {
    const with_ = k => has(g, p, k) + p.hand.filter(x => x.type === 'prop' && x.colors[0] === k).length + (c.type === 'wild' ? 1 : 0), k = c.colors.slice().sort((a, b) => with_(b) / COLORS[b].size - with_(a) / COLORS[a].size)[0], n = with_(k), size = COLORS[k].size;
    return n > size ? `${called(k)} was already full` : n === size ? `Completes ${called(k)}` : n === 1 ? `First ${called(k)} of ${size}` : `${n} of ${size} ${called(k)}`;
  }
  switch (c.action) {
    case 'dealbreaker': return full.length ? `${done === 2 ? 'Wins the game: ' : ''}${full.length === 1 ? `${full[0][0].name}'s ${called(full[0][1])} set was` : full.length + ' full sets were'} there to take` : near ? `No full set to take. Closest: ${near[1].name}, ${COLORS[near[2]].size - near[0]} of ${COLORS[near[2]].size} ${called(near[2])}` : 'No full set to take, and nobody close';
    case 'nope': return done ? `Guards ${done === 1 ? 'a full set' : `${done} full sets`}` : 'No full set to guard yet';
    case 'sly': case 'forced': return wants.length ? `Could take a needed ${called(wants[0][1])} from ${wants[0][0].name}` : 'Nobody had a needed card';
    case 'debt': { const rich = others.slice().sort((a, b) => money(b) - money(a))[0]; return money(rich) ? `${rich.name} had ${money(rich)}M banked` : 'Nobody had money banked'; }
    case 'birthday': return `${others.filter(o => g.worth(o)).length} of ${others.length} could pay`;
    case 'passgo': return 'Two more cards';
    case 'house': case 'hotel': return done ? 'Had a full set to build on' : 'No full set to build on';
    case 'doublerent': return p.hand.some(x => x.type === 'rent') ? 'Had a Rent to double' : 'No Rent to double';
  }
  return '';
}

// ---------- the log ----------
// Everything that happened, in order, with what it did to each player's chance (d, in points). All of d adds up to how the game ended.
// t: turn, by: player number, how: deal, pass, draw, prop, bank, play, move or end, c: card ids, w: what each drawn card was worth to that player, y: why,
// x: cards played on top (a Nope!, Double Up), r: what came of it (paid, stolen, blocked)
function log(g, e, d) { const l = g.odds.log; if (l.length < 900) l.push({ t: g.odds.turn, ...e, d: d.map(pts) }); }
// the play that was going on is settled; without one, the change came from moving a wild or ending the turn
function close(g, now, how) {
  const o = g.odds, d = now.map((x, i) => x - o.last[i]);
  if (o.now) log(g, o.now, d); else if (d.some(x => Math.abs(x) > 1e-9)) log(g, { by: o.who, how }, d);
  o.now = null;
}
const tracks = g => g.odds && g.odds.v === 3; // a game that was already running under an older version still gets its luck, just no story
// a card was just played or banked
function shown(g, by, card, how) {
  const o = g.odds, i = g.players.findIndex(p => p.id === by); if (!tracks(g)) return;
  if (o.now) o.now.x = [...(o.now.x || []), [i, card.id]]; else o.now = { by: i, how, c: [card.id] };
}
// money or cards changed hands, or a play was blocked
function result(g, fx) {
  const o = g.odds, at = id => g.players.findIndex(p => p.id === id); if (!tracks(g) || !o.now) return;
  o.now.r = [...(o.now.r || []), { k: fx.kind, f: at(fx.from), t: at(fx.to), m: fx.amount, col: fx.color, c: fx.kind === 'blocked' ? undefined : fx.cards.map(c => c.id) }];
}
// the chance moved because of the cards played, stolen, paid or blocked during `who`'s turn
function turns(g, now) {
  const o = g.odds, passing = o.who === null;
  now.forEach((x, i) => { o.parts[passing ? 'pass' : i === o.who ? 'mine' : 'theirs'][i] += x - o.last[i]; });
  o.last = now;
}
// the opening hands and who goes first: everyone starts level
function open(g) {
  const n = g.players.length, zero = () => g.players.map(() => 0), t = Object.create(g, { turnNo: { value: 1 }, playsLeft: { value: 3 }, phase: { value: 'play' } });
  const now = zero(), first = t.players[t.turn], sides = sidesOf(t); // the average over the first two cards
  for (let s = 0; s < SAMPLES; s++) { const two = some(g.deck, 2), a = sides.slice(), gone = new Set(two.map(c => c.id)); a[t.turn] = side(t, { ...first, hand: [...first.hand, ...two] }, t.turn, true); brain.chances(t, a, tally(g.deck.filter(c => !gone.has(c.id)))).forEach((x, i) => { now[i] += x / SAMPLES; }); }
  const o = g.odds = { v: 3, luck: now.map(x => x - 1 / n), run: [], parts: Object.fromEntries(PARTS.map(k => [k, zero()])), log: [], turn: 0, now: null, last: now, who: null }, w = [], y = [];
  g.players.forEach((p, i) => {
    const { worth, total } = price(t, i, p.hand, [], [...g.deck, ...p.hand], DEALS, 2);
    w.push(worth.map(x => pts(x[i]))); y.push(p.hand.map(c => why(t, i, c))); o.parts.cards[i] += total[i]; o.parts.draws[i] += now[i] - 1 / n - total[i];
  });
  log(g, { how: 'deal', hands: g.players.map(p => p.hand.map(c => c.id)), w, y }, now.map(x => x - 1 / n));
}
// after any draw; `was` is the hand, deck and discards from just before it
function drew(g, p, k, was) {
  const o = g.odds, i = g.players.indexOf(p), now = chances(g), got = p.hand.slice(was.hand.length), short = k > was.deck.length, sure = short ? was.deck.length : 0; // the last cards of the deck were certain; only the reshuffled ones are luck
  const { worth, total } = price(g, i, got.slice(sure), [...was.hand, ...got.slice(0, sure)], short ? was.discard : was.deck, SAMPLES);
  if (tracks(g) && o.who === null && !g.passes) { const off = now.map((x, j) => x - o.last[j] - total[j]); worth.forEach(w => off.forEach((x, j) => { w[j] += x / worth.length; })); off.forEach((x, j) => { total[j] += x; }); } // right after the deal: open() already has the average
  const before = now.map((x, j) => x - total[j]);
  total.forEach((x, j) => { o.luck[j] += x; });
  o.run.push(now.map(x => Math.round(x * 100))); if (o.run.length > 100) o.run.shift(); // win chances through the game, for looking back at it
  if (!tracks(g)) return;
  if (o.who === null && g.passes) log(g, { how: 'pass', hands: g.players.map(x => g.passes[x.id]) }, before.map((x, j) => x - o.last[j])); else close(g, before, 'end');
  const more = o.turn === g.turnNo; turns(g, before); o.last = now; o.who = i; o.turn = g.turnNo;
  total.forEach((x, j) => { o.parts[j === i ? 'cards' : 'draws'][j] += x; });
  log(g, { by: i, how: 'draw', c: got.map(c => c.id), w: got.map((_, q) => q < sure ? 0 : pts(worth[q - sure][i])), y: got.map(c => why(g, i, c)), more: more || undefined }, total);
}
// after every move that settled: what it did to everyone's chances
function moved(g) {
  if (!tracks(g) || g.phase === 'pass' || g.pending || (g.phase !== 'play' && g.phase !== 'over')) return;
  const now = chances(g); close(g, now, 'move'); turns(g, now);
}

// wins each player's luck was worth: an even share, plus every lucky or unlucky draw at the table. Adds up to 1; can pass 0 or 1 when good play turned it around
function luckyWins(g) { return Object.fromEntries(g.players.map((p, i) => [p.id, 1 / g.players.length + g.odds.luck[i]])); }
const swing = e => Math.max(...e.d.map(Math.abs)), moments = g => tracks(g) ? g.odds.log.filter(e => e.c).sort((a, b) => swing(b) - swing(a)).slice(0, 10) : []; // the biggest swings from one draw or one play
// the whole story, for the end screen: each player's parts in points (they add up from an even share to 100 or 0), the full log, and the cards in it
function story(g) {
  if (!tracks(g) || g.phase !== 'over') return null;
  return { parts: Object.fromEntries(g.players.map((p, i) => [p.id, Object.fromEntries(PARTS.map(k => [k, g.odds.parts[k][i] * 100]))])), log: g.odds.log, cards: Object.fromEntries(buildDeck().map(c => [c.id, c])) };
}
module.exports = { chances, open, drew, moved, shown, result, luckyWins, story, moments, PARTS };
