# Handoff log

Newest entry first. Every AI adds one when it stops working.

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

## 2026-12-15 · Claude (interrupted, superseded by Astra above)
- **State:** mid-task. Targeted UI fixes from Astra's QA pass. Please don't start other UI work here until this entry is replaced.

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
