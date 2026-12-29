// Deal Rush — rules engine (server-authoritative)
const COLORS = {
  brown:     { label: 'Brown',      hex: '#8a5a32', size: 2, rent: [1, 2],       value: 1, streets: ['Mudlark Lane', 'Cobble Row'] },
  lightblue: { label: 'Light Blue', hex: '#8fd3f4', size: 3, rent: [1, 2, 3],    value: 1, streets: ['Seaside Walk', 'Harbor View', 'Gull Street'] },
  pink:      { label: 'Pink',       hex: '#d6409a', size: 3, rent: [1, 2, 4],    value: 2, streets: ['Rose Court', 'Peony Place', 'Blossom Avenue'] },
  orange:    { label: 'Orange',     hex: '#f28c1e', size: 3, rent: [1, 3, 5],    value: 2, streets: ['Ember Road', 'Copper Way', 'Marigold Street'] },
  red:       { label: 'Red',        hex: '#e03131', size: 3, rent: [2, 3, 6],    value: 3, streets: ['Cardinal Blvd', 'Ruby Square', 'Scarlet Strand'] },
  yellow:    { label: 'Yellow',     hex: '#f5cf1b', size: 3, rent: [2, 4, 6],    value: 3, streets: ['Sunburst Avenue', 'Goldleaf Row', 'Lemon Grove'] },
  green:     { label: 'Green',      hex: '#21a35a', size: 3, rent: [2, 4, 7],    value: 4, streets: ['Fernwood Drive', 'Ivy Terrace', 'Evergreen Park'] },
  darkblue:  { label: 'Dark Blue',  hex: '#1d4ea8', size: 2, rent: [3, 8],       value: 4, streets: ['Sapphire Heights', 'Midnight Bay'] },
  rail:      { label: 'Railroad',   hex: '#2b2b2b', size: 4, rent: [1, 2, 3, 4], value: 2, streets: ['North Line', 'East Line', 'South Line', 'West Line'] },
  utility:   { label: 'Utility',    hex: '#a8d08d', size: 2, rent: [1, 2],       value: 2, streets: ['Power Works', 'Water Works'] },
};
const ALL = Object.keys(COLORS);
const ACTIONS = {
  dealbreaker: { name: 'Heist',      value: 5, n: 2 },
  nope:        { name: 'Nope!',      value: 4, n: 3 },
  sly:         { name: 'Swipe',      value: 3, n: 3 },
  forced:      { name: 'Swap',       value: 3, n: 3 },
  debt:        { name: 'Collect',    value: 3, n: 3 },
  birthday:    { name: 'Party Time', value: 2, n: 3 },
  passgo:      { name: 'Payday',     value: 1, n: 10 },
  house:       { name: 'House',      value: 3, n: 3 },
  hotel:       { name: 'Hotel',      value: 4, n: 2 },
  doublerent:  { name: 'Double Up',  value: 1, n: 2 },
};

const sum = a => a.reduce((s, c) => s + (c ? c.value || 0 : 0), 0);
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// Spell out what a payment was made of, so a bill paid with property (not cash) is clear in the log.
function paidWith(cards) {
  const cash = sum(cards.filter(c => c.type !== 'prop' && c.type !== 'wild' && !(c.type === 'action' && (c.action === 'house' || c.action === 'hotel'))));
  const rest = cards.filter(c => c.type === 'prop' || c.type === 'wild' || c.action === 'house' || c.action === 'hotel').map(c => `${label(c)} ${c.value}M`);
  return [cash ? `${cash}M from bank` : '', ...rest].filter(Boolean).join(' + ') || 'nothing';
}
function label(c) { return c.type === 'money' ? c.value + 'M' : c.type === 'prop' ? c.name : c.type === 'wild' ? 'a Wild' : c.type === 'rent' ? 'Rent' : c.name; }

