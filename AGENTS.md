# Working on this repo (for any AI: Claude, ChatGPT/Codex, or other)

Deal Rush: fast property card game (2–5 players, bots, online rooms).

- **Code:** Node + `ws` server (`server.js`), rules in `game.js`, bots in `bot.js`, client in `public/` (`app.js`, `style.css`, `table.css`, `tutorial.js`).
- **Going live:** Render auto-deploys every push to `main` (https://deal-rush.onrender.com, also nicks-nexus.com/deal-rush). So only push to `main` when it works.
- **Tests:** `npm test` (includes a 500-game bot simulation: it must finish with 0 stuck games). Run them before every push.

## Rules
1. **Read `HANDOFF.md` first.** When you finish, add an entry at the top: date, who you are (Claude / ChatGPT), what you changed, what's half-done, what's next.
2. **Small commits, one change each,** with a clear message. Pull before you start (`git pull`), push when done.
3. **Only one AI works on this repo at a time.** If `HANDOFF.md` says someone is mid-task, don't start.
4. **All names, art and branding are original.** Never use official names, card text or art from existing board/card games.
5. **Readability first:** money, costs, scores, whose turn it is and what to do next must always be visible. Phones get a static table (no sideways scrolling except the player's own hand). Test at 375×812, 1366×768 and 1920×1080.
6. **Mute game sound before opening the game in a browser** (Nick hears test audio).
7. **Never commit secrets** (`.env*` is ignored). Never paste passwords or keys into code.
