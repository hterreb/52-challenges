# 52 Chaser: product requirements

27 December 2026. The name and the tagline are settled in **[D16]**. Rules marked **[D…]** were settled after the first draft; the reasons are in `decisions.md`.

52 Chaser is an installable web app that gives you one small challenge a week, lets you keep the ones that suit you, and turns them into habits one at a time.

**In this document**

1. Product requirements
2. Challenge library
3. Habit research

The screens, colours and components are in the companion file, `design-guide.html`.

---

# Part 1. Product requirements

## How it works

1. **Plan your year.** Each week of the calendar year gets one card. You choose the ones you want, and the app recommends the rest. You can swap a card, move it, hide it for good, or write your own. **[D23, D63]**
2. **Check in each day.** One tap fills in that day.
3. **Finish the week.** A full week earns a boon, and the first one earns a badge.
4. **Decide what’s next.** Keep the challenge going, make it harder or lighter, or finish it and get the next planned card.
5. **Stack.** After four good weeks the challenge is steady, and you can add a second one.
6. **Keep.** After about ten good weeks, if it feels automatic, it counts as a habit and leaves your stack.

Words used throughout:

| Word | Meaning |
| --- | --- |
| Challenge | One thing to do or go without, on a set number of active days a week |
| Rest day, day off | A check-in for a day without the challenge. Workout cards have rest days, other cards have days off **[D50]** |
| Card | How a challenge looks on screen for one week |
| Suit | One of four areas: Body, Go without, Mind, People and plans |
| Boon | A token that covers a missed day, restarts a week, swaps a card in the middle of a week, or pauses everything for a holiday |
| Good week | A week with all seven days checked in or covered |
| Stack | The challenges you are running at the same time |
| Plan | The cards for the coming weeks, one for each week |
| Saved for later | Planned cards that had to make room. They fill empty weeks first |
| Kept | A challenge that has become a habit |

## Rules

These are the numbers to build from. The reasons are in Part 3.

### Weeks and check-ins

- Every week runs from Monday 00:00 to Sunday. All running challenges share it, and a new one always starts on a Monday, the first one too. **[D22]**
- The weekly review opens when Sunday is over, or on Sunday once every challenge has reached its goal. The next week starts on Monday in any case. Without an answer, the cards carry on unchanged. **[D27]**
- A week closes when you answer its review. Boons, good weeks and badges are given then, not before. **[D48]**
- You can answer a review late, when the next week already runs. If a card has no check-in yet in that week, the answer applies to it: a finished card leaves at once and the week’s planned card starts, and a new amount counts from this Monday. If it has a check-in, the answer applies from the next Monday. **[D52]**
- You can stop a challenge on any day. That week counts as short, and the next card starts on Monday. **[D29]**
- Every challenge needs seven check-ins a week, one for each day. **[D50]**
- Each challenge has a task on all seven days. Workouts have four, with three rest days. The light version has five, with the weekend off, unless its text says otherwise. You check in rest days and days off too, and you can take them on any day. **[D50, D60]**
- You can check in for today, and for every past day of a week until you answer its review. **[D47]**
- “Go without” challenges can only be checked in from 8 pm, or a time you choose, because the day has to be mostly over. **[D58]**
- Sleep, bedtime, fasting, the snooze button, phone in the bedroom, and phone in the first and the last hour count for the day you wake up, and can be checked in from the morning on. **[D38]**
- “Not today” offers to go lighter, pause, or leave it. It saves nothing by itself. **[D36]**

### How a week ends

| Result | When | What happens |
| --- | --- | --- |
| Full week | All seven days checked in, with enough active days | One boon, and it counts as a good week. No boon if you switched to the light version during that week **[D4]** |
| Covered week | All seven days reached with days that boons cover, or with paused days | It counts as a good week, but earns no boon **[D28, D48, D67]** |
| Week not finished (short) | Fewer than seven days | Nothing is taken away. The app offers the light version. The Year view shows an X **[D70]** |

Two kinds of week have no result: a week touched by a pause, unless the goal is reached **[D28]**, and a week with no check-in at all, which the rules call empty **[D27]**. The Year view shows an X for it too **[D70]**.

### Boons

