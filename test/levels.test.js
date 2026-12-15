// Server check: bot levels are stored per bot, shown to players, changeable in the lobby, and a game plays out.
// Also checks /engine.js (the rules engine the offline tutorial loads) works in a browser-like sandbox.
// Run: node test/levels.test.js
const { spawn } = require('child_process'), path = require('path'), vm = require('vm'), WebSocket = require('ws');
const PORT = 3196, srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(PORT), TEST_FAST_BOTS: '1', NEXUS_URL: '', NEXUS_KEY:'levels-fixture' }, stdio: ['ignore', 'pipe', 'inherit'] });
const done = (ok, msg) => { console.log(ok ? 'levels test passed' : 'FAILED: ' + msg); srv.kill(); process.exit(ok ? 0 : 1); };
setTimeout(() => done(false, 'timed out'), 60000);
srv.stdout.once('data', async () => {
  const src = await (await fetch(`http://localhost:${PORT}/engine.js`)).text(), box = { window: {} };
  vm.runInNewContext(src, box);
  const E = box.window.DR_ENGINE; if (!E || !E.Game || new E.Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]).players.length !== 2) return done(false, '/engine.js does not load');
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); let me, stage = 0;
  const send = m => ws.send(JSON.stringify(m));
  const data=Buffer.from(JSON.stringify({game:'deal-rush',uid:'tester',nx:'fixture',name:'Tester',exp:Date.now()+60000})).toString('base64url');
  const access=data+'.'+require('crypto').createHmac('sha256','levels-fixture').update('seat.'+data).digest('base64url');
  let rejected=false;
  ws.on('open', () => send({t:'create'}));
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    if(m.t==='error'&&!rejected){rejected=true;send({t:'create',access,bots:2,diff:'hard'});return}
    if(m.t==='joined'&&!rejected)return done(false,'guest admitted');
    if (m.t === 'joined') me = m.id;
    if (m.t !== 'state') return;
    const bots = m.room.members.filter(x => x.bot);
    if (stage === 0) {
      if (bots.length !== 2 || bots.some(b => b.diff !== 'hard') || m.room.settings.diff !== 'hard') return done(false, 'create with diff: ' + JSON.stringify(bots));
      stage = 1; send({ t: 'botDiff', id: bots[1].id, diff: 'easy' });
    } else if (stage === 1) {
      if (bots[0].diff !== 'hard' || bots[1].diff !== 'easy') return done(false, 'botDiff: ' + JSON.stringify(bots));
      stage = 2; send({ t: 'addBot' });
    } else if (stage === 2) {
      if (bots.length !== 3 || bots[2].diff !== 'hard') return done(false, 'new bot should use the room level');
      stage = 3; send({ t: 'settings', diff: 'normal' });
    } else if (stage === 3) {
      if (bots.some(b => b.diff !== 'normal')) return done(false, 'room level should set every bot');
      stage = 4; send({ t: 'start' });
    } else if (stage === 4 && m.game) {
      stage = 5; send({ t: 'autoplay', id: me });
    } else if (stage === 5 && m.game && m.game.winner) {
      const auto = m.room.members.find(x => x.id === me);
      if (auto.diff !== undefined) return done(false, 'a human seat on autoplay should not show a level');
      done(true);
    }
  });
});
