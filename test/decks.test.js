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
