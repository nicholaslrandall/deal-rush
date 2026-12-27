// Luck score: how often each player would win with the cards they were dealt, if everybody played equally well.
// It looks at the average quality of the cards, not how many there were: the winner always gets an extra turn, and that isn't luck.
// Payday draws don't count either, because playing Payday is a choice. Card values come from bot games: run `node tools/fit-luck.js` to redo them.
const { COLORS, buildDeck } = require('./game');
const KINDS = ['cash', 'prop', 'wild', 'any', 'dealbreaker', 'nope', 'sly', 'forced', 'debt', 'birthday', 'passgo', 'house', 'hotel', 'doublerent', 'rent', 'rentany', 'sets'];
const WEIGHTS = [-0.01, 0.05, 0.19, 0.56, 1.47, 0.51, 0.36, -0.02, 0.34, 0.55, 0.24, -0.17, -0.08, 0.14, 0.52, 0.24, 0.68];
const CARD = new Map(buildDeck().map(c => [c.id, c]));
const kind = c => c.type === 'money' ? 'cash' : c.type === 'wild' ? (c.any ? 'any' : 'wild') : c.type === 'rent' ? (c.any ? 'rentany' : 'rent') : c.type === 'prop' ? 'prop' : c.action;

// what one player was dealt, as numbers: cards of each kind per 16 dealt, plus how close the properties came to three sets
function features(ids) {
  const v = KINDS.map(() => 0), own = {};
  for (const id of ids) { const c = CARD.get(id); v[KINDS.indexOf(kind(c))] += c.type === 'money' ? c.value / 3 : 1; if (c.type === 'prop') own[c.colors[0]] = (own[c.colors[0]] || 0) + 1; }
  v[KINDS.indexOf('sets')] = Object.keys(own).map(c => Math.min(1, own[c] / COLORS[c].size) ** 2).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  return v.map(x => x * 16 / Math.max(1, ids.length));
}
function chances(rows, w = WEIGHTS) {
  const s = rows.map(v => v.reduce((a, x, i) => a + x * w[i], 0)), top = Math.max(...s), e = s.map(x => Math.exp(x - top)), all = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / all);
}
// { player id: expected wins }, adding up to 1. Null when the deal wasn't recorded (a game started before this existed).
function expectedWins(g) {
  if (!g.players.every(p => p.dealt && p.dealt.length)) return null;
  const c = chances(g.players.map(p => features(p.dealt)));
  return Object.fromEntries(g.players.map((p, i) => [p.id, c[i]]));
}
module.exports = { KINDS, features, chances, expectedWins };
