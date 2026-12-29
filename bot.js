const { COLORS, ALL, sum, PASS } = require('./game');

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

// Difficulty: 'easy' plays loosely, 'normal' is the original bot, 'hard' reads the table (see hardMove).
const LEVELS = ['easy', 'normal', 'hard'];
function botMove(g, pid, level = 'normal') {
  if (g.phase === 'pass') { const k = level === 'hard' ? hardKeep : keep; return { type: 'pass', cards: g.P(pid).hand.slice().sort((a, b) => k(a) - k(b)).slice(0, PASS).map(c => c.id) }; }
  if (g.phase === 'play' && g.playsLeft <= 0 && !g.pendingFor(pid)) return { type: 'end' };
  if (level === 'easy') return easyMove(g, pid);
  if (level === 'hard') return hardMove(g, pid);
  return normalMove(g, pid);
}
function normalMove(g, pid) {
  const p = g.P(pid), pd = g.pendingFor(pid);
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


// ---------- Easy: banks big cards, rarely steals, never says Nope ----------
function easyMove(g, pid) {
  const p = g.P(pid), pd = g.pendingFor(pid);
  if (pd) return pd.stage === 'respond' ? { type: 'respond', nope: false } : { type: 'pay', cards: choosePay(g, p, pd.amount) };
  if (g.phase === 'discard') { const need = p.hand.length - 7; return { type: 'discard', cards: p.hand.slice(0, need).map(c => c.id) }; }
  const hand = p.hand, opps = g.players.filter(x => x !== p), find = a => hand.find(c => c.action === a);
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  // cash first, biggest bills, actions too (it likes a fat bank more than a plan)
  const bankable = hand.filter(c => c.type === 'money' || (c.type === 'action' && c.value >= 3 && c.action !== 'house' && c.action !== 'hotel')).sort((a, b) => b.value - a.value);
  if (bankable.length && sum(p.bank) < 8 && Math.random() < .6) return { type: 'bank', card: bankable[0].id };
  for (const c of hand) if (c.type === 'prop') return { type: 'prop', card: c.id, color: c.colors[0] };
  for (const c of hand) if (c.type === 'wild' && !c.any) return { type: 'prop', card: c.id, color: rnd(c.colors) };
  const sly = find('sly');
  if (sly && Math.random() < .2) {
    const o = rnd(opps), cols = Object.keys(o.sets).filter(c => !g.complete(o, c));
    if (cols.length) { const x = rnd(o.sets[rnd(cols)].cards); return { type: 'play', card: sly.id, target: o.id, take: x.id }; }
  }
  const db = find('dealbreaker');
  if (db && Math.random() < .15) { for (const o of opps) { const c = g.completeColors(o)[0]; if (c) return { type: 'play', card: db.id, target: o.id, color: c }; } }
  if (Math.random() < .5) for (const c of hand) if (c.type === 'rent') {
    const cols = c.colors.filter(col => g.rent(p, col) > 0);
    if (cols.length) { const m = { type: 'play', card: c.id, color: rnd(cols) }; if (c.any) m.target = rnd(opps).id; return m; }
  }
  const pg = find('passgo'); if (pg) return { type: 'play', card: pg.id };
  if (bankable.length) return { type: 'bank', card: bankable[0].id };
  if (hand.length > 7) { const junk = hand.find(c => c.type !== 'prop' && c.type !== 'wild' && c.value > 0); if (junk) return { type: 'bank', card: junk.id }; }
  return { type: 'end' };
}

// ---------- Hard: watches near-complete sets, saves Nope for big threats, hits the leader, times rent ----------
function setsNeed(g, o) { // colors where o is one card away
  return Object.keys(o.sets).filter(c => !g.complete(o, c) && o.sets[c].cards.length >= COLORS[c].size - 1);
}
function threat(g, o) { return g.completeColors(o).length * 10 + setsNeed(g, o).length * 4 + sum(o.bank) / 5; }
function leaderOf(g, p) { return g.players.filter(x => x !== p).sort((a, b) => threat(g, b) - threat(g, a))[0]; }
function hardRespond(g, p, pd) {
  const isTarget = pd.targets[pd.idx] === p.id, nopes = p.hand.filter(c => c.action === 'nope').length;
  if (!nopes) return { type: 'respond', nope: false };
  const victim = g.P(pd.targets[pd.idx]), actor = g.P(pd.actor);
  const takeHurts = id => { const f = g.findPlaced(victim, id); if (!f) return false; const n = victim.sets[f.c].cards.length; return n >= COLORS[f.c].size - 1 || g.completeColors(victim).length >= 2; };
  let big;
  if (pd.kind === 'deal') big = true;
  else if (pd.kind === 'sly' || pd.kind === 'forced') {
    // stealing from me: block if it breaks a near set; my steal being blocked: push it through if it helps me finish one
    big = isTarget ? takeHurts(pd.take) : (() => { const f = g.findPlaced(victim, pd.take); return f && (actor.sets[f.c] ? actor.sets[f.c].cards.length : 0) + 1 >= COLORS[f.c].size; })();
  } else { // pay
    // what would this bill really cost me? (cash is cheap, breaking sets is not)
    const cost = isTarget ? payCost(g, p, pd.amount, pd.actor) : 0;
    big = isTarget ? (cost >= 8 || (nopes >= 2 && cost >= 4)) : pd.amount >= 6;
  }
  return { type: 'respond', nope: !!big };
}
// pay with the least real loss: cash before property, no big overpay, never hand over a card that finishes their set
function payCost(g, p, amount, actorId) { return hardPay(g, p, amount, actorId, true); }
function hardPay(g, p, amount, actorId, costOnly) {
  const actor = g.P(actorId), comp = new Set(g.completeColors(p)), items = [];
  for (const c of p.bank) if (c.value > 0) items.push({ c, cost: c.value });
  for (const col of Object.keys(p.sets)) {
    const s = p.sets[col], n = s.cards.length, size = COLORS[col].size;
    for (const c of s.cards) if (c.value > 0) {
      const helps = actor && (actor.sets[col] ? actor.sets[col].cards.length : 0) + 1 >= size;
      items.push({ c, cost: c.value * 1.6 + 2 + (comp.has(col) ? 12 : 0) + (n >= size - 1 ? 4 : 0) + (helps ? 8 : 0) });
    }
    for (const k of ['house', 'hotel']) if (s[k]) items.push({ c: s[k], cost: s[k].value * 1.3 + 1 });
  }
  const total = items.reduce((a, x) => a + x.c.value, 0);
  if (total <= amount) return costOnly ? items.reduce((a, x) => a + x.cost, 0) : items.map(x => x.c.id);
  // min-cost cover over value (small knapsack)
  const cap = amount + 10, best = new Array(cap + 1).fill(null); best[0] = { cost: 0, ids: [] };
  for (const it of items) for (let v = cap; v >= 0; v--) if (best[v]) {
    const nv = Math.min(cap, v + it.c.value), cand = best[v].cost + it.cost;
    if (!best[nv] || cand < best[nv].cost) best[nv] = { cost: cand, ids: [...best[v].ids, it.c.id] };
  }
  let pick = null;
  for (let v = amount; v <= cap; v++) if (best[v] && (!pick || best[v].cost < pick.cost)) pick = best[v];
  if (costOnly) return pick ? pick.cost : amount;
  return pick ? pick.ids : choosePay(g, p, amount);
}
function hardKeep(c) { return c.action === 'nope' ? 200 : c.action === 'dealbreaker' ? 150 : keep(c); }
function hardMove(g, pid) {
  const p = g.P(pid), pd = g.pendingFor(pid);
  if (pd) return pd.stage === 'respond' ? hardRespond(g, p, pd) : { type: 'pay', cards: hardPay(g, p, pd.amount, pd.actor) };
  if (g.phase === 'discard') {
    const need = p.hand.length - 7;
    return { type: 'discard', cards: p.hand.slice().sort((a, b) => hardKeep(a) - hardKeep(b)).slice(0, need).map(c => c.id) };
  }
  const hand = p.hand, opps = g.players.filter(x => x !== p), find = a => hand.find(c => c.action === a);
  const leader = leaderOf(g, p), mineDone = g.completeColors(p).length;
  const cash = o => sum(o.bank) + (g.worth(o) - sum(o.bank)) * .5; // what they can really pay
  // 1) a Heist that wins the game or hits the leader's best set: fire now
  let card = find('dealbreaker');
  if (card) {
    let best = null;
    for (const o of opps) for (const c of g.completeColors(o)) {
      const s = g.rent(o, c) + (o === leader ? 6 : 0) + g.completeColors(o).length * 4 + (mineDone >= 2 ? 50 : 0);
      if (!best || s > best.s) best = { o, c, s };
    }
    if (best) return { type: 'play', card: card.id, target: best.o.id, color: best.c };
  }
  // 1b) moving a placed wild is free: do it when it finishes a set and doesn't break one
  for (const from of Object.keys(p.sets)) {
    if (g.complete(p, from) && p.sets[from].cards.length <= COLORS[from].size) continue;
    for (const w of p.sets[from].cards) if (w.type === 'wild') for (const to of w.colors) {
      if (to === from || g.complete(p, to)) continue;
      const n = p.sets[to] ? p.sets[to].cards.length : 0;
      // only when the move makes a truly complete set (so wilds can never ping-pong)
      if (n + 1 >= COLORS[to].size && n > 0 && (!w.any || p.sets[to].cards.some(x => !x.any))) return { type: 'move', card: w.id, color: to };
    }
  }
  // 2) properties (wilds go where they finish a set)
  for (const c of hand) if (c.type === 'prop') return { type: 'prop', card: c.id, color: c.colors[0] };
  for (const c of hand) if (c.type === 'wild' && (!c.any || Object.keys(p.sets).length)) return { type: 'prop', card: c.id, color: bestColor(g, p, c.colors) };
  // 3) Swipe: finish my own set first, else break the leader's near-complete set
  card = find('sly');
  if (card) {
    let best = null;
    for (const o of opps) for (const c of Object.keys(o.sets)) {
      if (g.complete(o, c)) continue;
      for (const x of o.sets[c].cards) {
        const mine = p.sets[x.color] ? p.sets[x.color].cards.length : 0, theirs = o.sets[c].cards.length;
        const s = (mine + 1 >= COLORS[x.color].size ? 100 : 0) + (theirs >= COLORS[c].size - 1 ? 30 : 0) + (o === leader ? 10 : 0) + mine * 8 + x.value;
        if (!best || s > best.s) best = { s, o, x };
      }
    }
    if (best) return { type: 'play', card: card.id, target: best.o.id, take: best.x.id };
  }
  // 4) Swap when it completes one of my sets for one of my loose singles
  card = find('forced');
  if (card) {
    for (const o of opps) for (const c of Object.keys(o.sets)) {
      if (g.complete(o, c)) continue;
      const mine = p.sets[c] ? p.sets[c].cards.length : 0;
      if (mine + 1 < COLORS[c].size) continue;
      const give = Object.keys(p.sets).filter(k => k !== c && !g.complete(p, k)).map(k => p.sets[k].cards).flat().sort((a, b) => a.value - b.value)[0];
      if (give) return { type: 'play', card: card.id, target: o.id, take: o.sets[c].cards[0].id, give: give.id };
    }
  }
  for (const a of ['hotel', 'house']) {
    card = find(a);
    if (card) {
      const c = g.completeColors(p).find(c => c !== 'rail' && c !== 'utility' && (a === 'house' ? !p.sets[c].house : p.sets[c].house && !p.sets[c].hotel));
      if (c) return { type: 'play', card: card.id, color: c };
    }
  }
  // 5) Payday early in the turn: more cards = more options
  card = find('passgo'); if (card && g.playsLeft >= 2) return { type: 'play', card: card.id };
  // 6) rent, timed: charge when it's worth it (big set, double up, or they have cash), otherwise hold the card
  const oppCash = opps.reduce((s, o) => s + cash(o), 0);
  if (oppCash > 0) {
    let best = null;
    for (const c of hand) if (c.type === 'rent') for (const col of c.colors) {
      const r = g.rent(p, col); if (!r) continue;
      const val = c.any ? Math.min(r, cash(leader) || cash(opps.slice().sort((a, b) => cash(b) - cash(a))[0])) : opps.reduce((s, o) => s + Math.min(r, cash(o)), 0);
      if (!best || val > best.val) best = { c, col, r, val };
    }
    const dbl = find('doublerent');
    const late = hand.length >= 6 || g.playsLeft === 1 || g.deck.length < 15;
    if (best && (best.r >= 3 || (dbl && best.r >= 2) || late)) {
      const m = { type: 'play', card: best.c.id, color: best.col };
      if (best.c.any) m.target = (cash(leader) >= Math.min(best.r, 2) ? leader : opps.slice().sort((a, b) => cash(b) - cash(a))[0]).id;
      if (dbl && g.playsLeft >= 2 && best.r >= 2) m.double = dbl.id;
      return m;
    }
    card = find('debt');
    if (card) { const t = cash(leader) >= 3 ? leader : opps.slice().sort((a, b) => cash(b) - cash(a))[0]; return { type: 'play', card: card.id, target: t.id }; }
    card = find('birthday'); if (card) return { type: 'play', card: card.id };
  }
  card = find('passgo'); if (card) return { type: 'play', card: card.id };
  // 7) bank: money first; keep a cushion so rent bills don't eat my sets
  const money = hand.filter(c => c.type === 'money').sort((a, b) => b.value - a.value)[0];
  if (money) return { type: 'bank', card: money.id };
  const junk = hand.filter(c => ['forced', 'doublerent', 'house', 'hotel', 'birthday', 'debt'].includes(c.action) && !(c.action === 'doublerent' && hand.some(x => x.type === 'rent')))
    .sort((a, b) => b.value - a.value)[0];
  if (junk && (sum(p.bank) < 6 || hand.length > 7)) return { type: 'bank', card: junk.id };
  if (hand.length > 7) { const x = hand.filter(c => c.type === 'rent' || c.action === 'sly').sort((a, b) => b.value - a.value)[0]; if (x) return { type: 'bank', card: x.id }; }
  const anyWild = hand.find(c => c.type === 'wild');
  if (anyWild) return { type: 'prop', card: anyWild.id, color: bestColor(g, p, anyWild.colors) };
  return { type: 'end' };
}

module.exports = { botMove, choosePay, LEVELS };