function buildDeck() {
  let n = 0; const d = [];
  const add = (o, k = 1) => { for (let i = 0; i < k; i++) d.push({ id: 'c' + (n++), ...o }); };
  [[1, 6], [2, 5], [3, 3], [4, 3], [5, 2], [10, 1]].forEach(([v, k]) => add({ type: 'money', value: v, name: v + 'M' }, k));
  for (const [c, i] of Object.entries(COLORS)) i.streets.forEach(s => add({ type: 'prop', colors: [c], value: i.value, name: s }));
  [[['darkblue', 'green'], 4, 1], [['green', 'rail'], 4, 1], [['utility', 'rail'], 2, 1], [['lightblue', 'rail'], 4, 1],
   [['lightblue', 'brown'], 1, 1], [['pink', 'orange'], 2, 2], [['red', 'yellow'], 3, 2]]
    .forEach(([cs, v, k]) => add({ type: 'wild', colors: cs, value: v, name: 'Wild' }, k));
  add({ type: 'wild', colors: ALL, any: true, value: 0, name: 'Wild' }, 2);
  for (const [a, i] of Object.entries(ACTIONS)) add({ type: 'action', action: a, value: i.value, name: i.name }, i.n);
  [['darkblue', 'green'], ['red', 'yellow'], ['pink', 'orange'], ['lightblue', 'brown'], ['rail', 'utility']]
    .forEach(cs => add({ type: 'rent', colors: cs, value: 1, name: 'Rent' }, 2));
  add({ type: 'rent', colors: ALL, any: true, value: 3, name: 'Rent' }, 3);
  return d; // 106 cards
}

