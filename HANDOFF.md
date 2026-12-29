# Handoff log

Newest entry first. Every AI adds one when it stops working.

## 2026-12-29 · Claude (Pass 2, switching sides)
- **State:** live since 2026-12-29.
- **Changed:** Pass 3 is now Pass 2 (`PASS` in `game.js`, and the 2s in `public/app.js`). The side switches every game: left first, then right (`room.passTo` in `server.js`, saved with the room so a restart doesn't reset it). With 2 players both sides are the same person.
- **Also fixed:** from the second game on, "Your turn" flashed during passing for whoever goes first.
- **Checked:** all npm test files, with new cases in `pass.test.js` and `endgame.test.js`; both sides in a browser at 320x568, 375x812, 1366x768 and 1920x1080. Not tried on a real phone.

## 2026-12-29: Game stats rebuilt around the table
- `brain.js` reads the table (needed cards, sets to steal, what others hold, turns until they can win); `odds.js` uses it for the chart and for the worth of each card. The fixed card value table is gone: a card is priced where it was drawn, against random cards.
- Checked on 78 tables played out 90 times each: typical miss 7.7 points, was 10.5.
- Known gap: a Heist with nothing to steal is still priced too high on nearly empty tables. `test/pass.test.js` only asks that it is worth less than one with a target.
- Grading of choices was tried and removed: moves it called 10-point mistakes cost about 1 point when played out.
- Retrain: `tools/self-play.js`, then `tools/fit-model.py`.

## 2026-12-29 · Claude (full game stats)
- **State:** live since 2026-12-29.
- **What:** the end screen button is now "Full game stats" with four tabs (`public/stats.js`): Overview (win chance chart, where the result came from, biggest moments), Turns (every draw and play and what it did to each player's chance), Cards (each player's cards, usual value and timing, drawn against average) and Players (counts, money, stealing, best and worst play).
- **How:** `g.odds.log` in `odds.js` records every draw and play. It holds hidden cards, so it is only sent once the game is over (`story()`). It replaces the old ten-moment list; the saved result still gets the ten biggest. A game that was already running when this goes live ends without the stats button.
- **Checked:** the log adds up to 100 or 0 for each player and has every card played (`pass.test.js`); demo games at 320x568, 375x812, 1366x768, 1920x1080 with 3 and 5 players. Not tried on a real phone.

## 2026-12-29 · Claude (Nope! wait, wild and banking warnings, forced payments)
- **State:** live since 2026-12-29.
- **Nope! wait:** a play used to go straight through unless the target held a Nope!, so a pause gave it away. Now `hold` games stop at every play that could be Noped, and `armHold` in `server.js` lets it go after 3 to 5 seconds. Someone with a Nope! who says no early is kept secret until then (`room.holds`, never sent out). Playing a Nope! lands at once, and the answer to it gets the same wait. Bots wait too. Games already running keep the old behavior.
- **Known limit:** someone with a Nope! who thinks for longer than 5 seconds still gives it away.
- **Rent and wilds:** a Rent card that can't charge because your wild is set to another color now says so, and the check button goes to moving the wild. It used to select Bank it. Banking any card that isn't cash shows a yellow warning.
- **Picks:** cards picked to pass or discard come back after a page reload (`dr_picks`), which is what phones do when you leave the browser.
- **Payments:** if every card you have is needed to cover a bill, it all goes without asking (`resolve` in `game.js`). Before, that only happened when you were short or exact. An any-color wild is worth 0M and still can't be used to pay.
- **Checked:** all npm test files, new `test/nope-wait.test.js` (real timing; the rest of the table sees the same thing either way) and new cases in `table-rent.test.js`; screens at 320x568, 375x812, 1366x768, 1920x1080. Not tried on a real phone.

## 2026-12-29 · Claude (why you won or lost)
- **State:** live since 2026-12-29.
- **Breakdown:** `odds.js` now splits every change in win chance into cards, timing, others' draws, passing, own turns and others' turns. With the even start they add up exactly to 100 or 0. "Cards" uses `WORTH` (what a card is worth on an average draw, from `tools/fit-worth.js`); timing is the rest of that draw. `story()` goes to players only after the game: a short verdict on the scoreboard and a See why screen with the biggest moments. Also saved with each match (`meta.luck.parts`, `moments`).
- **Checked:** all npm test files (new cases in `pass.test.js`); about 500 bot games where the parts add up, and a stronger bot gains on its own turns, not on cards or timing; card values against played-out games (most within 1 point, Heist 1.5 low, any-color wild 2.6 low); screens at 320x568, 375x812, 1366x768, 1920x1080. Not tried on a real phone.

## 2026-12-29 · Claude (whole-table luck score, Pass 3)
- **State:** live since 2026-12-29.
- **Luck score:** `odds.js` works out everyone's win chance from the whole table (sets, banks, hands, turn, what's left in the deck). At every draw it compares the actual card with 200 random ones from the same deck, and adds the difference to that game's luck. Everything else counts as play. The end screen shows Luck (points gained or lost) instead of Deal. Vs luck works as before.
- **Hidden cards:** `g.odds` knows everything. It is not in `view()`; keep it that way.
- **Model:** `odds-model.json`, fitted on 84,000 bot games with `tools/fit-odds.js` and `tools/fit-odds.py`. Refit if the rules or cards change.
- **Old score:** `luck.js` and `tools/fit-luck.js` are only used for games already running when this goes live. They can go later.
- **Pass 3:** `settings.pass`, off by default, applies from the next deal. Phase `pass` in `game.js`: everyone picks 3 of 5, then the cards all move left at once and the first turn starts.
- **Checked:** all npm test files, new `test/pass.test.js`; model against about 1,300 tables played out 120 times each (0.91 correlation, typical miss 9 points); 510 games with one stronger bot (won 46%, luck read 34%, even is 33%). Pass 3 in browsers at 320x568, 375x812, 1366x768 and 1920x1080. Not tried on a real phone. The model learned from bots and from games without Pass 3.
- **Also fixed (`table.css`):** on very small phones a picked card covered the row below it (discarding too).

