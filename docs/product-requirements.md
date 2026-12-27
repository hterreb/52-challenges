# 52 Challenges: product requirements

27 December 2026. “52 Challenges” is a working title. Rules marked **[D…]** were settled after the first draft; the reasons are in `decisions.md`.

52 Challenges is an installable web app that gives you one small challenge a week, lets you keep the ones that suit you, and turns them into habits one at a time.

**In this document**

1. Product requirements
2. Challenge library (all 52)
3. Habit research

The screens, colours and components are in the companion file, `design-guide.html`.

---

# Part 1. Product requirements

## How it works

1. **Get a card.** Each week the app suggests one challenge. You can take it, swap it, hide it for good, or write your own.
2. **Check in each day.** One tap fills in that day.
3. **Finish the week.** A full week earns a boon, and the first one earns a badge.
4. **Decide what’s next.** Keep the challenge going, make it harder or lighter, or finish it and get a new card.
5. **Stack.** After four good weeks the challenge is steady, and you can add a second one.
6. **Keep.** After about ten good weeks, if it feels automatic, it counts as a habit and leaves your stack.

Words used throughout:

| Word | Meaning |
| --- | --- |
| Challenge | One thing to do or go without, on a set number of days a week |
| Card | How a challenge looks on screen for one week |
| Suit | One of four areas: Body, Go without, Mind, People and plans |
| Boon | A token that covers a missed day or pauses everything for a holiday |
| Good week | A week where you reached the days needed, with or without boons |
| Stack | The challenges you are running at the same time |
| Kept | A challenge that has become a habit |

## Rules

These are the numbers to build from. The reasons are in Part 3.

### Weeks and check-ins

- A week is seven days from the day you start. Nobody waits for Monday. All running challenges share the same week, and a new one joins when a week starts. **[D1]**
- After day 7 the weekly review opens. The next week starts on the day you answer it, and days in between count for nothing. **[D1]**
- Each challenge needs a set number of days: seven for most, four for workouts, as few as one for planning an outing. With fewer than seven, a day only counts as missed once too few days are left to reach the goal. **[D2]**
- You can check in for today, or for yesterday until noon.
- “Go without” challenges can only be checked in from 6 pm, or a time you choose, because the day has to be mostly over.

### How a week ends

| Result | When | What happens |
| --- | --- | --- |
| Full week | Every needed day done | One boon, and it counts as a good week. No boon if you switched to the light version during that week **[D4]** |
| Covered week | Needed days reached using one or two boons | It counts as a good week |
| Short week | Fewer days than needed | Nothing is taken away. The app offers the light version |

### Boons

| Rule | Value |
| --- | --- |
| Starting balance | 1, given on day one |
| Earned | 1 for each full week of a challenge |
| Most you can hold | 4 |
| Cover a missed day | 1 boon, at most 2 per challenge per week, and never more than half of the days needed (so 2 for 4 to 7 days, 1 for 2 or 3 days, 0 for 1 day) **[D3]** |
| Holiday pause | 1 boon for up to 7 days, at most 14 days at a time |
| Health pause | Free, any length, no reason asked |
| Expiry and sale | Boons never expire and are never sold |

A pause stops every challenge at once. The week picks up where it left off, and the first week back suggests the light version.

### Extending and stacking

| Stage | Reached when | What changes |
| --- | --- | --- |
| Tried | 1 good week | You choose: keep going, change it, or finish |
| Steady | 4 good weeks | A new slot opens in your stack |
| Kept | 10 good weeks, and you answer 3 or more out of 5 to “I do this without having to remember” | It leaves the stack and moves to one quick check a week |

- One challenge at a time until the first is steady. Each new one must become steady before the next is added.
- Three active challenges at most. Kept ones don’t count towards the three.
- At a perfect pace, new challenges start in weeks 1, 5, 9 and 13, and the first one is kept after week 10. So three is also the most you would ever carry.
- If the answer to the “without having to remember” question is below 3, the challenge can’t be kept yet, and the app asks again after two more good weeks. **[D6]**
- The corner number on a card is the good week you are working on, from 1 to 10. It turns to K once the challenge is kept. **[D5]**
- Good weeks don’t have to be in a row, and a short week never lowers the count.
- Only one food challenge runs at a time, and the overnight fast never runs alongside a workout challenge.

### The year

