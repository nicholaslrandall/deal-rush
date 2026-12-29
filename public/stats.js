// The full game stats, opened from the scoreboard once a game is over. Everything comes from `lobby.story` (story() in odds.js):
// a log of every draw and play with what it did to each player's chance to win. Uses the helpers in app.js.
const LINE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b']; // one color per seat, checked for color blindness on the dark sheet
const signed = n => (n = Math.round(n), (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n)), pct = n => Math.round(n) + '%';
const STATS = { tab: 'overview', who: 0 };
function verdict(p) {
  const say = (n, good, bad, mid) => n >= 8 ? good : n <= -8 ? bad : mid;
  return [say(p.cards, 'Good cards', 'Bad cards', 'Average cards'), say(p.timing, 'good timing', 'bad timing', 'normal timing'), say(p.draws, 'others drew badly', 'others drew well', '')].filter(Boolean).join(', ');
}
// a card's name, with the colors of a wild or Rent card
const cardName = c => (c.type === 'wild' || c.type === 'rent') && !c.any ? `${handName(c)} (${c.colors.map(k => COLORS[k].label).join('/')})` : c.any ? `${handName(c)} (any color)` : handName(c);
// names and chances the tabs share: `at` is everyone's chance right after each entry of the log
function statsData() {
  const { log, cards, parts } = lobby.story, ps = V.players, n = ps.length, now = ps.map(() => 100 / n);
  const at = log.map(e => { e.d.forEach((x, i) => now[i] += x); return now.map(x => Math.max(0, Math.min(100, x))); });
  return { log, cards, parts, ps, n, at, card: id => cardName(cards[id]), list: ids => ids.map(id => cardName(cards[id])).join(', '), turnOf: t => log.find(e => e.t === t && e.how === 'draw') };
}
const cls = x => Math.round(x) >= 5 ? 'up' : Math.round(x) <= -5 ? 'down' : '';
const deltas = (D, e) => e.d.map((x, i) => `<td class="${cls(x)}">${Math.round(x) ? signed(x) : '·'}</td>`).join('');
const heads = D => D.ps.map((p, i) => `<th scope="col"><i class="key" style="background:${LINE[i]}"></i>${esc(p.name)}</th>`).join('');

// one line of the log in words
function says(D, e, plain) {
  const nm = i => plain ? D.ps[i].name : esc(D.ps[i].name), ls = ids => plain ? D.list(ids) : `<b>${esc(D.list(ids))}</b>`;
  if (e.how === 'deal') return 'Opening hands and who goes first';
  if (e.how === 'pass') return 'Everyone passed 3 cards';
  if (e.how === 'move') return 'Moved a wild';
  if (e.how === 'end') return 'Ended the turn';
  const extra = (e.x || []).map(([i, id]) => ` ${i === e.by ? 'with' : `· ${nm(i)} answered with`} ${ls([id])}`).join('');
  const got = (e.r || []).map(r => r.k === 'pay' ? `${nm(r.f)} paid ${r.m}M` : r.k === 'steal' ? `took ${ls(r.c)} from ${nm(r.f)}` : r.k === 'swap' ? `swapped ${ls(r.c)} with ${nm(r.f)}` : r.k === 'heist' ? `took ${nm(r.f)}'s ${COLORS[r.col].label} set` : `blocked by ${nm(r.t)}`).join(', ');
  const verb = e.how === 'draw' ? (e.more ? 'Payday drew' : 'Drew') : e.how === 'bank' ? 'Banked' : e.how === 'prop' ? 'Put down' : 'Played';
  return `${verb} ${ls(e.c)}${extra}${got ? ': ' + got : ''}`;
}