| Rule | Value |
| --- | --- |
| Starting balance | 0 **[D62]** |
| Earned | 1 for each full week of a challenge |
| Most you can hold | 4 |
| Cover a missed day | 1 boon, at most 2 per challenge per week, and never more than half of the active days (so 2 for 4 to 7 days, 1 for 2 or 3 days, 0 for 1 day) **[D3]** |
| Swap a running card in the middle of a week | 1 boon, once a week. Days already checked in stay filled, and the week counts like a covered week **[D62]** |
| Restart the week of a card | 1 boon, until Thursday. The missed days stop counting: days off fill them first, the boon covers the others. The week counts like a covered week **[D67]** |
| Holiday pause | 1 boon for up to 7 days, at most 14 days at a time |
| Health pause | Free, any length, no reason asked |
| Expiry and sale | Boons never expire and are never sold |

A pause stops every challenge at once. It starts today or later and can end on any day. A week it touches shows as paused, unless you still reach the goal. Then it is a good week without a boon. A holiday of two boons that ends within 7 days gives one back. **[D28]**

After a pause, safety checks are asked again before the card continues **[D32]**. The app suggests the light version, and says that a switch during a week earns no boon **[D33]**.

### Extending and stacking

| Stage | Reached when | What changes |
| --- | --- | --- |
| Tried | 1 good week | You choose: keep going, change it, or finish |
| Steady | 4 good weeks | A new slot opens in your stack |
| Kept | 10 good weeks, and you answer 3 or more out of 5 to “I do this without having to remember” | It leaves the stack and moves to one quick check a week. After two “no” answers in a row, the app offers to bring it back **[D34]** |

- One challenge at a time until the first is steady. Each new one must become steady before the next is added.
- Three active challenges at most. Kept ones don’t count towards the three.
- If you keep a card going, it overwrites the next week’s planned card. The app tells you and saves that card for later. **[D25]**
- When a slot is open, the review asks if next week’s card should join. Without an answer it makes room, as described below. **[D26]**
- At a perfect pace, new challenges start in weeks 1, 5, 9 and 13, and the first one is kept after week 10. So three is also the most you would ever carry.
- If the answer to the “without having to remember” question is below 3, the challenge can’t be kept yet, and the app asks again after two more good weeks. **[D6]**
- The corner number on a card is the good week you are working on, from 1 to 10. It turns to K once the challenge is kept. **[D5]**
- Good weeks don’t have to be in a row, and a short week never lowers the count. If you take a finished challenge again, its good weeks carry on. **[D37]**
- Only one food challenge runs at a time, and the overnight fast never runs alongside a workout challenge.

### The year

- The Year view shows a calendar year with 52 or 53 weeks, and how many are left. A switch shows next year, which you can plan at any time. It is empty until eight weeks before it starts. Then it fills with recommendations that build on how your weeks went. Every week has one place, including repeats and pauses, so extending never puts you “behind”. **[D22, D63, D93]**
- The year is planned in set-up. Weeks you leave open get a recommended card, picked at random. The Year view shows every coming card: a filled icon if you chose, swapped or kept it, an outline if it is recommended. You can keep, swap or move it before it starts. A long press on its week does it too, or recommends a random card in its place. An empty week gets a random card in the same way. If no new card is left for its year, one comes a second time. In its own week you can swap it, or choose another one, until the first check-in, and after that with a boon. **[D23, D62, D63, D90]**
- A past week shows its icon and how it ended: full, covered, light, not finished or paused. A finished week has a tick. A strip stands for each older card that ran in the same week, and a ribbon with a K marks the week a card became a habit. **[D64, D70]**
- A random card never has a hidden topic, or a food or fasting clash. The suits stay even, saved cards come first, and no card comes twice in a year. If the cards run out because of the topics you left out, the last weeks stay empty, and the app says so. **[D24, D93]**
- If a planned card has a safety check, the app asks the check before its Monday and names the risk. **[D24, D73]** A random one starts only after a yes. Without an answer, another card takes the week, and the random one is saved for later. **[D73]** One you planned yourself is asked about once more. Without an answer for two weeks, the card is saved for later and the app stops asking. **[D55]**
- If a card you chose has to make room, it moves to the next week that was filled at random. If no such week is left, it is saved for later. The app says so only the first time. **[D54, D55]**
- The version that was online on 28 December 2026 was a preview. The first version with these rules clears the preview’s data on the phone and starts with set-up. It doesn’t load backup files of the preview, and says so. **[D53]**

### Badges

First full week, a full week in all four suits, steady, kept, comeback (checking in the day after a miss), first card you wrote yourself, and 13, 26 and 52 weeks.