const waitsOn = b => b.stage === 'pay' ? b.targets[b.idx] : b.responder;
const PASS = 2; // how many cards everyone passes after the deal
class Game {
  // pass: 'left' or 'right'. Everyone hands cards to the player on that side before the first turn. track: keep win chances for the luck score (server only).
  // hold: a play that could be Noped always waits for letGo(), Nope! or not, so a pause never gives one away (the server does the timing).
  constructor(players, { pass = false, track = false, hold = false } = {}) {
    this.players = players.map(p => ({ id: p.id, name: p.name, bot: !!p.bot, hand: [], bank: [], sets: {}, dealt: [] }));
    this.deck = shuffle(buildDeck()); this.discard = []; this.log = []; this.fx = []; this.winner = null; this.pending = null;
    if (hold) this.hold = true;
    this.players.forEach(p => this.deal(p, 5));
    this.turn = Math.floor(Math.random() * this.players.length);
    if (track) require('./odds').open(this);
    if (pass) { this.phase = 'pass'; this.passes = {}; this.passTo = pass; this.say(`Pick ${PASS} cards to pass to your ${pass}`, 'big'); }
    else this.startTurn();
  }
  get cur() { return this.players[this.turn]; }
  P(id) { return this.players.find(p => p.id === id); }
  fxPush(o) { this.fxSeq = (this.fxSeq || 0) + 1; this.fx.push({ seq: this.fxSeq, ...o }); if (this.fx.length > 20) this.fx.shift(); if (this.odds) require('./odds').result(this, o); }
  say(s, k = '') { this.log.push({ n: this.turnNo || 0, s, k }); if (this.log.length > 400) this.log.shift(); }
  passedTo(p) { const n = this.players.length; return this.players[(this.players.indexOf(p) + (this.passTo === 'right' ? n - 1 : 1)) % n]; }
  // Everyone picks first; the cards only change hands once the last player has chosen.
  passCards(p, ids) {
    if (this.passes[p.id]) return 'You already passed';
    if (!Array.isArray(ids) || ids.length !== PASS || new Set(ids).size !== PASS || ids.some(id => !p.hand.find(c => c.id === id))) return `Pick exactly ${PASS} cards`;
    this.passes[p.id] = ids;
    if (this.players.some(x => !this.passes[x.id])) return;
    const moving = this.players.map(x => this.passes[x.id].map(id => this.takeHand(x, id)));
    this.players.forEach((x, i) => { const to = this.passedTo(x); to.hand.push(...moving[i]); to.got = { from: x.id, cards: moving[i].map(c => c.id) }; });
    this.say(`Everyone passed ${PASS} cards to their ${this.passTo}`, 'big');
    this.startTurn();
  }
  draw(p, k) {
    const was = this.odds && { hand: p.hand.slice(), deck: this.deck.slice(), discard: this.discard.slice() };
    this.take(p, k);
    if (was) require('./odds').drew(this, p, k, was);
  }
  take(p, k) {
    for (let i = 0; i < k; i++) {
      if (!this.deck.length) { this.deck = shuffle(this.discard); this.discard = []; }
      if (!this.deck.length) return;
      p.hand.push(this.deck.pop());
    }
  }
  // A draw nobody chose (opening hand, start of a turn) is remembered for the luck score; Payday's cards are not.
  deal(p, k) { const n = p.hand.length; this.draw(p, k); if (p.dealt) p.dealt.push(...p.hand.slice(n).map(c => c.id)); } // (games saved before this existed have no `dealt`)
  // Stalemate guard: real games end in ~8 rounds (max ~25 in 2,000 bot sims). If the cards lock up on
  // the table and nobody can finish, end after 60 rounds: most full sets wins, then most money on the table.
  stalemate() {
    const score = p => this.completeColors(p).length * 1000 + this.worth(p);
    const best = this.players.slice().sort((a, b) => score(b) - score(a))[0];
    this.winner = best.id; this.phase = 'over'; this.pending = null;
    this.say(`⏱️ The deck locked up after 60 rounds — ${best.name} wins on full sets and table value!`, 'big');
  }
  startTurn() { if ((this.turnNo || 0) >= 60 * this.players.length) return this.stalemate(); this.turnNo = (this.turnNo || 0) + 1; const p = this.cur; this.playsLeft = 3; this.phase = 'play'; this.deal(p, p.hand.length ? 2 : 5); this.say(`${p.name}'s turn`, 'turn'); }
  group(p, c) { return p.sets[c] || (p.sets[c] = { cards: [], house: null, hotel: null }); }
  complete(p, c) { const g = Object.hasOwn(COLORS, c) && p.sets[c]; return !!g && g.cards.length >= COLORS[c].size && g.cards.some(x => !x.any); }
  completeColors(p) { return ALL.filter(c => this.complete(p, c)); }
  hasNope(p) { return p.hand.some(c => c.action === 'nope'); }
  rent(p, c) {
    const g = p.sets[c]; if (!g || !g.cards.length) return 0;
    let r = COLORS[c].rent[Math.min(g.cards.length, COLORS[c].size) - 1];
    if (this.complete(p, c)) { if (g.house) r += 3; if (g.hotel) r += 4; }
    return r;
  }
  payable(p) {
    const out = [...p.bank];
    for (const c of Object.keys(p.sets)) { const g = p.sets[c]; out.push(...g.cards); if (g.house) out.push(g.house); if (g.hotel) out.push(g.hotel); }
    return out.filter(c => c.value > 0);
  }
  worth(p) { return sum(this.payable(p)); }
  takeHand(p, id) { const i = p.hand.findIndex(c => c.id === id); return i < 0 ? null : p.hand.splice(i, 1)[0]; }
  findPlaced(p, id) {
    for (const c of Object.keys(p.sets)) { const g = p.sets[c]; const i = g.cards.findIndex(x => x.id === id); if (i >= 0) return { c, g, i, card: g.cards[i] }; }
    return null;
  }
  removePlaced(p, id) { const f = this.findPlaced(p, id); if (!f) return null; f.g.cards.splice(f.i, 1); this.fix(p, f.c); return f.card; }
  fix(p, c) {
    const g = p.sets[c]; if (!g) return;
    if (!this.complete(p, c)) { if (g.hotel) { p.bank.push(g.hotel); g.hotel = null; } if (g.house) { p.bank.push(g.house); g.house = null; } }
    if (!g.cards.length && !g.house && !g.hotel) delete p.sets[c];
  }
  place(p, card, c) { card.color = c; this.group(p, c).cards.push(card); }
  checkWin() {
    if (this.winner) return;
    for (const p of this.players) if (this.completeColors(p).length >= 3) { this.winner = p.id; this.phase = 'over'; this.pending = null; this.say(`🏆 ${p.name} wins with 3 full sets!`, 'big'); return; }
  }
  // Unsettled bills and steals. Charging the whole table opens one bill per player, all at the same time.
  open() { const pd = this.pending; return pd ? (pd.bills || [pd]).filter(b => b.idx < b.targets.length) : []; }
  // what this player has to answer right now, if anything
  pendingFor(pid) { return this.open().find(b => waitsOn(b) === pid) || null; }
  // everyone the game is waiting for
  waiting() {
    if (this.phase === 'over') return [];
    if (this.phase === 'pass') return this.players.filter(p => !this.passes[p.id]).map(p => p.id);
    return this.pending ? [...new Set(this.open().map(waitsOn))] : [this.cur.id];
  }
  needs() { return this.waiting()[0] || null; }

