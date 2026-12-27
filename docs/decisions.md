# Decisions

> summary: Rules that were settled after the first draft of the spec, with the reason for each.
> They win over `product-requirements.md` and `design-guide.html` where those are unclear.
> IDs (D1 to D21) are stable. Code comments and tests refer to them.

| ID | Decision | Why |
| --- | --- | --- |
| D1 | All running challenges share one seven-day week. A new challenge joins when a week starts. The weekly review opens once day 7 is over, or on day 7 when every running challenge has reached its goal. The next week starts on the day the review is answered, but never before the day after day 7. Days between two weeks count for nothing. A pause stops the shared week. The year has 52 cells: each week fills one, and each full seven days of a pause fills one. | One clock keeps the year view, the stack and pauses in step. |
| D2 | With fewer than seven days needed, a day is missed only when the days left (today included) can no longer reach the goal. `missed = max(0, needed - done - covered - daysLeft)`. With seven days this is the same as missing a day. | A four-day challenge has three free days. |
| D3 | Boons can cover at most `min(2, floor(needed / 2))` days per challenge per week: 2 for 4 to 7 days, 1 for 2 or 3 days, 0 for 1 day. | Otherwise boons alone could make a good week with nothing done. |
| D4 | You can switch to the light version during a week and keep the days already done. The week can still be a good week, but it earns no boon. A week that starts light earns a boon as usual. | Otherwise switching would beat using a boon. |
| D5 | The corner number is the good week you are working on: `min(10, goodWeeks + 1)`. It turns to K when the challenge is kept. | After a short week, “the week you’re on” would pass ten too early. |
| D6 | “Kept” needs ten good weeks and an answer of 3 or more. Below 3 there is no “Keep it” button. The question comes back after two more good weeks. “Give it more time” also asks again after two more good weeks. | The spec sets 3 as the limit. |
| D7 | Smoke-free: no boon can cover a day. Paused days are left out of the 28-day count and do not break it. The app shows no streak. | A pause stops every challenge at once. |
| D8 | Your own challenges are checked for words on fasting, calories, weight, alcohol and smoking. A match shows the safety check. A fast of more than 12 hours cannot be saved, and neither can a calorie or weight goal. | Free text cannot be controlled fully, so this is a best effort. |
| D9 | Each challenge has its own number of days for the light version. | “Four evenings” is not seven days. |
| D10 | The “Yesterday is open” notice also offers “I did it” until noon. | The spec allows late check-ins until noon. |
| D11 | Support contacts and emergency numbers come from one table by country, with a general entry for all other countries. The country is guessed from the device and can be changed in Settings. | The launch country is still open. |
| D12 | The reminder server sends an empty message. The service worker writes the text on the phone, and adds the challenge name only if the person turned that on. | The server never learns a challenge name. |
| D13 | Usage counts are off until the person agrees. They are plain counters with no ID, names or text. An own challenge is counted as “own”. | Privacy section of the spec. |
| D14 | Private sync is off by default, asks for explicit consent, and encrypts on the phone. It must not be switched on in production before a legal review. | Privacy section of the spec. |
| D15 | Cards are built as HTML text with SVG shapes, sized in rem. | Text in the sample SVG cards does not wrap at 200%. |
| D16 | The name “52 Challenges” is a working title. It is one constant in `src/config.ts`. | It will change. |
| D17 | “Hide food challenges” hides every challenge about eating. “Only one food challenge at a time” applies only to those marked **Food** in the library. | They are two different rules. |
| D18 | “Later” in the spec (a shared week with a friend, more languages, app store versions) is not part of this build. | The spec does not define it. |
| D19 | The alcohol warning shows on days 1 to 3 of every alcohol week, not only the first. | It is the safer reading of the spec. |
| D20 | The overnight fast and a workout never run together. A kept habit counts too, unless its latest weekly check says it is no longer done. All other limits ignore kept habits. | The risk stays while the habit goes on. |
| D21 | The weekly check on a kept habit is due seven days after it was kept or last answered, also when no week is running. | Someone with only kept habits still gets it. |

## Open, and only a person can close them

1. A clinician reviews the safety wording and the support contacts.
2. Five people try the card and boon screens.
3. A small group tests on real iPhones and Android phones.
4. The final name, the domain and the trademark check.
5. A legal review of sync and of the privacy text.
6. The launch countries, and how the app makes money.