## 2026-12-27 · Claude (move wilds after the third play)
- **State:** live since 2026-12-27.
- **Changed:** Nick asked to be able to switch wilds after the third play. `after()` in `game.js` keeps the turn open when that player has a wild on the table, and they press End turn. Without a wild the turn still ends by itself. Bots just end. New tutorial step "End your turn".
- **Watch:** with a turn timer on, someone who forgets End turn holds the table until the clock runs out.
- **Checked:** all npm test files, new `test/wild-after-plays.test.js`, and the move in a browser at 320x568, 375x812, 1366x768 and 1920x1080. Not tried on a real phone.
- **Idea, not built:** a luck score that also looks at when cards came (last 7 dealt count separately) picked the winner in 68% of 3-player bot games, against 58% for the live one, and still gave a stronger bot an average deal.

## 2026-12-27 · Claude (no more dead-game prompts)
- **State:** live since 2026-12-27.
- **Why:** Nick still got "You left a game in progress" after the last update. Saves made by the old version (from just before the win) counted as live, walked-away tables stayed live for 2 hours, and a table your friends left counted as a bot game for a day.
- **Changed:** the blocking screen is gone. Home shows a Rejoin card only if the server says the game is going (`alive` in `server.js`): friends 15 minutes after the last move, 2 hours if someone paused, your own bot game a day. Invite and Create links always go straight there. A bot game is kept for later, a live friends' game asks first.
- **Old saves:** a game without `g.gid` is from the old version and is never offered or restored.
- **Idle pause:** the room cleanup reset the same counter every minute, so tables never paused at normal speed. It has its own counter now (`room.missed`).
- **Checked:** all npm test files, 11 saved-game situations in a browser, idle pause with cleanup sped up. Not tried on a real phone.

