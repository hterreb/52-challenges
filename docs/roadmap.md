# Roadmap

> summary: The build plan for 52 Challenges: four waves of parallel tasks, what each task delivers, and which spec feature it covers.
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
| 3 | People and outings | People list, outing planner | 15, 16 |
| 3 | Reminders and sync client | Reminder settings, sync, usage consent | 10, 17 |
| 4 | End-to-end tests | Full user journeys, offline, accessibility | all |
| 4 | Spec audit | Each acceptance line checked against the app | all |
| 4 | Security and privacy review | Worker, crypto, stored data, dependencies | 10, 13, 17 |
| 4 | Fixes | Everything the three checks find | all |

A wave starts when the one before it is merged and its tests pass. The human steps are listed at the end of `decisions.md`.