The badges are in the window of the boons, “Boons and badges”, with how to earn the others. **[D91]**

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
| 1 | **Set-up:** confirm 18 or over, choose topics to leave out, turn on reminders and error reports if you want them, plan your year **[D76]** | A new person sees their first card within four screens, with no account. The plan is already filled, so nobody has to choose anything |
| 2 | **Year plan:** choose, swap, move, hide, or write your own **[D23]** | A hidden challenge never comes back unless it is unhidden in Settings |
| 3 | **Amounts:** light, standard, or your own number. The active days a week stay the same **[D30]** | You can drop to light mid-week without losing days already done |
| 4 | **Cue:** “I’ll do it after…” “Go without” cards have none, except those that count in the morning **[D39]** | The cue shows on the card and sets the reminder time. Without a cue, the reminder comes at the evening time |
| 5 | **Daily check-in**, six types (below) | It takes one tap from opening the app, and works offline. A number, text, timer or name is optional **[D35]** |
| 6 | **Weekly review** with badges | Every week with a check-in and no pause ends in one of the three results above, and offers a next step |
| 7 | **Boons:** cover a day, restart a week, swap a card, holiday pause, health pause | The balance can’t go below 0 or above 4, and a pause never costs a good week |
| 8 | **Stages and stack** | A fourth active challenge can’t be added |
| 9 | **Your own challenges** | They earn boons, stages and a place in the year like any other card |
| 10 | **Reminders:** at most one a day per challenge, and one more in the morning if a “Go without” day is still open **[D58]** | Lock-screen text never names the challenge unless you turn that on. No reminder comes once the day is done or during a pause **[D41]** |
| 11 | **Year view** with an icon for each card **[D63, D64]** | All weeks of a calendar year show at a glance on a phone |
| 12 | **Safety checks** (below) | A flagged challenge can’t start until its check is answered |
| 13 | **Backup:** save and load a file, and “Erase everything” **[D45]** | A backup restores everything on a new phone. The file is encrypted with a password that the person chooses, and ends in `.52b` **[D84]** |
| 14 | **Install and offline use** | The app opens and checks in with no connection |
| 15 | **Tips** on cards: short guides, and links to apps and recipes **[D65]** | Nothing is loaded from another site before a tap. Partner links are marked “Ad” |

Check-in types:

| Type | Used for |
| --- | --- |
| Tap | Walked, took the stairs, prayed. Also a rest day or a day off, on any card that has them |
| Reach a number | Hours slept, meals cooked |
| Stay under a number | Money spent, minutes of social media |
| Timer | Meditation, stretching, reading |
| Write | Gratitude, journal |
| Person | “Call” and “Text” open the apps of the phone. No name is asked for **[D91]** |

### Second release

Released on 29 December 2026, in English and in German. **[D80, D91]**

| # | Feature | It works when |
| --- | --- | --- |
| 16 | **Call and Text** on cards about people | A tap opens the phone or the messages app. The app asks for no name and no number |
| 17 | **Outing steps:** one part of the plan a day | The last step makes a calendar file for any calendar, or opens Google Calendar with the outing filled in **[D92]** |

### Later

A shared week with a friend, languages other than English and German **[D79]**, and a real app for iPhone and Android, after everything else **[D92]**. It makes its reminders on the phone, so the server needs no database, and it can read screen time and sleep data.

## Safety

Some challenges can hurt some people. These rules are part of the first release, and a clinician should review the wording before launch.

| Challenge | Before it starts | Limits |
| --- | --- | --- |
| No alcohol | Ask about withdrawal symptoms such as shaking, sweating, a racing heartbeat or seeing things. If yes, don’t start it. Say to get medical help before stopping, and link to local support | Show the warning again on days 1 to 3 of every alcohol week **[D19]** |
| Smoke-free and vape-free | Link to a local stop-smoking service | Patches, gum and other stop-smoking medicines don’t break the week. Boons can pause it but not cover a day, because the goal is 28 smoke-free days in a row. That is four good weeks in a row of the standard version. The review says so once, and paused weeks don’t break the row **[D7, D31]** |
| 16-hour overnight fast **[D72]** | Don’t offer it if you are under 18, pregnant, breastfeeding, diabetic, underweight, take medicine for blood pressure or medicine that needs food, or have had an eating disorder | 16 hours is the maximum, and 12 in the light version. No longer setting exists. The check says to stop and eat if you feel dizzy, faint or unwell. Your own challenges that mention fasting get the same check, and one that names more than 12 hours can’t be saved **[D8]** |
| Food challenges | A “hide food challenges” choice in set-up, with no reason asked | No calories, weight, body measurements or before-and-after photos anywhere |
| Workouts | Suggest speaking to a doctor first if you haven’t exercised for some time or have a medical condition | Four workouts and three rest days a week, also for your own workout cards **[D30, D50]**. Extra sessions earn nothing. The check gives advice and doesn’t block the card |

