# Roadmap

> summary: The build plan for 52 Chaser: waves of parallel tasks, what each task delivers, and which spec feature it covers.
> Wave 3b holds the rule changes from the spec audit on 28 December 2026 (D22 to D50 in `decisions.md`).
> The section “Open” at the end lists the steps between the first deploy and the public launch.
> Feature numbers are those in `product-requirements.md`. “Later” features are not included (D18).

| Wave | Task | Delivers | Features |
| --- | --- | --- | --- |
| 1 | Scaffold the project | Tooling, folders, CI | – |
| 2 | Rules engine | Weeks, boons, stages, stack, year, badges, suggestions | 2, 3, 6, 7, 8, 9, 11 |
| 2 | Library and safety data | 52 challenges, safety checks, support contacts | 2, 12 |
| 2 | Design system | Tokens, fonts, card, components, corrected design guide | – |
| 2 | Storage and backup | Dexie, dispatch, hooks, backup, merge | 13 |
| 2 | Worker APIs | Reminders, encrypted sync store, usage counts | 10, 17 |
| 2 | Install and offline | Service worker, manifest, icons, push client | 10, 14 |
| 3 | Setup and choosing screens | Install steps, set-up, choose, safety, write your own | 1, 2, 3, 4, 9, 12, 14 |
| 3 | Today and check-in screens | Card, six check-in types, stack, day after a miss | 3, 5, 8 |
| 3 | Review and boon screens | Weekly review, habit question, boons, pauses | 6, 7, 8 |
| 3 | Year, cards and settings screens | Year, badges, library, settings, backup, privacy | 2, 11, 13 |
| 3 | People and outings | People list, outing planner. Built, but held for the second release (D43) | 15, 16 |
| 3 | Reminders client | Reminder settings, usage consent. The sync client is built too, but held for the second release (D43) | 10 |
| 3b | Monday weeks | Engine: fixed weeks, open days, late review, rewards at the review, pauses, stopping, year cells (D22, D27 to D29, D47, D48) | 6, 7, 8, 11 |
| 3b | Seven check-ins | Engine, types and library: rest days and days off on every card, active days, boon cover (D50) | 5, 6, 7, 9 |
| 3b | Year plan | Engine, types and storage: 52 planned cards, random cards, “saved for later”, joining the stack, the next year (D23 to D26, D49) | 2, 8, 11, 13 |
| 3b | Smaller rules | Own number, smoke-free, kept habits, taking a card again, morning cards, card details (D30, D31, D34, D37, D38, D40) | 3, 5, 8, 9 |
| 3b | Checks after a pause | Safety check asked again, light version hint (D32, D33) | 7, 12 |
| 3b | Planning screens | Plan in set-up, swap and move in the Year view, saved cards, notice when a card is overwritten (D22 to D26) | 1, 2, 11 |
| 3b | Changes to finished screens | Review, Today, open days, “Not today”, optional details, cue, pauses, the “Rest day” button and seven shapes on every card (D26 to D29, D33 to D36, D39, D47, D48, D50) | 4, 5, 6, 7 |
| 3b | Quiet reminders and privacy | “Quiet until” date in the app and the Worker, privacy text, usage counts (D41, D44) | 10 |
| 3b | Data and install | Move from Safari to the installed app, backup warning, protected storage, theme colour (D42, D45, D46) | 13, 14 |
| 3b | First release only | Hide the people list, the outing planner and sync (D43). Done | 15, 16, 17 |
| 3b | Design guide | Bring the screens and wording in line with D22 to D50, with a shape for the rest day | – |
| 4 | End-to-end tests | Full user journeys, offline, accessibility | all |
| 4 | Spec audit | Each acceptance line checked against the app | all |
| 4 | Security and privacy review | Worker, stored data, dependencies | 10, 13 |
| 4 | Fixes | Everything the three checks find | all |

A wave starts when the one before it is merged and its tests pass. In wave 3b, “Monday weeks” and “Seven check-ins” come first and “Year plan” second, because the other tasks build on them.

The second release needs a security review of sync and the legal review (D14). The human steps are listed at the end of `decisions.md`.

The security review of 28 December 2026 found three points in sync. Fix them before the second release:

- **Erased data comes back:** if “Erase everything” runs while sync waits for an answer, the answer writes all data back. `applySync` in `src/net/sync.ts` must check in the same transaction that sync is still on.
- **The copy on the server stays:** “Erase everything” does not delete it and does not say so. Afterwards nobody has the code to delete it for 12 months (`eraseWithReminders` in `src/net/reminders.ts`).
- **Sync can fill the database:** each made-up ID may store 1 MB, and the free plan has 500 MB. Reminders share this database, so they stop too.

## Open

The app is online at `https://52.chaser.page` since 28 December 2026. These steps are open:

1. **Reminder on a real phone:** receive one reminder with the app closed. The push keys are set, but no phone has received a reminder yet.
2. **Next deploy:** when the new week rules of wave 3b are merged, run all tests, apply new migrations and deploy. Testers start after this deploy, because it changes the data format on the phone.
3. **Deploy guide:** `deploy.md` says that steps 1 to 6 are done. Steps 7 to 9 are done too. Correct this with the next deploy.
4. **Trademark lawyer:** have the name and the logo checked before the public launch (item 4 of the open list in `decisions.md`).
