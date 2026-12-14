// Plays the "Learn to play" tutorial start to finish on the real rules engine, doing what the coach asks.
// Run: node test/tutorial.test.js
const Engine = require('../game'), T = require('../public/tutorial');
const fail = msg => { console.error('FAILED:', msg); process.exit(1); };
const g = T.setup(Engine);
const runAva = () => { let n = 0; while (g.needs() === T.AVA && g.phase !== 'over' && n++ < 50) { const e = g.act(T.AVA, T.avaMove(g)); if (e) fail('Ava move rejected: ' + e); } };
const resolve = (x, g) => typeof x === 'function' ? x(g) : x;
T.STEPS.forEach((s, i) => {
  runAva();
  if (s.ready && !s.ready(g)) fail(`step ${i} (${s.title}) never became ready`);
  if (!s.done) return; // an info step: the player taps Next
  if (!s.demo) { if (!s.done(g)) fail(`watch step ${i} (${s.title}) never finished`); return; } // watching Ava
  if (s.done(g)) fail(`step ${i} (${s.title}) was already done before the player acted`);
  if (resolve(s.target, g) === undefined) fail(`step ${i} has no target`);
  for (const m of [].concat(s.demo)) {
    const ok = s.allow(m, g); if (ok !== true) fail(`step ${i} (${s.title}) refuses its own demo: ${ok}`);
    const e = g.act(T.YOU, m); if (e) fail(`step ${i} (${s.title}) demo move rejected: ${e}`);
  }
  if (!s.done(g)) runAva(); // e.g. Ava pays your rent
  if (!s.done(g)) fail(`step ${i} (${s.title}) not done after its moves`);
  if (s.title === 'Last play' && g.P(T.YOU).hand.length > 7) fail('hand limit hit too early');
});
// off-script moves are refused with a hint
const nopeStep = T.STEPS.find(s => s.title === 'Heist! Say Nope!');
if (nopeStep.allow({ type: 'respond', nope: false }) === true) fail('tutorial lets you skip the Nope!');
const limit = T.STEPS.find(s => s.title === 'Hand limit');
if (limit.allow({ type: 'discard', cards: ['yfern'] }) === true) fail('tutorial lets you discard a green property');
if (g.winner !== T.YOU || g.completeColors(g.P(T.YOU)).length !== 3) fail('you did not win with 3 sets');
if (g.log.some(l => /discarded/.test(l.s)) !== true) fail('the hand-limit discard never happened');
console.log(`tutorial test passed: ${T.STEPS.length} steps, won on turn ${g.turnNo}`);