  act(pid, m) {
    if (this.phase === 'over') return 'Game over';
    const p = this.P(pid); if (!p || !m) return 'Unknown player';
    const err = this._act(p, m) || null;
    if (!err && this.odds) require('./odds').moved(this);
    return err;
  }
  _act(p, m) {
    if (this.phase === 'pass') return m.type === 'pass' ? this.passCards(p, m.cards) : `Pass ${PASS} cards first`;
    if (m.type === 'respond') return this.respond(p, !!m.nope);
    if (m.type === 'pay') return this.pay(p, Array.isArray(m.cards) ? m.cards : []);
    if (this.cur !== p) return 'Not your turn';
    if (this.pending) return 'Waiting on other players';
    if (m.type === 'discard') {
      if (this.phase !== 'discard') return 'Nothing to discard';
      const need = p.hand.length - 7;
      if (!Array.isArray(m.cards) || new Set(m.cards).size !== need) return `Discard exactly ${need}`;
      if (m.cards.some(id => !p.hand.find(c => c.id === id))) return 'Card not in hand';
      m.cards.forEach(id => this.discard.push(this.takeHand(p, id)));
      this.say(`${p.name} discarded ${need}`);
      return this.next();
    }
    if (this.phase !== 'play') return 'Not now';
    if (m.type === 'end') return this.endTurn();
    if (m.type === 'move') {
      const f = this.findPlaced(p, m.card);
      if (!f || f.card.type !== 'wild') return 'Only wilds can be moved';
      if (!f.card.colors.includes(m.color) || f.c === m.color) return 'Pick another color';
      this.removePlaced(p, m.card); this.place(p, f.card, m.color);
      this.say(`${p.name} moved a Wild to ${COLORS[m.color].label}`);
      this.checkWin(); return;
    }
    if (this.playsLeft <= 0) return 'No plays left';
    const card = p.hand.find(c => c.id === m.card); if (!card) return 'Card not in hand';
    if (m.type === 'bank') {
      if (card.type === 'prop' || card.type === 'wild') return "Properties can't go in the bank";
      this.show(p, card, 'bank'); this.takeHand(p, card.id); p.bank.push(card); this.playsLeft--;
      this.say(`${p.name} banked ${card.type === 'money' ? card.value + 'M' : label(card) + ' as ' + card.value + 'M'}`);
      return this.after();
    }
    if (m.type === 'prop') {
      if (card.type !== 'prop' && card.type !== 'wild') return 'Not a property';
      const c = m.color || card.colors[0]; if (!card.colors.includes(c)) return 'Invalid color';
      this.show(p, card, 'prop'); this.takeHand(p, card.id); this.place(p, card, c); this.playsLeft--;
      this.say(`${p.name} played ${card.type === 'wild' ? 'a Wild as ' + COLORS[c].label : card.name}`);
      return this.after();
    }
    if (m.type === 'play') return this.playAction(p, card, m);
    return 'Unknown move';
  }
  show(p, card, how) { this.seq = (this.seq || 0) + 1; this.lastPlay = { seq: this.seq, by: p.id, card, how }; if (this.odds) require('./odds').shown(this, p.id, card, how); }
  spend(p, card) { this.show(p, card, 'play'); this.takeHand(p, card.id); this.discard.push(card); this.playsLeft--; }
  // The turn ends by itself after the third play, unless that player has a wild on the table: moving it is free, so they get to do it and end the turn themselves.
  after() { this.checkWin(); if (this.phase === 'over') return; if (!this.pending && this.playsLeft <= 0 && !Object.values(this.cur.sets).some(s => s.cards.some(c => c.type === 'wild'))) this.endTurn(); }
  endTurn() { if (this.cur.hand.length > 7) { this.phase = 'discard'; return; } this.next(); }
  next() { this.turn = (this.turn + 1) % this.players.length; this.startTurn(); }

