// Plays a full bot game on a local Deal Rush server and checks the result lands on a local Nick's Nexus.
// Run: node test/nexus.test.js   (expects ../nicks-nexus next to this folder)
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), WebSocket = require('ws');
const NX_DIR = path.join(__dirname, '..', '..', 'nicks-nexus'), db = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nx-')), 'db.json');
const kids = [];
const run = (cwd, env) => { const p = spawn(process.execPath, ['server.js'], { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); kids.push(p); return new Promise(r => p.stdout.once('data', r)); };
const done = code => { kids.forEach(k => k.kill()); process.exit(code); };
setTimeout(() => { console.error('timed out'); done(1); }, 120000);

(async () => {
  await run(NX_DIR, { PORT: '3199', NX_DB_FILE: db, NEXUS_KEY_DEAL_RUSH: 'k123', NX_DEV_LOGIN: '1' });
  await run(path.join(__dirname, '..'), { PORT: '3198', NEXUS_URL: 'http://localhost:3199', NEXUS_KEY: 'k123', TEST_FAST_BOTS: '1' });
  // sign in on the nexus and get a link token + card, like the hub's Play button does
  const login = await fetch('http://localhost:3199/api/auth/google?as=Tester', { redirect: 'manual' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const me = (await (await fetch('http://localhost:3199/api/me', { method:'POST', body:JSON.stringify({name:'Tester'}), headers: { cookie, 'Content-Type':'application/json' } })).json()).user;
  const card = await (await fetch('http://localhost:3199/api/card?t=' + encodeURIComponent(me.linkToken))).json();

  const ws = new WebSocket('ws://localhost:3198/ws');
  let myId, sawCard = false;
  ws.on('open', () => ws.send(JSON.stringify({ t: 'create', access:me.admissions['deal-rush'], name: 'whatever', bots: 2, start: true, nx: me.linkToken, card: { name: card.name, level: card.level, avatar: card.avatar } })));
  ws.on('message', async raw => {
    const m = JSON.parse(raw);
    if (m.t === 'joined') { myId = m.id; ws.send(JSON.stringify({ t: 'autoplay', id: myId })); }
    if (m.t === 'state' && m.room) {
      const mine = m.room.members.find(x => x.id === myId);
      if (mine && mine.card && mine.card.level === 1 && mine.name === 'Tester') sawCard = true;
      if (m.game && m.game.winner && !done.waiting) {
        done.waiting = true;
        await new Promise(r => setTimeout(r, 1500));
        const S = await (await fetch('http://localhost:3199/api/stats')).json();
        const ok = S.totals.matches === 1 && S.recent[0].players.length === 3 && S.recent[0].players.filter(p => p.bot).length === 2
          && S.players.length === 1 && S.players[0].uid === me.id && sawCard;
        console.log(ok ? 'nexus integration passed' : 'FAILED', JSON.stringify(S.recent[0]), { sawCard });
        done(ok ? 0 : 1);
      }
    }
  });
})().catch(e => { console.error(e); done(1); });