## 2026-12-27 · Claude (luck score, end of game, dead games)
- **State:** live since 2026-12-27.
- **Luck score:** `game.js deal()` records cards nobody chose (opening hand, turn draws, not Payday). `luck.js` turns them into expected wins, `server.js countLuck` adds them up per room, and the end screen shows Deal / Vs luck / Wins. Hidden until the game ends. Matches carry `meta.luck` (chances + card numbers) for later re-tuning with `tools/fit-luck.js`.
- **Replayed games:** the client kept the last save from before the win. After every server restart an open tab restored it, finished the game again and reported a new win. Now finished games and lobbies are saved too, and each game has one fixed id (`g.gid`).
- **Idle tables:** pause after two missed clocks per player, or when restored after 3+ minutes. Someone has to press Resume.
- **End screen:** everyone taps Ready, and the next game starts when all have. The host can start without the rest (they are removed). Bots covering for people who left are dropped before the next game; they used to stay and count as another forfeit for that person.
- **Saved games:** a new page asks the server (`check`) before offering a rejoin. Cold after 2 hours (friends) or a day (bots). An invite link gives a signed-in player their own seat back.
- **Checked:** all npm test files, new `test/luck.test.js` and `test/endgame.test.js`, and three browser players at 375x812, 320x568, 1366x768. Not tried on a real phone.
- **Next:** hub branch `claude/drop-replayed-games` cleans the old records. Isle Rush and Hearthlands may have the same replay bug: not checked.

## 2026-12-27 · Claude (wilds stay movable on a crowded table)
- **State:** live since 2026-12-27.
- **Fixed (`public/table.css`):** the slim layout hid every card row, including the ⇄ row that moves a Wild. Slim now hides only the rows you can't tap.
- **Checked:** every wild tapped and moved in Chrome on 72 layouts (6 sizes, 2/3/5 players, 4 table sizes): 47 broken before, 1 after. Themed decks fit. npm test files pass, except nexus.test.js, which could not run without `../nicks-nexus`.
- **Known and left:** 320×568 with 5 players and a 9-card hand: the End turn bar covers your sets (it did before too). Not tried on a real phone.