  playAction(p, card, m) {
    const opp = m.target ? this.P(m.target) : null;
    const others = this.players.filter(x => x !== p).map(x => x.id);
    const okOpp = opp && opp !== p;
    if (card.type === 'rent') {
      const c = m.color;
      if (!card.colors.includes(c)) return 'Pick a color shown on the card';
      const base = this.rent(p, c); if (!base) return "You don't own any of that color";
      let dbl = null;
      if (m.double) {
        dbl = p.hand.find(x => x.id === m.double && x.action === 'doublerent');
        if (!dbl) return 'No Double Up card'; if (this.playsLeft < 2) return 'Double Up needs 2 plays';
      }
      if (card.any && !okOpp) return 'Pick a player';
      this.spend(p, card); if (dbl) this.spend(p, dbl);
      const amount = base * (dbl ? 2 : 1);
      this.say(`${p.name} charged ${amount}M rent on ${COLORS[c].label}${dbl ? ' (doubled!)' : ''}${card.any ? ' to ' + opp.name : ''}`);
      return this.startPending('pay', p, card.any ? [opp.id] : others, { amount, reason: 'rent' });
    }
    switch (card.action) {
      case 'passgo': this.show(p, card, 'play'); this.takeHand(p, card.id); this.playsLeft--; this.draw(p, 2); this.discard.push(card); // draw first so Payday can't redraw itself
        this.say(`${p.name} played Payday and drew 2`); return this.after();
      case 'birthday': this.spend(p, card); this.say(`${p.name} threw a Party — everyone pays 2M`); return this.startPending('pay', p, others, { amount: 2, reason: 'party' });
      case 'debt':
        if (!okOpp) return 'Pick a player';
        this.spend(p, card); this.say(`${p.name} is collecting 5M from ${opp.name}`); return this.startPending('pay', p, [opp.id], { amount: 5, reason: 'collect' });
      case 'sly': {
        if (!okOpp) return 'Pick a player';
        const f = this.findPlaced(opp, m.take); if (!f) return 'Pick one of their properties';
        if (this.complete(opp, f.c)) return "Can't take from a complete set";
        this.spend(p, card); this.say(`${p.name} is swiping ${f.card.type === 'wild' ? 'a Wild' : f.card.name} from ${opp.name}`);
        return this.startPending('sly', p, [opp.id], { take: m.take });
      }
      case 'forced': {
        if (!okOpp) return 'Pick a player';
        const f = this.findPlaced(opp, m.take); if (!f) return 'Pick one of their properties';
        if (this.complete(opp, f.c)) return "Can't take from a complete set";
        const g = this.findPlaced(p, m.give); if (!g) return 'Pick one of your properties to give';
        this.spend(p, card); this.say(`${p.name} wants to swap with ${opp.name}`);
        return this.startPending('forced', p, [opp.id], { take: m.take, give: m.give });
      }
      case 'dealbreaker':
        if (!okOpp) return 'Pick a player';
        if (!this.complete(opp, m.color)) return 'Pick a complete set';
        this.spend(p, card); this.say(`💥 ${p.name} is pulling a Heist on ${opp.name}'s ${COLORS[m.color].label} set!`, 'big');
        return this.startPending('deal', p, [opp.id], { color: m.color });
      case 'house': case 'hotel': {
        const c = m.color, g = p.sets[c];
        if (!this.complete(p, c) || c === 'rail' || c === 'utility') return 'Needs a complete set (not railroad/utility)';
        if (card.action === 'house' && g.house) return 'Already has a house';
        if (card.action === 'hotel' && (!g.house || g.hotel)) return 'Needs a house and no hotel';
        this.show(p, card, 'play'); this.takeHand(p, card.id); g[card.action] = card; this.playsLeft--;
        this.say(`${p.name} built a ${card.name} on ${COLORS[c].label}`); return this.after();
      }
      default: return 'This card can only be banked';
    }
  }

