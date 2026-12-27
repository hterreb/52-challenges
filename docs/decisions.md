# Decisions

> summary: Rules that were settled after the first draft of the spec, with the reason for each.
> They win over `product-requirements.md` and `design-guide.html` where those are unclear.
> IDs (D1 to D50) are stable. Code comments and tests refer to them.
> D22 to D50 come from the spec audit on 28 December 2026. Where they differ from D1 to D21, they win.
> Replaced: D1 and D2 in full, the 28-day count in D7 (see D31), and the noon limit in D10 (see D47). All others still apply.

| ID | Decision | Why |
| --- | --- | --- |
| D1 | Replaced by D22, D23, D27 and D28. (It was: a shared seven-day week that starts on the day the review is answered.) | Weeks now start on Monday. |
| D2 | Replaced by D50. (It was: with fewer than seven days needed, a day is missed only when the goal is out of reach.) | Every card now needs a check-in on every day. |
| D3 | Boons can cover at most `min(2, floor(needed / 2))` days per challenge per week, where `needed` is the number of active days (D50): 2 for 4 to 7 days, 1 for 2 or 3 days, 0 for 1 day. | Otherwise boons alone could make a good week with nothing done. |
| D4 | You can switch to the light version during a week and keep the days already done. The week can still be a good week, but it earns no boon. A week that starts light earns a boon as usual. | Otherwise switching would beat using a boon. |
| D5 | The corner number is the good week you are working on: `min(10, goodWeeks + 1)`. It turns to K when the challenge is kept. | After a short week, “the week you’re on” would pass ten too early. |
| D6 | “Kept” needs ten good weeks and an answer of 3 or more. Below 3 there is no “Keep it” button. The question comes back after two more good weeks. “Give it more time” also asks again after two more good weeks. | The spec sets 3 as the limit. |
| D7 | Smoke-free: no boon can cover a day. Paused days are left out of the 28-day count and do not break it (the count is replaced by D31). The app shows no streak. | A pause stops every challenge at once. |
| D8 | Your own challenges are checked for words on fasting, calories, weight, alcohol and smoking. A match shows the safety check. A fast of more than 12 hours cannot be saved, and neither can a calorie or weight goal. | Free text cannot be controlled fully, so this is a best effort. |
| D9 | Each challenge has its own number of active days (D50) for the light version. | “Four evenings” is not seven days. |
| D10 | The “Yesterday is open” notice also offers “I did it” until noon (the noon limit is replaced by D47). | The spec allows late check-ins until noon. |
| D11 | Support contacts and emergency numbers come from one table by country, with a general entry for all other countries. The country is guessed from the device and can be changed in Settings. | The launch country is still open. |
| D12 | The reminder server sends an empty message. The service worker writes the text on the phone, and adds the challenge name only if the person turned that on. | The server never learns a challenge name. |
| D13 | Usage counts are off until the person agrees. They are plain counters with no ID, names or text. An own challenge is counted as “own”. | Privacy section of the spec. |
| D14 | Private sync is off by default, asks for explicit consent, and encrypts on the phone. It must not be switched on in production before a legal review. | Privacy section of the spec. |
| D15 | Cards are built as HTML text with SVG shapes, sized in rem. | Text in the sample SVG cards does not wrap at 200%. |
| D16 | The name is “52 Starts”. The tagline is “Start one small challenge a week. Keep the ones that suit you.” Both are constants in `src/config.ts`. They replace the working title “52 Challenges”. The repository, the package, the Cloudflare names and the calendar IDs keep `52-challenges`. | The number 52 is the core of the idea. The old name was already used for card games and is close to many savings apps. |
| D17 | “Hide food challenges” hides every challenge about eating. “Only one food challenge at a time” applies only to those marked **Food** in the library. | They are two different rules. |
| D18 | “Later” in the spec (a shared week with a friend, more languages, app store versions) is not part of this build. | The spec does not define it. |
| D19 | The alcohol warning shows on days 1 to 3 of every alcohol week, not only the first. | It is the safer reading of the spec. |
| D20 | The overnight fast and a workout never run together. A kept habit counts too, unless its latest weekly check says it is no longer done. All other limits ignore kept habits. | The risk stays while the habit goes on. |
| D21 | The weekly check on a kept habit is due seven days after it was kept or last answered, also when no week is running. | Someone with only kept habits still gets it. |
| D22 | Every week runs from Monday 00:00 to Sunday, for everyone. All running challenges share it. A new card always starts on a Monday, the very first card too. The “choose a start day” step in set-up becomes “plan your year”. | One fixed week is simple to explain, and it makes a planned year possible. |
| D23 | The year is 52 calendar weeks from the first Monday, and it is planned in set-up. Each week has one planned card. Weeks the person does not fill get a random card. The Year view shows every coming card. A card can be swapped or moved before it starts, and swapped in its own week until the first check-in. Random and chosen cards look the same. | Nobody has to plan 52 weeks by hand, and nobody is stuck with a card they did not choose. |
| D24 | A random card is never hidden and never has a safety check, a hidden topic, or a food or fasting clash with a running card (D17, D20). The suits stay even. Cards that are “saved for later” are used first. No card comes twice while others are left. If the person planned a card with a safety check, the app asks the check before its Monday. Without an answer, a random card takes its place and the planned card is saved for later. If the answer means the card is not suitable, the card is hidden and a random card takes its place. The workout check only advises and never blocks. | Nobody starts a risky challenge by chance. |
| D25 | A planned card starts by itself only when no other card is running. If a card is kept going, it overwrites the planned card of the next week. The app says so and puts the planned card into “saved for later”. | Habits need more than one week, and no planned card disappears unseen. |
| D26 | When a slot is open (the newest card is steady and fewer than three run), the review offers “Add next week’s card” or “Not yet”. Without an answer, the planned card is saved for later. | Nobody gets a second card without choosing it. |
| D27 | The weekly review opens when Sunday is over, or on Sunday once every running challenge has reached its goal. If nobody answers, the cards carry on unchanged, and D25 applies. After a long absence there is one review for all the weeks. A week with no check-in at all shows as empty, not short. | The calendar does not wait for an answer. |
| D28 | A pause can start and end on any day, from today on. This includes the health pause. A week it touches shows as paused and is neither good nor short. If the goal is still reached, it is a good week. A holiday pause costs 1 boon for each 7 days. If a holiday of two boons ends within 7 days, one boon comes back. If a pause covers a whole week, the planned card is saved for later. | A fixed week cannot be stopped and picked up later. |
| D29 | A challenge can be stopped on any day. The week stays in the year as a short week, and earlier good weeks stay. The next card starts on the next Monday. | Stopping at once matters for alcohol and fasting. |
| D30 | “Your own number” changes the amount only. The active days a week (D50) stay as the card sets them. Someone who wants other days writes their own card. An own workout card has four active days at most. | Otherwise one tap a week could earn a boon. |
| D31 | The 28 smoke-free days are four good weeks in a row. The review says so once. Paused weeks do not break the row. The light version (“none at home”) does not count towards it. There is no day count. This replaces the 28-day count in D7. | A good smoke-free week already needs seven days and no boon. |
| D32 | After any pause, the safety check of a card is asked again before the card continues. The warning days stay as in D19. | Much can change during a pause, such as drinking again or a pregnancy. |
| D33 | The light version suggested after a pause follows D4: a switch during a week earns no boon. The suggestion says so. | The rule stays the same everywhere. |
| D34 | One “no” in the weekly check on a kept habit changes nothing. After two in a row, the app offers to bring the card back when a slot is free. It stays kept until the person says yes. | One bad week is not the end of a habit. |
| D35 | One tap on “Done for today” always counts, for all six check-in types. A number, text, timer or name is optional. | Nobody has to write down private things to get credit. |
| D36 | “Not today” offers three things: go lighter, pause, or leave it. It saves nothing by itself. | The button was drawn but never defined. |
| D37 | If a finished challenge is taken again, its good weeks carry on. | The count never goes down. |
| D38 | Sleep enough, Same bedtime, Overnight fast, Phone in the bedroom and Phone in the first hour count for the day the person wakes up. They can be checked in from the morning on. The evening rule does not apply to them. | The result is known in the morning. |
| D39 | All other “Go without” cards have no “after what?” question. Their reminder comes at the evening time. | They last all day, and a check-in opens only then. |
| D40 | Spending, bedtime and prayer cards ask for the limit or the time when they are planned. If the card was assigned at random, the app asks before the first check-in. The gratitude journal needs one active day a week (D50) after its first week. | Without these details the goal is not clear. |
| D41 | The phone tells the reminder server a “quiet until” date after the last check-in of a day and at the start of a pause. The server learns the date, not the reason. Reminders start again by themselves. Without a connection, a reminder can still arrive. | An iPhone must show something for every message, so the server must not send one. |
| D42 | On iPhone, the app works fully in Safari. When someone installs it, the app helps them save a backup file and load it in the installed app. | The two do not share data. |
| D43 | The people list, the outing planner and private sync belong to the second release. Code that is already written stays, but the first release does not show it. | The first release is tested on its own, and sync needs a legal review (D14). |
| D44 | The privacy text names everything the reminder server stores: reminder times, push address, time zone and the “quiet until” date. A card hidden by a safety check is not counted in the usage counts. | Such a count would give away a health answer. |
| D45 | The app warns that anyone who has a backup file can read it. It asks the phone to protect the stored data. Settings has “Erase everything”. | The data is private and exists only once. |
| D46 | The theme colour is the app background: `#CFDDD6` in light mode and `#12312D` in dark mode. | `src/config.ts` holds the page colour of the design guide instead. |
| D47 | Every past day of a week stays open until it is checked in or covered, or until the review of that week is answered. There is no noon limit. The evening rule applies only to today. | People fill in a day when they get to it. |
| D48 | A week closes only when its review is answered. Boons, good weeks and badges (the comeback badge too) are given at that moment, never before. A boon needs all seven check-ins (D50). A covered week is a good week without a boon, as before. The habit question is part of the review, so no card is kept without an answer. | A reward stands for a finished week that the person has looked at. |
| D49 | After week 52 the app plans the next 52 weeks in the same way. Cards that are saved for later and cards the person has not had yet come first. Running cards, good weeks, boons and badges carry on. | A new year is not a new start from zero. |
| D50 | Every card needs seven check-ins a week, one for each day. A card with fewer than seven active days fills the other days with a rest day, which is a check-in too. A workout card needs four workouts and three rest days. On all other cards it is called a “day off”. A week is full when all seven days are checked in and enough of them are active. There are never more rest days than seven minus the active days. A fifth workout fills its day but earns nothing extra. While rest days are left, the second button says “Rest day” or “Day off” instead of “Not today”. A rest day can be checked in at any time of the day. Boons cover active days only, because a rest day can still be checked in later (D47). A paused day counts as a day off, so a paused week can still reach its goal (D28). Every card shows seven shapes, and a rest day has its own shape. | One rule for every card, and rest is part of the plan. |

## Open, and only a person can close them

1. A clinician reviews the safety wording and the support contacts. They also decide if the alcohol warning should last longer than days 1 to 3, because withdrawal can last up to 7 days.
2. Five people try the card and boon screens.
3. A small group tests on real iPhones and Android phones.
4. The domain and the trademark check for “52 Starts” (D16).
5. A legal review of sync and of the privacy text.
6. The launch countries, and how the app makes money.