## 2026-12-24 · Claude (shared links, money by denomination, whole-table rent)
- **State:** pushed to main; Render deploys it.
- **Shared links (`?room=CODE`):** never show "You left a game in progress". A link to your own table reopens it; a link to another table shows Join. The old seat is only given up once the new join works: live games warn about the forfeit first, bot games are kept under "Resume paused bot game", and a dead link leaves the saved game alone. Plain visits still ask rejoin or start new.
- **Money:** `byValue` / `valueGroups` in app.js group bank cards by value, biggest first, with a count. Used by the bank sheet, payment screen, player sheet, bank chips and Table holdings.
- **Checked:** npm test (0 stuck of 500), link cases with several browser players, screenshots at 375x812, 1366x768, 1920x1080. Not tried on a real phone or the live site.
- **Whole-table charges (2-color Rent, Party Time):** Nick picked "everything at once". `startPending` in game.js opens one bill per player in `pending.bills`; each bill has the old single-player shape. Use `g.waiting()` (everyone owed an answer) and `g.pendingFor(id)` (that player's bill), not `g.pending.stage`. Steals and one-player charges are unchanged, and games saved mid-charge by the old version still finish.
- **Clock:** one per charge, restarted by a Nope!. When it runs out, everyone left is settled together. If the charger runs out of Nope!s, their other blocked bills settle on their own.
- **Checked too:** test/table-rent.test.js, sim.js answers in random order, and four browsers at one table (Nope!s, timeout, bots, refresh).
- **Next:** try a real game with friends.

## 2026-12-20 · ChatGPT (Home Screen icons)
- Added Apple touch and manifest PNGs from the existing money card favicon plus server MIME mappings. Unrelated artwork remains local. Verified icon sizes and launch paths locally. Physical iPhone install untested. No unfinished code.

## 2026-12-20 · ChatGPT (favicons)
- Added a stacked cash card tab icon. Existing deck and gallery edits remain separate. npm test passed. No pending icon work.

## 2026-12-19 · Claude (property boards, AirDrop invite, one art per card kind, decluttered seats)
- **State:** pushed through ba354e8 (property board + iOS hold-phones AirDrop invite). Later work below is local, not committed.
- **Changed (local):**
  - Opponent seats show a small tile only for each color group the player owns (count, slots, rent; buildings and card names when there's room). All seats use the same detail level; phones use compact tiles. Bill chips and bot difficulty moved off the seats (still in the 👁 holdings sheet).
  - Copies of an action card share one illustration, and each money value has its own scene (`ART_GROUPS` / `ART_CHOICE` / `pickedSlot` in `public/decks.js`). Nick picked the Galaxy actions: Orbital Drop, Ion Barrier, Corsair Raid, Hex Crawler, Dock Hustle, Guild Bounty, Senate Gala, Twin Talons, Vesh Habitat, Regent Halo. Money scenes climb with value in all three themes. Properties, Rent and Wild cards keep a different picture on every card. Realms and Wizardry actions are still mixed (no picks yet).
  - `tools/art-chooser.html`: local page to pick one picture per group per theme (serve the repo folder over http, e.g. `python3 -m http.server`, then open /tools/art-chooser.html). Picks are saved in localStorage `dr_art_choice`; copy them into `ART_CHOICE`.
- **Checked:** npm test; muted headless Chrome at 375×812, 1366×768 and 1920×1080 with 3 and 5 players, no overflow.
- **Next:** commit and push once Nick is out of his game. Realms/Wizardry action picks if he wants them.

## 2026-12-19 · Antigravity / Gemini (bespoke Nano Banana decks & boards for Galaxy, Realms, Wizardry)
- **State:** live and working.
- **Changed:**
  - Finished the 3 themed Deal Rush mods (**Galaxy** / Star Wars-inspired, **Realms** / Lord of the Rings-inspired, and **Wizardry** / Harry Potter-inspired) alongside **Classic**.
  - Completed all 18 4×4 Nano Banana WebP card-illustration sprite sheets (`public/decks/{stars,realms,magic}-0..5.webp`, 96 distinct illustrated card & currency scenes per mod, plus 86 original on-theme property/action/rent/wild titles and themed currencies in `public/decks.js`) and removed the legacy `*-deck.svg` sheets.
  - Generated 3 bespoke Nano Banana widescreen game boards (`public/decks/{stars,realms,magic}-board.webp`) replacing the placeholder `stars.svg`, `realms.svg` and `magic.svg` backdrops on the table, home screen and style picker thumbnails, with solid dark seat backings so all numbers and turn state stay high-contrast.
  - Translated property names in both play/swipe and itemized payment turn-log lines (`logText`), themed House/Hotel labels in opponent set views, and skipped re-running the home card-fan deal animation when toggling styles.
- **Checked:** `npm test` (deck & board WebP verification, 500-game bot sim with 0 stuck, payment audit, bot difficulty, 17-step tutorial, levels, and Nexus integration) plus muted headless Chrome checks at 375×812, 1366×768 and 1920×1080 across all three mods with zero overflow or asset errors.
- **In progress:** nothing.

## 2026-12-19 · ChatGPT / Codex (illustrated decks)
- Added themed titles and 15 original scenes per style across all 106 cards. Shared names remain visible for tutorial and multiplayer. No rule changes.
- Isolated muted browser tested all three viewport sizes and checked 106 faces per style at 125px. Nothing unfinished. Next check the live deck files after deploy.

## 2026-12-19 · ChatGPT / Codex (table styles)
- Added Galaxy, Realms and Wizardry alongside default Classic. Home, room and menus share a local dr_style preference. Original SVGs and scoped CSS only for art.
- npm test passed (500 wins, 0 stuck). Muted isolated headless shell checked home and tutorial switching and persistence at 375×812, 1366×768 and 1920×1080. No unfinished code. Next check production asset delivery.

## 2026-12-19 · ChatGPT / Codex (short phone tutorial)
- Limited tutorial coach height during Nope! decisions on short screens. The coach blocked the tabs at 320×568.
- Muted Chrome touch tests switched views and played Nope! against the tutorial Heist at 320×568, 360×740, 375×812, 390×844, 1366×768 and 1920×1080. No unfinished code. Physical phone testing remains optional.

## 2026-12-19 · ChatGPT / Codex (Nope! decisions)
- Added Action, My hand and My holdings views for responses and counters. Timer and game rules unchanged.
- npm test passed with 500 wins and zero stalls. Muted Chrome fixtures at 375×812, 1366×768 and 1920×1080 verified switching and button positions. Nothing unfinished. Next check timed play on a physical phone.

## 2026-12-19 · ChatGPT / Codex (mobile performance and UI)
- Stop looping touch-screen background, hand and turn effects. Skip hidden clock and tutorial layout updates. Muted Chrome tutorial reached the table with no infinite animations on phone. Next check a live timed table on physical phones.
- npm test passed. Browser checks at 375×812, 1366×768 and 1920×1080. No known unfinished code.

## 2026-12-17 · Claude (rent and payment audit)
- **State:** live and working.
- **Checked:** Nick asked whether bots pay rent correctly. 3,000 bot games (25k rent bills, 70k payments) audited: rent always matched the ladder (x2 Double Up, +3 house, +4 hotel), nobody underpaid while holding value, value moved 1:1. No engine bug found.
- **Changed:** payment log lines now itemize what was paid, e.g. "Bot Ava paid Nick 5M (3M from bank + Rose Court 2M)". Bots paying with property while their Bank shows 0M looked like invented money.
- **Added:** `test/payments.test.js` (in `npm test`) re-runs the audit over 400 games.
- **In progress:** nothing.

## 2026-12-16 · ChatGPT / Codex (game performance)
- Update selection and totals in place, batch label fitting, fade the turn glow, remove the unused miniSet renderer and styles.
- npm test passed. Payment, discard, tutorial, 500 bot games with no stalls. Payment selections averaged ~0.2 ms vs ~4.3 ms on a local fixture. Local muted browser checks included 375×812, 1366×768 and 1920×1080. No unfinished work. Next verify on physical high-refresh displays and iPhone Safari. Test browser limited to 60 Hz.

## 2026-12-15 · Claude (accessibility and wording QA pass)
- **State:** live and working.
- **Fixed:** gold 3px keyboard focus ring on every control (the browser default vanished on the felt); room code and chat inputs got labels.
- **Known and left:** hand-card descriptions are tiny on phones (names stay readable; the menu/options sheet repeats the text).
- **Wording rule:** computer players are "bots" everywhere players can see (Deal Rush, card tables, Isle Rush, Hearthlands). Code comments may still say computer.
- **In progress:** nothing.

## 2026-12-15 · Codex / Astra (classic two-color wilds)
- Restored the original Deal Rush colored markers, independent rent ladders and full-set badges. Equal grid columns reserve the entire right ladder. Kept enlarged preview sizing and the glass lobby.
- Signed-in Chrome emulation checked 7 pairs × 8 widths, plus the 320 × 568 action sheet. Local rollback tag pre-wild-restore-a8eea21. No unfinished edits. Physical Safari still untested.

## 2026-12-15 · Codex / Astra (mobile glass pass)
- Replaced the two competing rent ladders with a shared count column and named rent columns in cardHTML. Confirmed values and fit on all seven combinations across eight sizes. Checked the enlarged Green/Railroad sheet at 320 × 568. Glass controls and a compact identity strip bring Play now into view at 375 × 812.
- Local signed-in Chrome checks at 375 × 812 and overflow checks at 320, 375, 430, 1366 and 1920. Before/after in Astra-QA/beauty/Mobile-comparison.html outside Git. Local rollback tag `pre-beauty-855a0ec`. No unfinished edits. Physical Safari remains untested.

## 2026-12-15 · Claude (shipped Codex/Astra UI pass)
- **State:** live and working.
- **Shipped:** emerald home with Friends & invites moved top-right, tagline "Collect three sets to win", 44px controls, system font on the table bars.
- **Checked:** `npm test`; Astra-QA/glass harness played a full bot game at 375×812 (PASS).
- **Review fix:** content panels are solid again; glass only on floating chrome, inside `@supports`, blur 20px / saturate 160% (nicks-nexus/DESIGN.md).
- **In progress:** nothing.

## 2026-12-15 · Claude (Nexus coin pop-up)
- **State:** live and working.
- **Changed:** one line on the end screen: `window.NexusCoins?.afterGame('deal-rush')`. The hub's `/js/access.js` loads `/js/coin-drop.js`, which asks the hub what the match paid and shows "+N coins". All logic lives in nicks-nexus; see its HANDOFF.
- **Left alone:** the uncommitted UI edits already in this working tree (from a Codex/Astra session around 16:06–16:10) are not part of this commit and are still unstaged.
- **In progress:** nothing.

## 2026-12-15 · Claude (Astra QA fixes)
- **State:** live and working. Astra QA targeted pass (items 1–9), finished. Full status in the session report and `nicks-nexus/qa/astra-fixes/` (before/after shots).
- **Changed (9109311):** tutorial step 4 now says "Tap the 2M cash card". The target card is raised and fully tappable; other hand cards and off-step sheet options are blocked. The coach text switches while a sheet is open. Sheets scroll their target into view. Hand cards are focusable buttons (Enter/Space). Passive tutorial steps lock the table from Tab. Phone hands of 7+ cards use two rows (about 66px per card at 375 instead of 30). 44px Skip, chips and coach buttons.
- **Checked:** `npm test`. Automated walk through all 17 tutorial steps by tapping ring centres. Hand at 375 to 1920.
- **Limits:** the tutorial's last-play line can read "You's turn" (not fixed, out of scope).
- **In progress:** nothing.

## 2026-12-15 · Astra (members only)

Delay client launch until Google sign-in and username selection. Verify Nexus tickets on create, join, restore and leave. Seats are account-bound. Updated test fixtures to require valid admission.

Rollback tag pre-members-20261215. Deploy all four together. Local onboarding uses the development sign-in flow. Check Google consent on a physical phone next. Older anonymous seats cannot be resumed as ranked accounts.

## 2026-12-15 · Astra (game menus and ranked XP)

Explicit menu link avoids instant reconnect from Nexus. Reports include per-seat bot difficulty.

Local rollback tag pre-ranked-20261215. Local mobile menu tests passed. Next check real Google sign-in and cross-device ranking.

## 2026-12-15 · Astra (card tables and mobile)

Nexus bot links open setup and tutorial before any game starts. Added Nexus friends, parked solo restore, live forfeit handling and payment layout fixes. Create lobby still creates a room.

Local rollback tag pre-tables-20261215. QA evidence in sibling Astra-QA/pre-tables. Next check production on physical iOS, especially touch, scrolling and invite handoff.

## 2026-12-15 · Astra (production release)
- Release from main. Pre-release code saved under local tag before-astra-20261215-1315 and in ../Astra-QA/live-before/.
- Touch previews follow horizontal slides and clear on redraw, cancellation, release or loss of focus. Increased contrast on floating controls and added glass to menu sheets. Verified quick taps, preview, cancellation, redraw and bot interruption in muted touch Chrome.
- Isolated each hand card to prevent lower cash badges covering Nope! and Collect. Reproduced and checked the fix at 375/390/393/430px.
- Next: test on physical iPhone Safari and review remaining Claude QA items. No active editing.

## 2026-12-15 · Claude (mobile UI polish)
- **State:** live and working.
- **Changed (all in `public/table.css`, plus the viewport tag):**
  - Pinch zoom works again (no `user-scalable=no`); double-tap zoom is blocked with `touch-action`.
  - Top-bar buttons and the Home pill use glass with a solid fallback, and are 44px.
  - Safe-area padding on the top bar and hand.
  - Fixed: the hidden toast peeked out as a dark bump under the notch.
  - The Home pill no longer floats over the lobby while you scroll.
  - Phones: the chat switch is now a 44px icon, so whose-turn text fits. "Play up to N more cards" reads as one line.
  - On touch screens in the wide layout (iPad), tabs, emotes and toggles are 44px.
- **In progress:** nothing. The repo is free.
- **Next ideas:** the ≡ menu and prompt sheets could use the same glass scrim. The phone table has a big empty middle when you have no properties.

## 2026-12-15 · Claude
- **State:** live and working.
- **Changed:** set up GitHub + Render; added `AGENTS.md` / `HANDOFF.md`.
- **In progress:** nothing. The repo is free to pick up.
- **Next ideas:** see `nicks-nexus/QA-REPORT.md` ("Freshen up" lists per game).
