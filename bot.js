const { COLORS, ALL, sum } = require('./game');

function bestColor(g, p, colors) {
  let best = colors[0], bs = -1e9;
  for (const c of colors) {
    const n = p.sets[c] ? p.sets[c].cards.length : 0, size = COLORS[c].size;
    const s = n >= size ? -10 : (n / size) * 10 + COLORS[c].rent[size - 1] / 10 + (n === size - 1 ? 5 : 0);
    if (s > bs) { bs = s; best = c; }
  }
  return best;
}
function choosePay(g, p, amount) {
  const comp = new Set(g.completeColors(p)), loose = [], full = [], blds = [];
  for (const c of Object.keys(p.sets)) {
    const s = p.sets[c]; (comp.has(c) ? full : loose).push(...s.cards);
    if (s.house) blds.push(s.house); if (s.hotel) blds.push(s.hotel);
  }
  const tiers = [p.bank.slice(), loose, blds, full].map(t => t.filter(c => c.value > 0).sort((a, b) => a.value - b.value));
  let rem = amount; const out = [];
  for (const t of tiers) while (rem > 0 && t.length) {
    let i = t.findIndex(c => c.value >= rem); if (i < 0) i = t.length - 1;
    const c = t.splice(i, 1)[0]; out.push(c.id); rem -= c.value;
  }
  return out;
}
const keep = c => c.action === 'nope' ? 100 : c.action === 'dealbreaker' ? 90 : c.type === 'prop' ? 80 : c.type === 'wild' ? 75 : c.type === 'money' ? c.value * 5 : c.value * 3;

function botMove(g, pid) {
  const p = g.P(pid), pd = g.pending;
  if (pd) {
    if (pd.stage === 'respond') {
      const isTarget = pd.targets[pd.idx] === pid;
      const big = pd.kind === 'deal' || (pd.kind !== 'pay' && Math.random() < .6) || (pd.kind === 'pay' && pd.amount >= (isTarget ? 5 : 4));
      return { type: 'respond', nope: big && g.hasNope(p) };
    }
    return { type: 'pay', cards: choosePay(g, p, pd.amount) };
  }
  if (g.phase === 'discard') {
    const need = p.hand.length - 7;
    return { type: 'discard', cards: p.hand.slice().sort((a, b) => keep(a) - keep(b)).slice(0, need).map(c => c.id) };
  }
  const hand = p.hand, opps = g.players.filter(x => x !== p);
  const find = a => hand.find(c => c.action === a);
  const richest = () => opps.slice().sort((a, b) => g.worth(b) - g.worth(a))[0];

  for (const c of hand) if (c.type === 'prop') return { type: 'prop', card: c.id, color: c.colors[0] };
  for (const c of hand) if (c.type === 'wild' && (!c.any || Object.keys(p.sets).length)) return { type: 'prop', card: c.id, color: bestColor(g, p, c.colors) };

  let card = find('dealbreaker');
  if (card) {
    let best = null;
    for (const o of opps) for (const c of g.completeColors(o)) { const r = g.rent(o, c); if (!best || r > best.r) best = { o, c, r }; }
    // Hold the Heist for a moment that matters instead of firing it the instant a set appears
    const mine = g.completeColors(p).length, theirs = best && g.completeColors(best.o).length;
    const worth = best && (mine >= 2 || theirs >= 2 || hand.length >= 7 || (g.deck.length < 20 && Math.random() < .5));
    if (worth) return { type: 'play', card: card.id, target: best.o.id, color: best.c };
  }
  card = find('sly');
  if (card) {
    let best = null;
    for (const o of opps) for (const c of Object.keys(o.sets)) {
      if (g.complete(o, c)) continue;
      for (const x of o.sets[c].cards) {
        const mine = p.sets[x.color] ? p.sets[x.color].cards.length : 0;
        const s = (mine + 1 >= COLORS[x.color].size ? 100 : 0) + mine * 10 + x.value;
        if (!best || s > best.s) best = { s, o, x };
      }
    }
    if (best) return { type: 'play', card: card.id, target: best.o.id, take: best.x.id };
  }
  for (const a of ['hotel', 'house']) {
    card = find(a);
    if (card) {
      const c = g.completeColors(p).find(c => c !== 'rail' && c !== 'utility' && (a === 'house' ? !p.sets[c].house : p.sets[c].house && !p.sets[c].hotel));
      if (c) return { type: 'play', card: card.id, color: c };
    }
  }
  const oppWorth = opps.reduce((s, o) => s + g.worth(o), 0);
  if (oppWorth > 0) {
    let best = null;
    for (const c of hand) if (c.type === 'rent') for (const col of c.colors) {
      const r = g.rent(p, col); if (r && (!best || r > best.r || (r === best.r && !c.any))) best = { c, col, r };
    }
    if (best && best.r >= 1) {
      const dbl = find('doublerent');
      const m = { type: 'play', card: best.c.id, color: best.col };
      if (best.c.any) m.target = richest().id;
      if (dbl && g.playsLeft >= 2 && best.r >= 3) m.double = dbl.id;
      return m;
    }
    card = find('debt'); if (card) return { type: 'play', card: card.id, target: richest().id };
    card = find('birthday'); if (card) return { type: 'play', card: card.id };
  }
  card = find('passgo'); if (card) return { type: 'play', card: card.id };
  const money = hand.filter(c => c.type === 'money').sort((a, b) => b.value - a.value)[0];
  if (money) return { type: 'bank', card: money.id };
  const junk = hand.filter(c => ['forced', 'doublerent', 'house', 'hotel'].includes(c.action) || (c.type === 'rent' && sum(p.bank) < 4)).sort((a, b) => b.value - a.value)[0];
  if (junk) return { type: 'bank', card: junk.id };
  const anyWild = hand.find(c => c.type === 'wild');
  if (anyWild) return { type: 'prop', card: anyWild.id, color: bestColor(g, p, anyWild.colors) };
  return { type: 'end' };
}

module.exports = { botMove, choosePay };
