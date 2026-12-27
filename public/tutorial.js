// Deal Rush — "Learn to play": a scripted hand vs one bot, played on the real rules engine, no server.
// Shared by the browser (app.js runs it) and test/tutorial.test.js (plays it start to finish).
(function (root) {
  const YOU = 'you', AVA = 'ava';
  const C = {}; // every card in the tutorial, by id
  const card = (id, o) => (C[id] = { id, ...o });
  const money = (id, v) => card(id, { type: 'money', value: v, name: v + 'M' });
  const prop = (id, color, name, v) => card(id, { type: 'prop', colors: [color], value: v, name });
  const act = (id, action, name, v) => card(id, { type: 'action', action, name, value: v });
  // yours
  money('y2', 2); money('y1', 1); money('y3', 3); money('y1b', 1); money('y4', 4); money('y5', 5); money('y2b', 2);
  prop('ysap', 'darkblue', 'Sapphire Heights', 4); prop('ymid', 'darkblue', 'Midnight Bay', 4);
  prop('ymari', 'orange', 'Marigold Street', 2);
  prop('yfern', 'green', 'Fernwood Drive', 4); prop('yivy', 'green', 'Ivy Terrace', 4); prop('yever', 'green', 'Evergreen Park', 4);
  prop('ylemon', 'yellow', 'Lemon Grove', 3);
  card('yrent', { type: 'rent', colors: ['darkblue', 'green'], value: 1, name: 'Rent' });
  card('ywild', { type: 'wild', colors: ['pink', 'orange'], value: 2, name: 'Wild' });
  act('ynope', 'nope', 'Nope!', 4); act('ysly', 'sly', 'Swipe', 3);
  act('ypay1', 'passgo', 'Payday', 1); act('ypay2', 'passgo', 'Payday', 1);
  // Ava's
  prop('aember', 'orange', 'Ember Road', 2); prop('acopper', 'orange', 'Copper Way', 2);
  prop('arose', 'pink', 'Rose Court', 2); prop('apeony', 'pink', 'Peony Place', 2); prop('acobble', 'brown', 'Cobble Row', 1);
  money('a10', 10); money('a1', 1); money('a3', 3); money('a2', 2);
  act('aheist', 'dealbreaker', 'Heist', 5); act('aparty', 'birthday', 'Party Time', 2);

  // Who draws what, in order (the engine draws from the end of the deck, so this list is reversed below)
  const DRAWS = [
    'ysly', 'ymari',        // your turn 1
    'a1', 'a3',             // Ava turn 1
    'yfern', 'y4',          // your turn 2
    'arose', 'acobble',     // Ava turn 2
    'ypay1', 'ypay2',       // your turn 3
    'yivy', 'ywild',        // Payday #1
    'yever', 'y2b',         // Payday #2
    'apeony', 'a2',         // Ava turn 3
    'y5', 'ylemon',         // your turn 4
  ];
  // Ava's moves, in order (she's a scripted bot here)
  const AVA_MOVES = [
    { type: 'prop', card: 'aember', color: 'orange' }, { type: 'prop', card: 'acopper', color: 'orange' }, { type: 'bank', card: 'a10' },
    { type: 'pay', cards: ['a10'] },                                    // your 8M rent
    { type: 'play', card: 'aheist', target: YOU, color: 'darkblue' },   // you Nope it
    { type: 'play', card: 'aparty' }, { type: 'bank', card: 'a3' },
    { type: 'prop', card: 'arose', color: 'pink' }, { type: 'prop', card: 'apeony', color: 'pink' }, { type: 'bank', card: 'a2' },
  ];

  function setup(Engine, names = {}) {
    const g = new Engine.Game([{ id: YOU, name: names.you || 'You' }, { id: AVA, name: 'Ava', bot: true }]);
    const pick = id => JSON.parse(JSON.stringify(C[id]));
    g.players[0].hand = ['y2', 'ysap', 'ymid', 'yrent', 'ynope', 'y1', 'y3', 'y1b'].map(pick);
    g.players[1].hand = ['aember', 'acopper', 'a10', 'aheist', 'aparty'].map(pick);
    g.players.forEach(p => { p.bank = []; p.sets = {}; });
    g.deck = DRAWS.slice().reverse().map(pick);
    g.discard = []; g.log = []; g.fx = []; g.turn = 0; g.turnNo = 0; g.pending = null; g.winner = null; g.lastPlay = null;
    g.startTurn();
    g.avaQueue = AVA_MOVES.map(m => JSON.parse(JSON.stringify(m)));
    return g;
  }
  // Ava's next move: the script, or a safe fallback if something went off-script
  function avaMove(g) {
    const pd = g.pending, p = g.P(AVA);
    const next = g.avaQueue[0];
    if (next) {
      const fits = pd ? (pd.stage === 'pay' ? next.type === 'pay' : false) : next.type !== 'pay';
      if (fits) { g.avaQueue.shift(); return next; }
    }
    if (pd) return pd.stage === 'pay' ? { type: 'pay', cards: p.bank.map(c => c.id).concat(p.bank.length ? [] : g.payable(p).map(c => c.id)) } : { type: 'respond', nope: false };
    if (g.phase === 'discard') return { type: 'discard', cards: p.hand.slice(0, p.hand.length - 7).map(c => c.id) };
    return { type: 'end' };
  }

  const P = (g, id) => g.P(id);
  const has = (g, id, color) => !!(P(g, id).sets[color] && P(g, id).sets[color].cards.length);
  const inHand = (g, cid) => P(g, YOU).hand.some(c => c.id === cid);
  const yourTurn = g => g.needs() === YOU && !g.pending && g.phase === 'play' && g.cur.id === YOU;
  const GREEN = ['yfern', 'yivy', 'yever'];

  // Steps. text: coach line. target: what to highlight ('#cid' = that card wherever it is, or a CSS selector).
  // ready(g): show the step only once this is true (until then the coach says "watch Ava").
  // choose: the choice to make once the card is raised. then: the coach line while it is raised.
  // done(g): the step is finished when this turns true (no done = a Next button).
  // allow(move, g): which of your moves are allowed now (true, or a hint to show).
  // demo: the move the test plays for you.
  const STEPS = [
    { title: 'Welcome to Deal Rush!', text: 'Be the first to collect <b>3 full property sets</b> of different colors. This quick game against Ava (a bot) shows you everything. Tap Next.' },
    { title: 'Your hand', text: 'These are your cards. Every turn you draw 2, then play <b>up to 3 cards</b>.', target: '.t-held' },
    { title: '3 plays per turn', text: 'This counts your plays. Each card you play uses one.', target: '.t-plays' },
    { title: 'Bank some cash', text: 'Swipe the <b>2M</b> cash card up (or tap it).', then: 'Now press the <b>green check</b>. Banked cash pays your bills later.',
      target: '#y2', done: g => P(g, YOU).bank.length > 0,
      allow: m => m.type === 'bank' && C[m.card] && C[m.card].type === 'money' || 'Bank a cash card: swipe it up, then press the green check.', demo: { type: 'bank', card: 'y2' } },
    { title: 'Play a property', text: 'Swipe up <b>Sapphire Heights</b> (dark blue), then press the check.',
      target: '#ysap', done: g => has(g, YOU, 'darkblue'),
      allow: m => m.type === 'prop' && (m.card === 'ysap' || m.card === 'ymid') || 'Play Sapphire Heights.', demo: { type: 'prop', card: 'ysap', color: 'darkblue' } },
    { title: 'Finish a set', text: 'Dark Blue needs only 2 cards. Play <b>Midnight Bay</b> to complete it!',
      target: '#ymid', done: g => g.complete(P(g, YOU), 'darkblue'),
      allow: m => m.type === 'prop' && (m.card === 'ysap' || m.card === 'ymid') || 'Play Midnight Bay.', demo: { type: 'prop', card: 'ymid', color: 'darkblue' } },
    { title: '⭐ 1 set down, 2 to go', text: "That was your 3rd play, so your turn ended on its own. Now it's Ava's turn. Watch what she does.",
      target: '.t-seat', done: g => yourTurn(g) && g.turnNo >= 3 },
    { title: 'Charge rent', text: 'Your turn again. Swipe up the <b>Rent</b> card. A full Dark Blue set earns <b>8M</b>, and Ava has to pay.',
      target: '#yrent', then: 'This shows who pays and how much. Press the <b>green check</b> to charge it.', done: g => !g.pending && P(g, YOU).bank.some(c => c.id === 'a10'),
      allow: m => m.type === 'play' && m.card === 'yrent' || 'Swipe up the Rent card, then press the green check.', demo: { type: 'play', card: 'yrent', color: 'darkblue' } },
    { title: 'No change given', text: 'Ava paid with her <b>10M</b> bill. Bills never give change, so you keep all 10M. That is why small bills in the bank are handy.',
      target: '[data-mine-bank]' },
    { title: 'Steal with Swipe', text: "Swipe takes one property that isn't in a full set. Raise your <b>Swipe</b> card to take Ava's <b>Ember Road</b>.", then: 'Tap <b>Ember Road</b>, then press the <b>green check</b>.',
      target: '#ysly', choose: '[data-v="aember"]', done: g => has(g, YOU, 'orange'),
      allow: m => m.type === 'play' && m.card === 'ysly' && (m.take === 'aember' || m.take === 'acopper') || "Use Swipe on one of Ava's orange cards.", demo: { type: 'play', card: 'ysly', target: AVA, take: 'aember' } },
    { title: 'Last play', text: 'One play left. Put down <b>Marigold Street</b>. Your Orange set is now 2 of 3.',
      target: '#ymari', done: g => (P(g, YOU).sets.orange || { cards: [] }).cards.length >= 2,
      allow: m => m.type === 'prop' && m.card === 'ymari' || 'Play Marigold Street.', demo: { type: 'prop', card: 'ymari', color: 'orange' } },
    { title: 'Heist! Say Nope!', text: "Ava played a <b>Heist</b> to steal your whole Dark Blue set! You're holding a <b>Nope!</b> card. Tap <b>Play Nope!</b> to cancel it.",
      ready: g => g.pending && g.pending.kind === 'deal' && g.needs() === YOU, target: '.ask .btn.primary', done: g => !inHand(g, 'ynope'),
      allow: m => m.type === 'respond' && m.nope || 'Save your set: tap Play Nope!', demo: { type: 'respond', nope: true } },
    { title: 'Pay the bill', text: 'Blocked! Now Ava threw a <b>Party</b>: everyone pays her 2M. Tap your <b>2M</b> bill, then the <b>green check</b>.',
      ready: g => g.pending && g.pending.kind === 'pay' && g.needs() === YOU, target: '.prompt [data-cid="y2"]',
      done: g => !(g.pending && g.pending.kind === 'pay' && g.pending.targets.includes(YOU)),
      allow: m => m.type === 'pay' || 'Pick cards to pay with, then press the green check.', demo: { type: 'pay', cards: ['y2'] } },
    { title: 'Payday', text: 'Your turn. <b>Payday</b> lets you draw 2 extra cards. Play <b>both</b> Payday cards.',
      ready: yourTurn, target: g => inHand(g, 'ypay1') ? '#ypay1' : '#ypay2', done: g => !inHand(g, 'ypay1') && !inHand(g, 'ypay2'),
      allow: m => m.type === 'play' && (m.card === 'ypay1' || m.card === 'ypay2') || 'Play your Payday cards.', demo: [{ type: 'play', card: 'ypay1' }, { type: 'play', card: 'ypay2' }] },
    { title: 'Wild card', text: 'You drew a <b>Wild</b>. Play it as <b>Orange</b> to finish your second set!',
      target: '#ywild', choose: '[data-v="orange"]', then: 'Pick <b>Orange</b>, then press the <b>green check</b>.', done: g => g.complete(P(g, YOU), 'orange'),
      allow: m => m.type === 'prop' && m.card === 'ywild' && m.color === 'orange' || 'Play the Wild as Orange.', demo: { type: 'prop', card: 'ywild', color: 'orange' } },
    { title: 'End your turn', text: 'That was your third play. With a <b>Wild</b> on the table your turn stays open, so you can still move it to another color for free. Yours is in the right place: tap <b>End turn</b>.',
      ready: g => yourTurn(g) && g.playsLeft <= 0, target: '.t-plays + .btn', done: g => g.phase === 'discard',
      allow: m => m.type === 'end' || 'Leave the Wild in Orange and tap End turn.', demo: { type: 'end' } },
    { title: 'Hand limit', text: 'You must end your turn with <b>7 cards or fewer</b>. You have 8, so tap <b>1 cash card</b> to throw away, then the <b>green check</b>. Keep your green cards!',
      ready: g => g.phase === 'discard' && g.cur.id === YOU, target: '.t-held', done: g => g.phase !== 'discard',
      allow: m => m.type === 'discard' && m.cards.every(id => C[id] && C[id].type !== 'prop') || "Discard a cash card, not a property you'll need.", demo: { type: 'discard', cards: ['y1'] } },
    { title: 'Go for the win', text: 'Two full sets! Green needs 3 cards and you have them all: play <b>Fernwood Drive</b>, <b>Ivy Terrace</b> and <b>Evergreen Park</b>.',
      ready: yourTurn, target: g => '#' + (GREEN.find(id => inHand(g, id)) || 'yfern'), done: g => g.winner === YOU,
      allow: m => m.type === 'prop' && GREEN.includes(m.card) || 'Play your green properties.', demo: GREEN.map(id => ({ type: 'prop', card: id, color: 'green' })) },
  ];

  const api = { YOU, AVA, CARDS: C, setup, avaMove, STEPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DR_TUTORIAL = api;
})(typeof window !== 'undefined' ? window : globalThis);