- Your year is 52 cards from your first day. Every week adds one card, including repeats, so extending never puts you “behind”. Every full seven days of pause adds a pause card. **[D1]**
- The app suggests from the suit you have used least, skips anything hidden, and skips anything you did in the last 12 weeks.
- The first suggestion is always one with no safety check.

### Badges

First full week, a full week in all four suits, steady, kept, comeback (checking in the day after a miss), first card you wrote yourself, and 13, 26 and 52 weeks.

There are no badges for long unbroken streaks, for never using a boon, or for doing more than the goal. Those would push people to overdo it.

## Who it is for, and what already exists

It is for adults who like the idea of a yearly reset but drop daily trackers once they miss a few days.

| App | What its store listing offers | How this differs |
| --- | --- | --- |
| [Contender: Weekly Challenges](https://play.google.com/store/apps/details?id=com.contender.myapp&hl=en) (Android, 100+ downloads) | One shared challenge a week, or solo runs of six days, with badges and no extensions | You extend what works, and can pause for a holiday |
| [52weeks: Your Journey](https://apps.apple.com/hk/app/52weeks-your-journey/id6756171458?l=en-GB&platform=vision) (iPhone) | A new experience each week, with private notes and photos | Built around daily check-ins and habits |
| [Sevenly](https://apps.apple.com/mu/app/sevenly-journal-habits/id6748019848) (iPhone) | A weekly journal with habits and no streak pressure | Ready-made challenges and earned pauses |
| [Boon AI](https://play.google.com/store/apps/details?id=com.dodeyazilim.boon&hl=en_US) (Android) | A habit coach that can freeze and repair streaks | Weekly cards, no AI coach |

I found no app that joins weekly challenges, earned pauses and step-by-step stacking. The first two are close enough that those three things need to be obvious on first use.

## Features

### First release

| # | Feature | It works when |
| --- | --- | --- |
| 1 | **Set-up:** confirm 18 or over, choose topics to leave out, choose a start day | A new person sees their first card within four screens, with no account |
| 2 | **Weekly suggestion:** take, swap, hide, or write your own | A hidden challenge never comes back unless it is unhidden in Settings |
| 3 | **Amounts:** light, standard, or your own number | You can drop to light mid-week without losing days already done |
| 4 | **Cue:** “I’ll do it after…” | The cue shows on the card and sets the reminder time |
| 5 | **Daily check-in**, six types (below) | It takes one tap from opening the app, and works offline |
| 6 | **Weekly review** with badges | Every week ends in one of the three results above, and offers a next step |
| 7 | **Boons:** cover a day, holiday pause, health pause | The balance can’t go below 0 or above 4, and a pause never costs a good week |
| 8 | **Stages and stack** | A fourth active challenge can’t be added |
| 9 | **Your own challenges** | They earn boons, stages and a place in the year like any other card |
| 10 | **Reminders:** at most one a day per challenge | Lock-screen text never names the challenge unless you turn that on |
| 11 | **Year view** | All 52 weeks show at a glance on a phone |
| 12 | **Safety checks** (below) | A flagged challenge can’t start until its check is answered |
| 13 | **Backup:** save and load a file | A backup restores everything on a new phone |
| 14 | **Install and offline use** | The app opens and checks in with no connection |

Check-in types:

| Type | Used for |
| --- | --- |
| Tap | Walked, took the stairs, prayed |
| Reach a number | Hours slept, meals cooked |
| Stay under a number | Money spent, minutes of social media |
| Timer | Meditation, stretching, reading |
| Write | Gratitude, journal |
| Person | Which friend or relative you contacted |

### Second release

| # | Feature | It works when |
| --- | --- | --- |
| 15 | **People list:** names you type in, with a suggestion for today | Tapping a name opens a call or a text |
| 16 | **Outing planner:** what, when, with whom | It can be added to any calendar |
| 17 | **Private sync** between devices, encrypted before it leaves the phone | Nobody running the service can read it |

### Later

A shared week with a friend, more languages, and app store versions that can read screen time and sleep data.

## Safety

Some challenges can hurt some people. These rules are part of the first release, and a clinician should review the wording before launch.

| Challenge | Before it starts | Limits |
| --- | --- | --- |
| No alcohol | Ask about withdrawal symptoms such as shaking, sweating, a racing heartbeat or seeing things. If yes, don’t start it. Say to get medical help before stopping, and link to local support | Show the warning again on days 1 to 3 |
| Smoke-free and vape-free | Link to a local stop-smoking service | Patches, gum and other stop-smoking medicines don’t break the week. Boons can pause it but not cover a day, because the goal is 28 smoke-free days in a row. Paused days are left out of the count and don’t break it **[D7]** |
| 12-hour overnight fast | Don’t offer it if you are under 18, pregnant, breastfeeding, diabetic, underweight, or have had an eating disorder | 12 hours is the maximum. No longer setting exists. Your own challenges that mention fasting get the same check, and one that names more than 12 hours can’t be saved **[D8]** |
| Food challenges | A “hide food challenges” choice in set-up, with no reason asked | No calories, weight, body measurements or before-and-after photos anywhere |
| Workouts | Suggest speaking to a doctor first if you haven’t exercised for some time or have a medical condition | Four days a week. Extra sessions earn nothing |

Why these:

- The NHS says it can be [very dangerous to stop drinking suddenly](https://www.nhs.uk/conditions/alcohol-use-disorder/) if you are dependent. Withdrawal starts within 6 to 12 hours and usually lasts 3 to 7 days, which falls inside a one-week challenge.
- Alcohol Change UK puts a [withdrawal warning](https://alcoholchange.org.uk/get-involved/campaigns/dry-january/about-dry-january/dry-january-policies?token=156) on every Dry January sign-up page. That name is also a registered trademark, so no challenge should use it.
- Johns Hopkins lists [who shouldn’t fast](https://www.hopkinsmedicine.org/health/expert-qa/intermittent-fasting-what-is-it-and-how-does-it-work) and says fasts of 24 hours or more may be dangerous. [Banner Health](https://www.bannerhealth.com/healthcareblog/teach-me/intermittent-fasting) adds diabetes and being underweight, and suggests 12 hours overnight as a gentler start.
- The doctor advice for workouts follows the [NHS activity guidelines](https://www.nhs.uk/livewell/fitness/pages/physical-activity-guidelines-for-adults.aspx).

Two more rules:

- If a check says a challenge isn’t suitable, the app offers another card. It saves only that the challenge is hidden, never the answer.
- If someone writes their own challenge about fasting, calories, weight, alcohol or smoking, the same check appears.

## Privacy

Everything stays on the phone by default, with no account, ads or trackers.

| Data | Where it lives |
| --- | --- |
| Challenges, check-ins, journal entries, names of friends | On the phone, and in backup files you save |
| Reminder time and push address | On the reminder server, with no challenge name |
| Usage counts | Sent only if you agree, with no names or text |

This matters because of what the challenges reveal. Praying points to religious belief, and alcohol, smoking, fasting and sleep are health information. The UK regulator treats both as [special category data](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/a-guide-to-lawful-basis/special-category-data), including when they are only inferred. The EU has the same categories. If sync is added, it needs explicit consent and a legal review.

## Web app limits

Android supports nearly everything here. iPhone has gaps that change the design, as [documented in October 2026](https://www.wavxsolutions.in/blog/pwa-on-ios-what-works) from Apple, WebKit and MDN sources.

| On iPhone | So the app must |
| --- | --- |
| There is no install button. People use Share, then Add to Home Screen | Show the steps with pictures |
| The installed app has separate storage from Safari | Ask people to install **before** their first card, or their first week is lost |
| Reminders work only once installed, and only after a tap to allow them | Ask for permission after the first check-in, not on opening |
| Reminders can’t have a “Done” button | Open straight to today’s card when tapped |
| Nothing syncs in the background | Save on the phone first, and send later when the app is open |
| Vibration and the contact picker aren’t available | Use visual feedback, and let people type names |

Two limits apply to every phone:

- **Reminders need a small server.** A web app can’t schedule its own notifications reliably.
- **Web apps can’t read screen time, sleep or step data.** Phone, TV, gaming and sleep challenges rely on your own answer.

## Measures

There is no baseline yet, so set targets after the first test group. Track:

| Question | Measure |
| --- | --- |
| Does week one work? | Share of people whose first week is a good week |
| Do boons do their job? | Share who check in the day after a miss, with and without a boon |
| Do people extend? | Share who continue after week one, and who reach steady |
| Do habits form? | Share who reach kept |
| Is the library right? | The challenges hidden or swapped most often |

## Release steps

1. **Test the idea.** Show the card and boon screens to five people. Move on when they can explain both without help.
2. **Test the first release with a small group.** Open it up when check-ins work offline on iPhone and Android, no one has lost data by installing, and a clinician has approved the safety wording.
3. **Second release.** Start it once people are reaching steady, since that’s when a stack and a people list matter.

## Decisions for you

| Decision | My suggestion |
| --- | --- |
| Give everyone one boon on day one? | Yes. The research behind boons gave people their skips upfront |
| Make health pauses free? | Yes. Nobody should push through illness to protect progress |
| Adults only? | Yes for launch, because of the alcohol, smoking and fasting challenges |
| How does it make money? | Open. Whatever you choose, don’t sell boons or put safety checks behind payment |
| Which countries first? | Open. It decides the helplines, languages and privacy rules |

---

# Part 2. Challenge library

There are 13 challenges in each suit. **Days** is how many days a week the standard version needs. A light version needs the same number unless its text names fewer. **[D9]** **Check** marks the ones with a safety check, and **Food** marks the ones that can’t run together.

## Body

| Challenge | Standard | Light | Days | Notes |
| --- | --- | --- | --- | --- |
| Walk | 20 minutes | 10 minutes | 7 | |
| Work out | 30 minutes | 15 minutes | 4 | Check |
| Strength | 10 minutes | 5 minutes | 4 | Check |
| Morning stretch | 10 minutes | 3 minutes | 7 | |
| Sleep enough | 7 hours or more | In bed by a set time | 7 | |
| Same bedtime | Within 30 minutes | Within an hour | 7 | |
| Take the stairs | Every time you can | Once a day | 7 | |
| Cook dinner | Every evening | Four evenings | 7 | |
| Cook every meal | All meals | Two meals a day | 7 | |
| Vegetables | At two meals | At one meal | 7 | |
| Mediterranean-style eating | Two meals a day | One meal a day | 7 | Food |
| Water with meals | Every meal | Two meals | 7 | |
| Overnight fast | 12 hours, such as 7 pm to 7 am | No snacks after dinner | 7 | Check, Food |

## Go without

| Challenge | Standard | Light | Days | Notes |
| --- | --- | --- | --- | --- |
| Alcohol | None | Four alcohol-free days | 7 | Check |
| Smoking and vaping | None | None at home | 7 | Check |
| Meat | None | One meat-free meal a day | 7 | Food |
| Sugary drinks | None | One a day | 7 | Food |
| Takeaway | None | One this week | 7 | |
| Social media | None | 30 minutes a day | 7 | |
| Phone in the first hour | None | None for 20 minutes | 7 | |
| Phone beyond calls and texts | All day | After 8 pm | 7 | |
| Phone in the bedroom | None | Out of reach of the bed | 7 | |
| TV and streaming | None | One episode a day | 7 | |
| Games and consoles | None | One hour a day | 7 | |
| Spending over your limit | You set the daily amount | Write down what you spend | 7 | |
| Impulse buys | None | Wait 24 hours before buying | 7 | |

## Mind

| Challenge | Standard | Light | Days | Notes |
| --- | --- | --- | --- | --- |
| Meditate | 13 minutes | 5 minutes | 7 | Suggest eight weeks |
| Pray | At a set time each day | One short prayer | 7 | |
| Gratitude journal | Three good things | One good thing | 7 | Weekly after week 1 |
| Breathing break | 5 minutes | 1 minute | 7 | |
| Journal | One page | Three lines | 7 | |
| Read | 20 minutes | Five pages | 7 | |
| One thing at a time | 30 minutes | 10 minutes | 5 | |
| Quiet time outside | 15 minutes, no headphones | 5 minutes | 7 | |
| Learn something | 15 minutes | 5 minutes | 7 | |
| Make something | 20 minutes | 10 minutes | 5 | |
| Tidy | 10 minutes | One surface | 7 | |
| Screen-free wind-down | 30 minutes before bed | 10 minutes | 7 | |
| Name your mood | Two sentences | One word | 7 | |

## People and plans

| Challenge | Standard | Light | Days | Notes |
| --- | --- | --- | --- | --- |
| One friend a day | A call or a proper chat | A text | 7 | |
| One relative a day | A call or a proper chat | A text | 7 | |
| Get back in touch | Someone you’ve lost touch with | One person this week | 3 | |
| Eat with someone | One shared meal | One this week | 3 | |
| Leave the house | 30 minutes | 10 minutes | 7 | |
| Plan tomorrow tonight | Three things | One thing | 7 | |
| Book an outing | Pick a date and invite someone | Pick a date | 1 | |
| Go on an outing | Two this week | One this week | 2 | |
| Invite someone | Three invitations | One invitation | 3 | |
| Thank someone | Say it or call | Send a text | 7 | |
| Do a favour | One a day | Two this week | 5 | |
| Phones away at the table | Every shared meal | One meal a day | 7 | |
| Say hello to someone new | One person a day | Three this week | 7 | |

---

# Part 3. Habit research

Four good weeks is a fair point to add a second challenge. Most people need about ten before the first one feels automatic.

## How often, and for how long

| Kind of challenge | A good amount | Source |
| --- | --- | --- |
| Small daily actions | Daily for about ten weeks. Studies found a middle value of 59 to 66 days, but individuals took from 4 to 335 | [Review of 20 studies, 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/) |
| Workouts | At least four sessions a week for six weeks. By week 12, 64% of people doing that had formed the habit, against 23% doing less | [Kaushal and Rhodes, 2015](https://www.uvic.ca/research/labs/bmed/assets/docs/Kaushal,%20Rhodes,%202015.pdf) |
| Going to a gym | Four to seven months in a study of 30,000 gym members | [Buyalskaya and others, 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10151500/) |
| Stopping smoking | 28 days smoke-free, which makes quitting for good five times more likely | [NHS](https://www.nhs.uk/smokefree/stoptober) |
| Meditation | 13 minutes a day. Benefits showed at eight weeks, not four | [Basso and others, 2019](https://pubmed.ncbi.nlm.nih.gov/30153464/) |
| Gratitude journal | Once a week beat three times a week | [Greater Good Science Center](https://greatergood.berkeley.edu/article/item/tips_for_keeping_a_gratitude_journal) |
| Friends | One good conversation a day was enough to lift mood and lower stress | [University of Kansas, 2023](https://news.ku.edu/news/article/2023/02/01/just-one-quality-conversation-friend-boosts-daily-well-being-0) |
| Sleep | 7 hours or more for adults aged 18 to 60 | [CDC](https://www.cdc.gov/sleep/about) |

## What each finding changes

| Finding | Rule in the app |
| --- | --- |
| [Missing one day](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit) made no real difference, but very inconsistent people didn’t form habits | A miss or a short week never resets progress. The “without having to remember” question catches habits that haven’t settled |
| With a daily goal and [two skips a week](https://anderson-review.ucla.edu/emergency-reserves/), people bounced back after a miss 55% of the time. With a strict daily goal it was 37% | Boons exist, with a limit of two per week |
| Showing people a [broken streak](https://www.colorado.edu/business/faculty-research/2023/04/19/or-track-how-broken-streaks-affect-consumer-decisions) made them less likely to carry on, unless they could repair it | No streak counter. A missed day is an open space you can cover |
| In a test of 54 programmes, the best one gave a [small reward for coming back](https://www.hks.harvard.edu/publications/megastudies-improve-impact-applied-behavioural-science) after a missed workout | The comeback badge |
| Only 8% of those four-week programmes still had a measurable effect afterwards | “Keep going” is the suggested choice after a good week |
| Detailed plans [helped with one goal but not with several](https://www.eurekalert.org/news-releases/749027) | One challenge at first, then add one at a time |
| Habits people [chose themselves](https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/) were stronger, and a clear cue helped | Swap, hide and write your own. Every card asks “after what?” |
| For most gym members, [the longer the gap](https://pmc.ncbi.nlm.nih.gov/articles/PMC10151500/), the less likely they were to go back | Holiday pauses stop at 14 days, and the first week back is lighter |
| Only [about a quarter](https://academic.oup.com/pnasnexus/article/4/2/pgaf017/7997178) of people managed two weeks without internet on their phone | Every challenge has a light version |
| A score of [2.8 out of 5](https://www.uvic.ca/research/labs/bmed/assets/docs/Kaushal,%20Rhodes,%202015.pdf) marked the point where exercise had become a habit | “Kept” needs an answer of 3 or more |

## How sure this is

- **The ten-week figure is a guide.** Only four studies in the 2024 review measured time to a habit, and most of its 20 studies had a high risk of bias. That’s why “kept” also asks how automatic it feels.
- **Quitting is different from starting.** The review left out quitting habits such as smoking and social media, so ten weeks is a guess for most of the “Go without” suit.
- **Some numbers are product choices.** The limit of three challenges and the four-boon maximum fit the research but weren’t tested by it.
- **I read some sources only in summary.** These are the broken-streak, multiple-goals, meditation, phone, gratitude and friendship studies.
