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
| 3 | People and outings | People list, outing planner. Released with D80 | 15, 16 |
| 3 | Reminders client | Reminder settings, usage consent. The sync client is released with D80 | 10 |
| 3b | Monday weeks | Engine: fixed weeks, open days, late review, rewards at the review, pauses, stopping, year cells (D22, D27 to D29, D47, D48) | 6, 7, 8, 11 |
| 3b | Seven check-ins | Engine, types and library: rest days and days off on every card, active days, boon cover (D50) | 5, 6, 7, 9 |
| 3b | Year plan | Engine, types and storage: 52 planned cards, random cards, “saved for later”, joining the stack, the next year (D23 to D26, D49) | 2, 8, 11, 13 |
| 3b | Smaller rules | Own number, smoke-free, kept habits, taking a card again, morning cards, card details (D30, D31, D34, D37, D38, D40) | 3, 5, 8, 9 |
| 3b | Checks after a pause | Safety check asked again, light version hint (D32, D33) | 7, 12 |
| 3b | Planning screens | Plan in set-up, swap and move in the Year view, saved cards, notice when a card is overwritten (D22 to D26) | 1, 2, 11 |
| 3b | Changes to finished screens | Review, Today, open days, “Not today”, optional details, cue, pauses, the “Rest day” button and seven shapes on every card (D26 to D29, D33 to D36, D39, D47, D48, D50) | 4, 5, 6, 7 |
| 3b | Quiet reminders and privacy | “Quiet until” date in the app and the Worker, privacy text, usage counts (D41, D44) | 10 |
| 3b | Data and install | Move from Safari to the installed app, backup warning, protected storage, theme colour (D42, D45, D46) | 13, 14 |
| 3b | First release only | Hide the people list, the outing planner and sync (D43). Undone with D80 | 15, 16, 17 |
| 3b | Design guide | Bring the screens and wording in line with D22 to D50, with a shape for the rest day | – |
| 4 | End-to-end tests | Full user journeys, offline, accessibility | all |
| 4 | Spec audit | Each acceptance line checked against the app | all |
| 4 | Security and privacy review | Worker, stored data, dependencies | 10, 13 |
| 4 | Fixes | Everything the three checks find | all |

A wave starts when the one before it is merged and its tests pass. In wave 3b, “Monday weeks” and “Seven check-ins” come first and “Year plan” second, because the other tasks build on them.

The human steps are listed at the end of `decisions.md`.

The security review of 28 December 2026 found three points in sync: erased data could come back, the copy on the server stayed after “Erase everything”, and made-up copies could fill the database. All three are fixed (D78, D81). Sync, people and outings are released since 29 December 2026 (D80).

## Open

The app is online at `https://52.chaser.page` since 28 December 2026. These steps are open:

1. **Reminder on a real phone:** receive one reminder with the app closed. The push keys are set, but no phone has received a reminder yet.
2. **Trademark lawyer:** have the name and the logo checked before the public launch (item 4 of the open list in `decisions.md`).

## Backup to Google Drive (D87)

Built on 29 December 2026, but not offered yet: the app shows it only in a build that has a Google client. These steps are open:

1. **Owner:** make the Google client and set the two values. The steps are in `deploy.md`, “Backup to Google Drive”.
2. **Test, right after step 1:** turn the backup on with a real Google account, on an iPhone and on an Android phone, in the installed app. The way back from Google into an installed app is the largest risk. If it opens another browser there, the app says “The sign-in didn’t come back to this app”. Then the sign-in needs a window of its own.
3. **Owner:** let Google verify the brand, so that the consent screen shows the name and the logo. Google checks the privacy text for this, so finish the legal review first.