Why these:

- The NHS says it can be [very dangerous to stop drinking suddenly](https://www.nhs.uk/conditions/alcohol-use-disorder/) if you are dependent. Withdrawal starts within 6 to 12 hours and usually lasts 3 to 7 days, which falls inside a one-week challenge.
- Alcohol Change UK puts a [withdrawal warning](https://alcoholchange.org.uk/get-involved/campaigns/dry-january/about-dry-january/dry-january-policies?token=156) on every Dry January sign-up page. That name is also a registered trademark, so no challenge should use it.
- Johns Hopkins lists [who shouldn’t fast](https://www.hopkinsmedicine.org/health/expert-qa/intermittent-fasting-what-is-it-and-how-does-it-work) and says fasts of 24 hours or more may be dangerous. [Banner Health](https://www.bannerhealth.com/healthcareblog/teach-me/intermittent-fasting) adds diabetes and being underweight, and suggests 12 hours overnight as a gentler start.
- The doctor advice for workouts follows the [NHS activity guidelines](https://www.nhs.uk/livewell/fitness/pages/physical-activity-guidelines-for-adults.aspx).

Two more rules:

- If a check says a challenge isn’t suitable, the app offers another card. It saves only that the challenge is hidden, never the answer.
- If someone writes their own challenge about fasting, calories, weight, alcohol or smoking, the same check appears.

## Privacy

Everything stays on the phone by default, with no account and no trackers. Partner links are marked “Ad”, and the app does not count taps on them. **[D65]**

| Data | Where it lives |
| --- | --- |
| Challenges, check-ins, notes and journal entries | On the phone, and in the encrypted backup files you save **[D84]** |
| The same encrypted backup file | In your own Google Drive, only if you turn that on and agree. The app shows this only where the Google client is set up **[D87]** |
| Reminder times, push address, time zone and a “quiet until” date and time | On the reminder server, encrypted, with no challenge name and no reason for the quiet time. Only the next send time and a few technical values are not encrypted **[D41, D44, D58, D92]** |
| Error reports of the app | Sent to Sentry (EU region) only if you turn on “Send error reports”, off by default, through our own server **[D56]** |
| Error reports of the server | Always sent to Sentry (EU region) **[D56]** |

An error report holds the kind of error, the place in the code, the app version and the browser. It never holds the error message, an address with an ID, a card, a text, a name or an IP address. The Sentry code is not loaded before you agree, and your phone never contacts Sentry. **[D56]**

This matters because of what the challenges reveal. Praying points to religious belief, and alcohol, smoking, fasting and sleep are health information. The UK regulator treats both as [special category data](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/a-guide-to-lawful-basis/special-category-data), including when they are only inferred. The EU has the same categories. So our server never gets a copy, not even an encrypted one **[D91]**.

## Web app limits

Android supports nearly everything here. iPhone has gaps that change the design, as [documented in October 2026](https://www.wavxsolutions.in/blog/pwa-on-ios-what-works) from Apple, WebKit and MDN sources.

| On iPhone | So the app must |
| --- | --- |
| There is no install button. People use Share, then Add to Home Screen | Show the steps with pictures |
| The installed app has separate storage from Safari | Ask people to install **before** their first card. If they start in Safari, help them move with a backup file **[D42]** |
| Reminders work only once installed, and only after a tap to allow them | Ask for permission after the first check-in, not on opening |
| Reminders can’t have a “Done” button | Open straight to today’s card when tapped |
| Nothing syncs in the background | Save on the phone first, and send later when the app is open |
| Vibration and the contact picker aren’t available | Use visual feedback, and let people type names |

Two limits apply to every phone:

- **Reminders need a small server.** A web app can’t schedule its own notifications reliably.
- **Web apps can’t read screen time, sleep or step data.** Phone, TV, gaming and sleep challenges rely on your own answer.

## Measures

The app counts nothing **[D92]**, so ask the people in the test group. There is no baseline yet, so set targets after the first group.

| Question | Measure |
| --- | --- |
| Does week one work? | Share of people whose first week is a good week |
| Do boons do their job? | Share who check in the day after a miss, with and without a boon |
| Do people extend? | Share who continue after week one, and who reach steady |
| Do habits form? | Share who reach kept |
| Is the library right? | The challenges that people say they hid or swapped |

## Release steps

1. **Test the idea.** Show the card and boon screens to five people. Move on when they can explain both without help.
2. **Test the first release with a small group.** Open it up when check-ins work offline on iPhone and Android, no one has lost data by installing, and a clinician has approved the safety wording.
3. **Second release.** Start it once people are reaching steady, since that’s when a stack matters.

## Decisions for you

| Decision | My suggestion |
| --- | --- |
| Give everyone one boon on day one? | Decided: no **[D62]**. The research behind boons gave people their skips upfront, so watch how many people finish week one |
| Make health pauses free? | Yes. Nobody should push through illness to protect progress |
| Adults only? | Yes for launch, because of the alcohol, smoking and fasting challenges |
| How does it make money? | Partner links on cards are the first step **[D65]**. Don’t sell boons or put safety checks behind payment |
| Which countries first? | Open. It decides the helplines, languages and privacy rules |

---

# Part 2. Challenge library

There are 81 challenges: 21 in Body, and 20 in each of the other suits. **[D71]** **Days** is how many active days a week the standard version has. The rest of the seven are rest days or days off **[D50]**. A light version has five, with the weekend off. Workouts and “Four …” have four, “One this week” for takeaway has six, and smoke-free has seven. **[D60]** Spending, bedtime and prayer cards ask for your limit or time. **[D40]** **Check** marks the ones with a safety check, and **Food** marks the ones that can’t run together.

## Body

| Challenge | Standard | Light | Days | Notes |
| --- | --- | --- | --- | --- |
| Walk | 20 minutes | 10 minutes | 7 | |
| Work out | 30 minutes | 15 minutes | 4 | Check |
| Strength | 10 minutes | 5 minutes | 4 | Check |
| Morning stretch | 10 minutes | 3 minutes | 7 | |
| Sleep enough | 8 hours or more | 7 hours or more | 7 | |
| Same bedtime | Within 30 minutes | Within an hour | 7 | |
| Take the stairs | Every time you can | Once a day | 7 | |
| Cook dinner | Every evening | Four evenings | 7 | |
| Cook every meal | All meals | Two meals a day | 7 | |
| Vegetables | At two meals | At one meal | 7 | |
| Mediterranean-style eating | Two meals a day | One meal a day | 7 | Food |
| Water with meals | Every meal | Two meals | 7 | |
| Overnight fast | 16 hours, such as 7 pm to 11 am | 12 hours, such as 7 pm to 7 am | 7 | Check, Food |
| Walk or cycle short trips | Every short trip | One trip a day | 7 | |
| Get up every hour | Every hour you sit | Three times a day | 7 | |
| Dance | 15 minutes | One song | 7 | |
| Practise your balance | 5 minutes | 2 minutes | 7 | |
| Floss your teeth | Once a day | Five days a week | 7 | |
| Morning daylight | 15 minutes outside | 5 minutes outside | 7 | |
| Watch the sunset | 15 minutes outside | 5 minutes outside | 7 | |
| Midday rest | 20 minutes | 10 minutes | 7 | |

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
| Phone in the last hour | None | None for 20 minutes | 7 | |
| Phone beyond calls and texts | All day | After 8 pm | 7 | |
| Phone in the bedroom | None | Out of reach of the bed | 7 | |
| TV and streaming | None | One episode a day | 7 | |
| Games and consoles | None | One hour a day | 7 | |
| Spending over your limit | You set the daily amount | Write down what you spend | 7 | |
| Non-essential buys | Food, health and basics only | Wait 24 hours before buying | 7 | |
| Snooze button | None | One snooze | 7 | |
| Headphones | None | None outside | 7 | |
| News | None | Once a day | 7 | |
| Single-use items | None | No bottles or bags | 7 | |
| Work in the evening | None after 6 pm | None after 8 pm | 7 | |
| Negativity | None | None before noon | 7 | |

## Mind

| Challenge | Standard | Light | Days | Notes |
| --- | --- | --- | --- | --- |
| Meditate | 13 minutes | 5 minutes | 7 | Suggest eight weeks |
| Pray | 15 minutes | One short prayer | 7 | |
| Prayer session | One hour | 30 minutes | 7 | |
| Gratitude journal | Three good things | One good thing | 7 | One active day a week after week 1 **[D40]** |
| Breathing break | 5 minutes | 1 minute | 7 | |
| Journal | One page | Three lines | 7 | |
| Read | 20 minutes | Five pages | 7 | |
| One chore at a time | 30 minutes | 10 minutes | 7 | |
| Look back on your day | 30 minutes | 10 minutes | 7 | |
| Quiet time outside | 30 minutes, no headphones | 15 minutes | 7 | |
| More quiet time outside | 60 minutes, no headphones | 30 minutes | 7 | |
| Learn something | 15 minutes | 5 minutes | 7 | |
| Write a poem or a song | 20 minutes | 10 minutes | 7 | |
| Paint or draw | 20 minutes | 10 minutes | 7 | |
| Repair or craft something | 20 minutes | 10 minutes | 7 | |
| Quick tidy up | 15 minutes | One surface | 7 | |
| Tidy up | 30 minutes | One room | 7 | |
| Screen-free wind-down | 60 minutes before bed | 30 minutes | 7 | |
| Name your mood | Two sentences | One word | 7 | |
| Draw your day or mood | One drawing | A quick doodle | 7 | |

## People and plans

| Challenge | Standard | Light | Days | Notes |
| --- | --- | --- | --- | --- |
| One friend a day | A call or a proper chat | A text | 7 | |
| One relative a day | A call or a proper chat | A text | 7 | |
| Get back in touch | One message a day | Five days a week | 7 | |
| Eat with someone | One shared meal a day | A shared coffee or tea | 7 | |
| Leave the house | 30 minutes | 10 minutes | 7 | |
| Plan tomorrow tonight | Three things | One thing | 7 | |
| Plan an outing | One small step a day | Five steps this week | 7 | **[D61]** |
| Share a memory | A photo or a story a day | Five days a week | 7 | **[D61]** |
| Photo album | 20 minutes | 10 minutes | 7 | |
| Invite someone | One invitation a day | Five days a week | 7 | |
| Thank someone | Say it or call | Send a text | 7 | |
| Do a favour | One a day | Five days a week | 7 | |
| Phones away at the table | Every shared meal | One meal a day | 7 | |
| Say hello to someone new | One person a day | Five days a week | 7 | |
| Do something you put off | One thing a day | One small thing a day | 7 | |
| Paperwork | 15 minutes | One letter or form | 7 | |
| Go somewhere new | One new place a day | One new street or route | 7 | |
| Give something away | One thing a day | Five days a week | 7 | |
| Look after your street | Pick up litter for 10 minutes | Pick up one thing | 7 | |
| Give a compliment | One a day | Five days a week | 7 | |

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
| Habits people [chose themselves](https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/) were stronger, and a clear cue helped | Plan, swap, hide and write your own. Every card with a set moment asks “after what?” |
| For most gym members, [the longer the gap](https://pmc.ncbi.nlm.nih.gov/articles/PMC10151500/), the less likely they were to go back | Holiday pauses stop at 14 days, and the first week back is lighter |
| Only [about a quarter](https://academic.oup.com/pnasnexus/article/4/2/pgaf017/7997178) of people managed two weeks without internet on their phone | Every challenge has a light version |
| A score of [2.8 out of 5](https://www.uvic.ca/research/labs/bmed/assets/docs/Kaushal,%20Rhodes,%202015.pdf) marked the point where exercise had become a habit | “Kept” needs an answer of 3 or more |

## How sure this is

- **The ten-week figure is a guide.** Only four studies in the 2024 review measured time to a habit, and most of its 20 studies had a high risk of bias. That’s why “kept” also asks how automatic it feels.
- **Quitting is different from starting.** The review left out quitting habits such as smoking and social media, so ten weeks is a guess for most of the “Go without” suit.
- **Some numbers are product choices.** The limit of three challenges and the four-boon maximum fit the research but weren’t tested by it.
- **I read some sources only in summary.** These are the broken-streak, multiple-goals, meditation, phone, gratitude and friendship studies.