  startPending(kind, p, targets, data) {
    this.uid = (this.uid || 0) + 1;
    const bill = to => ({ uid: this.uid, kind, actor: p.id, targets: to, idx: 0, ...data, blocked: false, responder: null, stage: null });
    this.pending = bill(targets);
    if (kind === 'pay' && targets.length > 1) this.pending.bills = targets.map(t => { this.uid++; return bill([t]); });
    for (const b of this.open()) this.advance(b);
    this.settle();
  }
  advance(pd) {
    while (this.phase !== 'over' && pd.idx < pd.targets.length) {
      const t = this.P(pd.targets[pd.idx]);
      pd.blocked = false; pd.responder = t.id; pd.stage = 'respond';
      if (this.hold || this.hasNope(t)) return;
      if (this.resolve(pd)) return;
    }
  }
  // move on once nobody owes an answer
  settle() {
    // someone who just used their last Nope! can't answer their other bills with it
    if (!this.hold) for (const b of this.open()) if (this.phase !== 'over' && b.stage === 'respond' && !this.hasNope(this.P(b.responder)) && !this.resolve(b)) this.advance(b);
    if (this.phase === 'over' || this.open().length) return;
    this.pending = null; this.after();
  }
  // the wait is over and nobody said Nope!: this bill or steal goes ahead
  letGo(uid) {
    const pd = this.open().find(b => b.uid === uid && b.stage === 'respond'); if (!pd || this.phase === 'over') return;
    if (!this.resolve(pd)) this.advance(pd);
    this.settle(); if (this.odds) require('./odds').moved(this);
  }
  respond(p, nope) {
    const pd = this.pendingFor(p.id);
    if (!pd || pd.stage !== 'respond') return 'Not waiting on you';
    if (nope) {
      const c = p.hand.find(x => x.action === 'nope'); if (!c) return 'No Nope! card';
      this.show(p, c, 'play'); this.takeHand(p, c.id); this.discard.push(c);
      this.pending.nopes = (this.pending.nopes || 0) + 1;
      pd.blocked = !pd.blocked; this.say(`✋ ${p.name} played Nope!`, 'big');
      const t = pd.targets[pd.idx]; pd.responder = p.id === t ? pd.actor : t;
      if (this.hold || this.hasNope(this.P(pd.responder))) return this.settle();
    }
    if (!this.resolve(pd)) this.advance(pd);
    this.settle();
  }
  resolve(pd) { // returns true if waiting on a payment
    const t = this.P(pd.targets[pd.idx]), a = this.P(pd.actor);
    if (pd.blocked) { this.say(`…blocked! ${t.name} is safe`); this.fxPush({ kind: 'blocked', from: a.id, to: t.id }); pd.idx++; return false; }
    if (pd.kind === 'pay') {
      const pay = this.payable(t), tot = sum(pay);
      if (!tot) { this.say(`${t.name} has nothing to pay`); pd.idx++; return false; }
      // short, or needs every last card to cover it: nothing to choose, so it all goes by itself
      if (tot - Math.min(...pay.map(c => c.value)) < pd.amount) { this.fxPush({ kind: 'pay', from: t.id, to: a.id, amount: tot, cards: pay.slice(0, 8) }); this.transfer(t, a, pay.map(c => c.id)); this.say(`${t.name} paid everything they had (${tot}M: ${paidWith(pay)})`); pd.idx++; this.checkWin(); return false; }
      pd.stage = 'pay'; return true;
    }
    if (pd.kind === 'sly') { const c = this.removePlaced(t, pd.take); if (c) { this.place(a, c, c.color); this.fxPush({ kind: 'steal', from: t.id, to: a.id, cards: [c] }); } this.say(`${a.name} swiped it`); }
    if (pd.kind === 'forced') {
      const c1 = this.removePlaced(t, pd.take), c2 = this.removePlaced(a, pd.give);
      if (c1) this.place(a, c1, c1.color); if (c2) this.place(t, c2, c2.color); this.fxPush({ kind: 'swap', from: t.id, to: a.id, cards: [c1, c2].filter(Boolean) }); this.say('Swap done');
    }
    if (pd.kind === 'deal') {
      const g = t.sets[pd.color];
      if (g) {
        delete t.sets[pd.color]; const ag = this.group(a, pd.color); this.fxPush({ kind: 'heist', from: t.id, to: a.id, color: pd.color, cards: g.cards.slice() });
        g.cards.forEach(c => this.place(a, c, pd.color));
        for (const k of ['house', 'hotel']) if (g[k]) { if (!ag[k]) ag[k] = g[k]; else a.bank.push(g[k]); }
        this.say(`${a.name} stole the ${COLORS[pd.color].label} set!`);
      }
    }
    pd.idx++; this.checkWin(); return false;
  }
  pay(p, ids) {
    const pd = this.pendingFor(p.id);
    if (!pd || pd.stage !== 'pay') return 'Not your payment';
    const all = this.payable(p), map = new Map(all.map(c => [c.id, c]));
    const sel = [...new Set(ids)].map(id => map.get(id)); if (sel.some(x => !x)) return 'Invalid card';
    const tot = sum(sel);
    if (tot < pd.amount && sel.length < all.length) return `You need to pay at least ${pd.amount}M`;
    const a = this.P(pd.actor);
    this.fxPush({ kind: 'pay', from: p.id, to: a.id, amount: tot, cards: sel.slice(0, 8) }); this.transfer(p, a, sel.map(c => c.id));
    this.say(`${p.name} paid ${a.name} ${tot}M (${paidWith(sel)})`);
    pd.idx++; this.checkWin(); if (this.phase === 'over') return;
    this.advance(pd); this.settle();
  }
  transfer(from, to, ids) {
    const set = new Set(ids);
    for (const c of Object.keys(from.sets)) { // buildings first
      const g = from.sets[c];
      for (const k of ['hotel', 'house']) if (g[k] && set.has(g[k].id)) { to.bank.push(g[k]); set.delete(g[k].id); g[k] = null; }
      if (g.hotel && !g.house) { from.bank.push(g.hotel); g.hotel = null; }
      this.fix(from, c);
    }
    for (const id of [...set]) { const card = this.removePlaced(from, id); if (card) { this.place(to, card, card.color); set.delete(id); } }
    for (const id of [...set]) { const i = from.bank.findIndex(c => c.id === id); if (i >= 0) to.bank.push(from.bank.splice(i, 1)[0]); }
  }

  view(pid) { // `pending` and `needs` are from this player's side; `waiting` is everyone the table waits for
    const waiting = this.waiting(), me = this.P(pid) || { hand: [] }, passed = this.phase === 'pass' && this.passes[pid] || [];
    return {
      players: this.players.map(p => ({ id: p.id, name: p.name, bot: p.bot, handCount: p.hand.length, bank: p.bank, sets: p.sets, complete: this.completeColors(p) })),
      hand: me.hand.filter(c => !passed.includes(c.id)), got: me.got || null, passTo: this.passTo,
      turn: this.cur.id, playsLeft: this.playsLeft, phase: this.phase, pending: this.pendingFor(pid) || this.pending,
      log: this.log.slice(-200), turnNo: this.turnNo, deckCount: this.deck.length, discardTop: this.discard[this.discard.length - 1] || null,
      winner: this.winner, needs: waiting.includes(pid) ? pid : waiting[0] || null, waiting, lastPlay: this.lastPlay || null, fx: this.fx.slice(-8), fxSeq: this.fxSeq || 0,
    };
  }
}

module.exports = { Game, COLORS, ALL, ACTIONS, PASS, sum, buildDeck };
