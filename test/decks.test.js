const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Game } = require('../game');
const { deckTitles, currencies, artSlot, propertyNames } = require('../public/decks');

const game = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
const cards = [...game.deck, ...game.players.flatMap(p => p.hand)];
const illustrated = cards.filter(c => c.type !== 'money');
assert.equal(illustrated.length, 86);
assert.equal(new Set(illustrated.map(artSlot)).size, illustrated.length);
for (const card of illustrated) {
  const slot = artSlot(card);
  assert.equal(slot, Number(card.id.slice(1)) - 20);
  if (card.type === 'prop') {
    assert.equal(propertyNames[slot], card.name);
    assert.equal(artSlot({ ...card, id: undefined }), slot);
  }
  assert.equal(artSlot({ ...card, artId: card.id, id: undefined }), slot);
}
assert.notEqual(artSlot({ id: 'ypay1', action: 'passgo' }), artSlot({ id: 'ypay2', action: 'passgo' }));
for (const theme of ['stars', 'realms', 'magic']) {
  const titles = illustrated.map(card => deckTitles[theme][artSlot(card)]);
  assert(titles.every(title => title && title.trim()), theme);
  assert.equal(new Set(titles).size, illustrated.length, theme);
  assert(currencies[theme] && currencies[theme].trim(), theme);
  const board = fs.readFileSync(require.resolve(`../public/decks/${theme}-board.webp`));
  assert.equal(board.toString('ascii', 8, 12), 'WEBP');
  for (let sheet = 0; sheet < 6; sheet++) {
    const file = fs.readFileSync(require.resolve(`../public/decks/${theme}-${sheet}.webp`));
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
  }
}
console.log('Illustrated deck tests passed');

// Card art picks: every copy in a group shows the chosen picture; bad picks fall back.
{
  const { ART_GROUPS, artGroup, pickedSlot } = require('../public/decks');
  const { Game } = require('../game');
  const deck = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  const cards = [...deck.deck, ...deck.players.flatMap(p => p.hand)];
  for (const g of ART_GROUPS) {
    const copies = cards.filter(c => artGroup(c) === g.key);
    assert.ok(copies.length, 'group has cards: ' + g.key);
    if (g.key[0] !== 'm') for (const c of copies) assert.ok(g.slots.includes(artSlot(c)), g.key + ' covers ' + c.id);
    const want = g.slots[g.slots.length - 1];
    for (const c of copies) assert.equal(pickedSlot(c, { [g.key]: want }), want);
    for (const c of copies) assert.equal(pickedSlot(c, { [g.key]: 9999 }), artSlot(c));
  }
  // Every saved choice must be a real picture of its own group.
  const { ART_CHOICE } = require('../public/decks');
  for (const [theme, picks] of Object.entries(ART_CHOICE)) {
    assert.ok(deckTitles[theme], 'known theme ' + theme);
    for (const [key, slot] of Object.entries(picks)) assert.ok(ART_GROUPS.find(g => g.key === key)?.slots.includes(slot), theme + ' ' + key);
  }
}
console.log('card art picks ok');