// ---------- the chart: everyone's chance to win from the deal to the last card ----------
const CH = { w: 640, h: 250, l: 44, r: 14, t: 12, b: 26 };
function chartData(D) { // drawn at the size it shows, so the labels stay readable on phones; events of a turn are spread evenly inside it
  CH.w = innerWidth < 600 ? 360 : 760; CH.h = innerWidth < 600 ? 230 : 290;
  const last = Math.max(1, D.log.at(-1).t), count = {}, seen = {}; D.log.forEach(e => count[e.t] = (count[e.t] || 0) + 1);
  const X = t => CH.l + t / (last + 1) * (CH.w - CH.l - CH.r), Y = v => CH.t + (100 - v) / 100 * (CH.h - CH.t - CH.b);
  const xs = D.log.map(e => { seen[e.t] = (seen[e.t] || 0) + 1; return X(e.t + seen[e.t] / count[e.t]); });
  return { X, Y, xs, last };
}
function chartHTML(D) {
  const { X, Y, xs, last } = chartData(D), step = Math.max(1, Math.ceil(last / (CH.w < 600 ? 7 : 14))), ticks = Array.from({ length: Math.floor(last / step) }, (_, i) => (i + 1) * step);
  return `<div class="legend">${D.ps.map((p, i) => `<span><i class="key" style="background:${LINE[i]}"></i>${esc(p.name)}${p.id === V.winner ? ' 🏆' : ''}</span>`).join('')}</div>
    <div class="plot"><svg viewBox="0 0 ${CH.w} ${CH.h}" role="img" aria-label="Chance to win after every card. The Turns tab lists the same numbers.">
      ${[0, 25, 50, 75, 100].map(v => `<line x1="${CH.l}" x2="${CH.w - CH.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>${v % 50 ? '' : `<text x="${CH.l - 6}" y="${Y(v) + 5}" text-anchor="end">${v}%</text>`}`).join('')}
      ${ticks.map(t => `<text x="${X(t + .5)}" y="${CH.h - 6}" text-anchor="middle">${t}</text>`).join('')}
      ${D.ps.map((p, i) => `<polyline points="${CH.l},${Y(100 / D.n)} ${D.at.map((a, k) => xs[k].toFixed(1) + ',' + Y(a[i]).toFixed(1)).join(' ')}" stroke="${LINE[i]}"/>`).join('')}
      <line class="hair" y1="${CH.t}" y2="${CH.h - CH.b}" visibility="hidden"/>${D.ps.map((p, i) => `<circle r="5" fill="${LINE[i]}" visibility="hidden"/>`).join('')}
    </svg><div class="tipbox" hidden></div></div><p class="cap">Chance to win, by turn. Slide along the chart to see each card.</p>`;
}
function chartHover(D) {
  const plot = $('.stats .plot'); if (!plot) return;
  const svg = plot.querySelector('svg'), box = plot.querySelector('.tipbox'), hair = svg.querySelector('.hair'), dots = [...svg.querySelectorAll('circle')], { Y, xs } = chartData(D);
  const show = ev => {
    const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * CH.w; let k = 0; xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(xs[k] - x)) k = i; });
    const e = D.log[k]; hair.setAttribute('x1', xs[k]); hair.setAttribute('x2', xs[k]); hair.setAttribute('visibility', 'visible');
    dots.forEach((c, i) => { c.setAttribute('cx', xs[k]); c.setAttribute('cy', Y(D.at[k][i])); c.setAttribute('visibility', 'visible'); });
    box.hidden = false; box.innerHTML = `<b>${e.t ? `Turn ${e.t} · ${esc(D.ps[D.turnOf(e.t).by].name)}` : 'Start'}</b><div>${says(D, e)}</div>${D.ps.map((p, i) => `<div class="v"><i class="key" style="background:${LINE[i]}"></i>${esc(p.name)}<b>${pct(D.at[k][i])}</b><em class="${cls(e.d[i])}">${Math.round(e.d[i]) ? signed(e.d[i]) : ''}</em></div>`).join('')}`;
    const px = xs[k] / CH.w * r.width, w = box.offsetWidth; box.style.left = Math.max(0, Math.min(r.width - w, px > r.width / 2 ? px - w - 12 : px + 12)) + 'px';
  };
  svg.onpointermove = svg.onpointerdown = show; svg.onpointerleave = ev => { if (ev.pointerType === 'mouse') { box.hidden = true; hair.setAttribute('visibility', 'hidden'); dots.forEach(c => c.setAttribute('visibility', 'hidden')); } };
}

const TABS = {
  overview: ['Overview', D => {
    const rows = [['Even start', () => 100 / D.n], ['Cards', 'cards'], ['Timing', 'timing'], ["Others' draws", 'draws'], ...(D.log.some(e => e.how === 'pass') ? [['Passing', 'pass']] : []), ['Own turns', 'mine'], ["Others' turns", 'theirs'], ['Finish', p => p.id === V.winner ? 100 : 0]];
    const size = e => Math.max(...e.d.map(Math.abs)), big = D.log.map((e, k) => ({ e, k })).filter(x => x.e.c).sort((a, b) => size(b.e) - size(a.e)).slice(0, 8).sort((a, b) => a.k - b.k);
    return `${chartHTML(D)}
      ${D.ps.map((p, i) => { const q = D.parts[p.id]; return `<p class="ver"><i class="key" style="background:${LINE[i]}"></i><b>${esc(p.name)}</b> ${verdict(q)}. Luck <b>${signed(q.cards + q.timing + q.draws) || 0}</b>, play <b>${signed(q.pass + q.mine + q.theirs) || 0}</b>.</p>`; }).join('')}
      <h3>Where the result came from</h3>
      <table class="n${D.n}"><thead><tr><th></th>${heads(D)}</tr></thead><tbody>${rows.map(([label, f]) => `<tr class="${typeof f === 'string' ? '' : 'tot'}"><th scope="row">${label}</th>${D.ps.map(p => typeof f === 'string' ? `<td class="${cls(D.parts[p.id][f])}">${signed(D.parts[p.id][f])}</td>` : `<td>${pct(f(p))}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <h3>Biggest moments</h3>
      ${big.map(({ e, k }) => `<div class="mo"><div>Turn ${e.t} · <b>${esc(D.ps[e.by].name)}</b><br>${says(D, e)}</div><span>${e.d.map((x, i) => [i, x]).filter(([, x]) => Math.round(x)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([i, x]) => `<i class="key" style="background:${LINE[i]}"></i>${esc(D.ps[i].name)} ${pct(D.at[k][i] - x)} → ${pct(D.at[k][i])}`).join('<br>')}</span></div>`).join('')}
      <h3>What the rows mean</h3>
      <p><b>Cards:</b> what your cards are worth on an average draw. <b>Timing:</b> what they were worth at that moment on top of that, like a Heist with a set to steal, or a color you needed. <b>Others' draws:</b> what the rest of the table drew. <b>Own turns</b> and <b>others' turns:</b> what changed from cards played, stolen, blocked and paid.</p>
      <p>Numbers are points of win chance, worked out from bot games.</p>`;
  }],
  turns: ['Turns', D => {
    let out = '', t = -1;
    D.log.forEach((e, k) => {
      if (e.t !== t) { t = e.t; const next = D.log.findIndex((x, j) => j > k && x.t !== t), end = D.at[next < 0 ? D.log.length - 1 : next - 1]; out += `<tr class="turn"><th scope="row">${t ? `Turn ${t} · ${esc(D.ps[D.turnOf(t).by].name)}` : 'Start'}</th>${end.map(v => `<td>${pct(v)}</td>`).join('')}</tr>`; }
      if (e.how === 'end' && !e.d.some(x => Math.round(x))) return;
      out += `<tr><th scope="row">${says(D, e)}</th>${deltas(D, e)}</tr>`;
      if (e.hands) e.hands.forEach((h, i) => out += `<tr class="sub"><th scope="row" colspan="${D.n + 1}">${e.how === 'pass' ? `${esc(D.ps[i].name)} → ${esc(D.ps[(i + 1) % D.n].name)}` : esc(D.ps[i].name)}: ${esc(D.list(h))}</th></tr>`);
    });
    return `<p class="cap">Bold rows show everyone's chance when that turn ended. The rows under them show how much each card moved it.</p><table class="log n${D.n}"><thead><tr><th></th>${heads(D)}</tr></thead><tbody>${out}</tbody></table>`;
  }],
  cards: ['Cards', D => {
    const i = Math.min(STATS.who, D.n - 1), deal = D.log[0], rows = [{ t: 0, c: deal.hands[i], w: deal.w[i], all: deal.own[i] }, ...D.log.filter(e => e.how === 'draw' && e.by === i).map(e => ({ t: e.t, c: e.c, w: e.w, all: e.d[i], more: e.more }))];
    const add = a => a.reduce((x, y) => x + y, 0), usual = add(rows.map(r => add(r.w))), all = add(rows.map(r => r.all));
    const kind = c => c.type === 'money' ? 'Cash' : c.type === 'prop' ? 'Property' : c.type === 'wild' ? (c.any ? 'Any-color wild' : 'Two-color wild') : c.type === 'rent' ? (c.any ? 'Any-color Rent' : 'Rent') : handName(c);
    const deck = {}, got = {}, val = {}, drawn = rows.flatMap(r => r.c.map((id, k) => [D.cards[id], r.w[k]])); for (const c of Object.values(D.cards)) deck[kind(c)] = (deck[kind(c)] || 0) + 1; for (const [c, w] of drawn) { got[kind(c)] = (got[kind(c)] || 0) + 1; val[kind(c)] = (val[kind(c)] || 0) + w; }
    const size = Object.keys(D.cards).length;
    return `<div class="pick" role="group" aria-label="Player">${D.ps.map((p, k) => `<button class="${k === i ? 'on' : ''}" aria-pressed="${k === i}" ${on(() => { STATS.who = k; paintStats(); })}><i class="key" style="background:${LINE[k]}"></i>${esc(p.name)}</button>`).join('')}</div>
      <h3>Every card ${esc(D.ps[i].name)} drew</h3><p class="cap">Usual: what those cards are worth on an average draw. Timing: what the moment added or took away. Rounded, so a row can be off by 1.</p>
      <table class="n3 cards"><thead><tr><th>Turn and cards</th><th scope="col">Usual</th><th scope="col">Timing</th><th scope="col">Total</th></tr></thead><tbody>
      ${rows.map(r => { const u = add(r.w); return `<tr><th scope="row"><small>${r.t ? `Turn ${r.t}${r.more ? ' · Payday' : ''}` : 'Opening hand'}</small>${r.c.map((id, k) => `<div>${esc(D.card(id))} <em class="${cls(r.w[k])}">${signed(r.w[k]) || 0}</em></div>`).join('')}</th><td class="${cls(u)}">${signed(u) || 0}</td><td class="${cls(r.all - u)}">${signed(r.all - u) || 0}</td><td class="${cls(r.all)}">${signed(r.all) || 0}</td></tr>`; }).join('')}
      <tr class="tot"><th scope="row">All ${drawn.length} cards</th><td>${signed(usual) || 0}</td><td>${signed(all - usual) || 0}</td><td>${signed(all) || 0}</td></tr></tbody></table>
      <h3>Drawn against an average deal</h3><p class="cap">Average: how many of each you'd expect in ${drawn.length} cards from this deck.</p>
      <table class="n3 cards"><thead><tr><th>Card</th><th scope="col">Drew</th><th scope="col">Average</th><th scope="col">Usual</th></tr></thead><tbody>${Object.keys(deck).sort((a, b) => (val[b] || 0) - (val[a] || 0)).map(k => `<tr><th scope="row">${esc(k)} <small>${deck[k]} in deck</small></th><td>${got[k] || 0}</td><td>${(deck[k] * drawn.length / size).toFixed(1)}</td><td class="${cls(val[k] || 0)}">${signed(val[k] || 0) || 0}</td></tr>`).join('')}</tbody></table>`;
  }],
  players: ['Players', D => {
    const sum = a => a.reduce((x, y) => x + y, 0), R = D.log.flatMap(e => (e.r || []).map(r => ({ ...r, e })));
    const S = D.ps.map((p, i) => {
      const draws = D.log.filter(e => e.how === 'draw' && e.by === i), cs = [...D.log[0].hands[i], ...draws.flatMap(e => e.c)].map(id => D.cards[id]), plays = D.log.filter(e => e.by === i && ['prop', 'bank', 'play'].includes(e.how));
      const line = D.at.map(a => a[i]), hi = Math.max(...line), lo = Math.min(...line), when = v => D.log[line.indexOf(v)].t || 'start', used = a => plays.filter(e => e.how === 'play' && D.cards[e.c[0]].action === a).length, sorted = plays.slice().sort((a, b) => b.d[i] - a.d[i]), play = e => e ? [e.d[i], `${handName(D.cards[e.c[0]])}, turn ${e.t}`] : [0, ''];
      const has = a => cs.filter(c => c.action === a).length, nopes = sum(D.log.map(e => (e.x || []).filter(([j, id]) => j === i && D.cards[id].action === 'nope').length)) + used('nope');
      return { hi: [hi, when(hi)], lo: [lo, when(lo)], turns: draws.filter(e => !e.more).length, cards: cs.length, prop: cs.filter(c => c.type === 'prop').length, wild: cs.filter(c => c.type === 'wild').length, rent: cs.filter(c => c.type === 'rent').length, act: cs.filter(c => c.type === 'action').length, cash: sum(cs.filter(c => c.type === 'money').map(c => c.value)),
        heist: `${has('dealbreaker')} / ${used('dealbreaker')}`, nope: `${has('nope')} / ${nopes}`, played: plays.filter(e => e.how === 'play').length, laid: plays.filter(e => e.how === 'prop').length, banked: plays.filter(e => e.how === 'bank').length, lost: plays.filter(e => e.how === 'bank' && D.cards[e.c[0]].type !== 'money').length,
        got: sum(R.filter(r => r.k === 'pay' && r.t === i).map(r => r.m)), paid: sum(R.filter(r => r.k === 'pay' && r.f === i).map(r => r.m)), took: sum(R.filter(r => ['steal', 'heist'].includes(r.k) && r.t === i).map(r => r.c.length)), gone: sum(R.filter(r => ['steal', 'heist'].includes(r.k) && r.f === i).map(r => r.c.length)), blocked: R.filter(r => r.k === 'blocked' && r.f === i).length,
        best: play(sorted[0]), worst: play(sorted.at(-1)) };
    });
    const row = (label, f) => `<tr><th scope="row">${label}</th>${S.map(s => `<td>${f(s)}</td>`).join('')}</tr>`, head = t => `<tr class="turn"><th scope="row" colspan="${D.n + 1}">${t}</th></tr>`, turn = v => `<small>${v === 'start' ? v : 'turn ' + v}</small>`;
    return `<p class="cap">Drawn cards don't include the ones passed to you.</p><table class="n${D.n}"><thead><tr><th></th>${heads(D)}</tr></thead><tbody>
      ${head('Chance to win')}${row('Highest', s => pct(s.hi[0]) + turn(s.hi[1]))}${row('Lowest', s => pct(s.lo[0]) + turn(s.lo[1]))}${row('Best play', s => `${signed(s.best[0]) || 0}<small>${esc(s.best[1])}</small>`)}${row('Worst play', s => `${signed(s.worst[0]) || 0}<small>${esc(s.worst[1])}</small>`)}
      ${head('Cards drawn')}${row('Turns', s => s.turns)}${row('Cards', s => s.cards)}${row('Properties', s => s.prop)}${row('Wilds', s => s.wild)}${row('Rent cards', s => s.rent)}${row('Actions', s => s.act)}${row('Cash', s => s.cash + 'M')}
      ${head('What they did')}${row('Heists drawn / used', s => s.heist)}${row('Nope!s drawn / used', s => s.nope)}${row('Properties laid', s => s.laid)}${row('Cards played', s => s.played)}${row('Cards banked', s => s.banked)}${row('Banked, not cash', s => s.lost)}
      ${head('Money and stealing')}${row('Collected', s => s.got + 'M')}${row('Paid out', s => s.paid + 'M')}${row('Cards stolen', s => s.took)}${row('Cards lost', s => s.gone)}${row('Got blocked', s => s.blocked)}</tbody></table>`;
  }],
};
function statsHTML() {
  const D = statsData();
  return `<h2>Game stats</h2><div class="seg tabs" role="tablist">${Object.entries(TABS).map(([k, [label]]) => `<button role="tab" aria-selected="${STATS.tab === k}" class="${STATS.tab === k ? 'on' : ''}" ${on(() => { STATS.tab = k; paintStats(true); })}>${label}</button>`).join('')}</div>
    <div class="stats">${TABS[STATS.tab][1](D)}</div><div class="opts">${doneBtn('Close')}</div>`;
}
function showStats(tab = 'overview') { STATS.tab = tab; STATS.who = Math.max(0, V.players.findIndex(p => p.id === myId)); openModal(statsHTML); $('#modal .sheet').classList.add('wide'); chartHover(statsData()); }
function paintStats(top) { const s = $('#modal .sheet'); cur = 'd'; s.innerHTML = statsHTML(); if (top) s.scrollTop = 0; chartHover(statsData()); } // swap the inside only, so the sheet doesn't slide in again
