// A link can name the hub to return to (?nxhub=). Only our own hub may be accepted: it gets the sign-in token.
// Run: node test/links.test.js
const src = require('fs').readFileSync(require('path').join(__dirname, '../public/app.js'), 'utf8');
const okHub = eval(src.match(/^const okHub = (.+);$/m)[1]);
const good = ['https://nicks-nexus.com', 'https://www.nicks-nexus.com', 'https://nicks-nexus-git-x-nick.vercel.app', 'http://localhost:4200'];
const bad = [null, '', 'https://example.com', 'http://nicks-nexus.com', 'https://nicks-nexus.com.example.com', 'https://nicks-nexus.com/x', 'https://a@nicks-nexus.com', 'https://nicks-nexus.vercel.app.example.com', 'javascript:alert(1)'];
for (const u of good) if (okHub(u) !== u) { console.error('FAILED: refused', u); process.exit(1); }
for (const u of bad) if (okHub(u)) { console.error('FAILED: accepted', u); process.exit(1); }
console.log('link test passed');
