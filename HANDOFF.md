# Handoff log

Newest entry first. Every AI adds one when it stops working.

## 2026-12-15 · Claude (IN PROGRESS)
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
