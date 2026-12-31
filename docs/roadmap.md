# Roadmap

> summary: The build plan for 52 Chaser: waves of parallel tasks, what each task delivers, and which spec feature it covers.
> Wave 3b holds the rule changes from the spec audit on 28 December 2026 (D22 to D50 in `decisions.md`).
> The section “Open” at the end lists the steps between the first deploy and the public launch.
> The section “Launch” lists how to find the first users, from posts that the owner saved (31 December 2026).
> Feature numbers are those in `product-requirements.md`. “Later” features are not included (D18).

| Wave | Task | Delivers | Features |
| --- | --- | --- | --- |
| 1 | Scaffold the project | Tooling, folders, CI | – |
| 2 | Rules engine | Weeks, boons, stages, stack, year, badges, suggestions | 2, 3, 6, 7, 8, 9, 11 |
| 2 | Library and safety data | 52 challenges, safety checks, support contacts | 2, 12 |
| 2 | Design system | Tokens, fonts, card, components, corrected design guide | – |
| 2 | Storage and backup | Dexie, dispatch, hooks, backup | 13 |
| 2 | Worker APIs | Reminders. The sync store is gone since D91, the usage counts since D92 | 10 |
| 2 | Install and offline | Service worker, manifest, icons, push client | 10, 14 |
| 3 | Setup and choosing screens | Install steps, set-up, choose, safety, write your own | 1, 2, 3, 4, 9, 12, 14 |
| 3 | Today and check-in screens | Card, six check-in types, stack, day after a miss | 3, 5, 8 |
| 3 | Review and boon screens | Weekly review, habit question, boons, pauses | 6, 7, 8 |
| 3 | Year, cards and settings screens | Year, badges, library, settings, backup, privacy | 2, 11, 13 |
| 3 | People and outings | “Call” and “Text”, outing steps and calendar file. They replace the lists since D91 | 16, 17 |
| 3 | Reminders client | Reminder settings | 10 |
| 3b | Monday weeks | Engine: fixed weeks, open days, late review, rewards at the review, pauses, stopping, year cells (D22, D27 to D29, D47, D48) | 6, 7, 8, 11 |
| 3b | Seven check-ins | Engine, types and library: rest days and days off on every card, active days, boon cover (D50) | 5, 6, 7, 9 |
| 3b | Year plan | Engine, types and storage: 52 planned cards, random cards, “saved for later”, joining the stack, the next year (D23 to D26, D49) | 2, 8, 11, 13 |
| 3b | Smaller rules | Own number, smoke-free, kept habits, taking a card again, morning cards, card details (D30, D31, D34, D37, D38, D40) | 3, 5, 8, 9 |
| 3b | Checks after a pause | Safety check asked again, light version hint (D32, D33) | 7, 12 |
| 3b | Planning screens | Plan in set-up, swap and move in the Year view, saved cards, notice when a card is overwritten (D22 to D26) | 1, 2, 11 |
| 3b | Changes to finished screens | Review, Today, open days, “Not today”, optional details, cue, pauses, the “Rest day” button and seven shapes on every card (D26 to D29, D33 to D36, D39, D47, D48, D50) | 4, 5, 6, 7 |
| 3b | Quiet reminders and privacy | “Quiet until” date in the app and the Worker, privacy text (D41, D44) | 10 |
| 3b | Data and install | Move from Safari to the installed app, backup warning, protected storage, theme colour (D42, D45, D46) | 13, 14 |
| 3b | Design guide | Bring the screens and wording in line with D22 to D50, with a shape for the rest day | – |
| 4 | End-to-end tests | Full user journeys, offline, accessibility | all |
| 4 | Spec audit | Each acceptance line checked against the app | all |
| 4 | Security and privacy review | Worker, stored data, dependencies | 10, 13 |
| 4 | Fixes | Everything the three checks find | all |

A wave starts when the one before it is merged and its tests pass. In wave 3b, “Monday weeks” and “Seven check-ins” come first and “Year plan” second, because the other tasks build on them.

The human steps are listed at the end of `decisions.md`.

