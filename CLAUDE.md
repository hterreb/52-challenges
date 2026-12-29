# CLAUDE.md

> summary: 52 Chaser, an installable web app that gives you one small challenge a week. This file holds the working rules for agents.
> GitHub: hterreb/52-challenges (public).

## Sources of truth, in this order

1. `docs/decisions.md`: all settled rules.
2. `docs/product-requirements.md`: what the app does.
3. `docs/design-guide.html`: how it looks. It is about 217 KB because of embedded fonts. Read it with a script that drops the `data:` strings, never whole.
4. `docs/architecture.md` and `src/domain/types.ts`: how the parts fit together.

If two of them disagree and `decisions.md` does not settle it, say so. Do not pick one silently.

## Rules

- Smallest code that meets the spec. No speculative options, no wrappers with one user, no new dependency without a strong reason.
- Rules live in `src/domain/engine/`, never in a screen. Screens never touch Dexie or `fetch`.
- Every rule in the spec has a test. Test behaviour, not implementation.
- Never write “streak”, “failed”, “broken”, “lost”, “cheat day”, “guilty” or “don’t give up” in the interface. Wording follows the design guide.
- No calories, weight, body measurements or before-and-after photos anywhere.
- Lock-screen text never names a challenge unless the person turned that on.
- Nothing leaves the device without consent. No trackers. No third-party requests at runtime, except to Google Drive for a person who turned on that backup (D87).
- This repository is public. Never commit keys, tokens, personal data or local paths.
- Code, docs and commits are in English, with British spelling and curly apostrophes in interface text. The interface is in English and German (D79): write the English text with `t()` and add the German one to `src/i18n/de.ts`. Without it, the code does not compile. The German wording rules are at the top of that file.

## Commands

Use Node 24: `export PATH=/opt/homebrew/opt/node@24/bin:$PATH`.

- `npm run dev`, `npm run build`, `npm run preview`
- `npm run typecheck`, `npm test`, `npm run e2e`