The security review of 28 December 2026 found three points, all in private sync. Private sync is gone since 29 December 2026 (D91).

## Open

The app is online at `https://52.chaser.page` since 28 December 2026. These steps are open:

1. **Reminder on a real phone:** receive one reminder with the app closed. The push keys are set, but no phone has received a reminder yet.
2. **Trademark lawyer:** have the name and the logo checked before the public launch (item 4 of the open list in `decisions.md`).

## Backup to Google Drive (D87)

Built and switched on, on 29 December 2026. The Google project is `chaser-519219`, the app is published there, and the support address on the consent screen is a Google Group (52chaser at googlegroups.com). These steps are open:

1. **Test now:** turn the backup on with a real Google account, on an iPhone and on an Android phone, in the installed app. The way back from Google into an installed app is the largest risk. If it opens another browser there, the app says “The sign-in didn’t come back to this app”. Then the sign-in needs a window of its own.
2. **Owner:** let Google verify the brand, so that the consent screen shows the name and the logo. Google checks the privacy text for this, so finish the legal review first.

## Launch: the first users

From posts that the owner saved for later, checked on 31 December 2026. Items 1 and 3 are work in this repository; items 2, 4 and 5 are for the owner.

1. **Five simulated first users:** before the small group tests on real phones, five subagents each play a different first user: the impatient one, the sceptic who reads the privacy text first, a phone on slow 3G, a non-native speaker, and the breaker who types junk and double-taps everything. Each goes in a real browser from the first screen to the first check-in, one of them in iPhone Safari with the install step. They take a screenshot at every place where they get confused or stuck. Done when every finding is fixed or listed here.
2. **A page that search engines find:** decide where it goes, before the app on `52.chaser.page` or on chaser.page. It says what the app does, shows the screenshots and the install steps, in English and German. Submit it to Google Search Console and Bing Webmaster Tools, then add pages for the searches that get impressions. Check: HTML that is there without JavaScript, a sitemap, robots.txt, a canonical address, one H1, a title and description of its own, alt texts, WebP images, layout shift under 0.1, loading under 2 seconds. Done when Search Console shows the page as indexed.
3. **Five screenshots that sell:** one background that runs through all five, the logo first, the best number at the top, large headlines with few words, one phone tilted across two screenshots, a curve that goes up instead of a long list. Add them to the web app manifest (`screenshots`), so that Chrome on Android shows a larger install dialog, and use them on the page from item 2. English and German. Done when the manifest has them.
4. **The first three short videos:** a 10-second demo that shows the result first (a year with ticks), a slideshow without a face (“5 small habits that …”) with the app on the last slide, and answers to questions that testers asked. Later: answers to critical comments, and trial reels on Instagram. Done when three videos are online.
5. **The first 100 users, by hand:** the first three come from people you know. Write 100 messages yourself before any tool: under 75 words, one question that is easy to answer, no link in the first message, and follow up two to four times. Use messengers, LinkedIn or introductions, not cold email to businesses (§ 7 UWG). Done when 100 people were asked and their answers are noted.

## Later: a real app for iPhone and Android (D92)

Start this only when every open step above is done. The web app stays.

1. **Try it:** put the web app into a shell for both systems, such as Capacitor, and let the phone make the reminders. They then need no server, no push address and no database, and can leave out a day that is done.
2. **Decide what makes it more than the website:** Apple refuses apps that are only a repackaged website. Reminders made on the phone are one reason. Screen time, sleep data and a widget are others.
3. **Accounts:** the owner needs an Apple developer account and a Google Play developer account. Both cost money.
4. **Move the data:** people take their cards along with a backup file (D84).
5. **Then:** when nobody uses the web reminders any more, remove the reminder server and its database.
6. **Before the first submission to Apple:** read the updated App Review Guidelines (hidden features, creative assets, developer conduct, external payment links). In the EU, Apple shows the name and address of a trader (DSA), so set up a business address first. If the app is shown on TikTok or Instagram, give the link in the bio a page that asks people to open it in their browser, because the in-app browsers block links to the stores.
