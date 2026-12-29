import type { Amount, Challenge, DayCount, DetailKind, Suit, Topic } from '../types'

const a = (text: string, activeDays: DayCount = 7, target?: number, unit?: string): Amount => ({
  text,
  activeDays,
  ...(target !== undefined && { target, unit }),
})

/** A light amount: five days, with the weekend off (D60). */
const l = (text: string, target?: number, unit?: string) => a(text, 5, target, unit)

/** The card needs a detail for this amount (D40). */
const asks = (kind: DetailKind, amount: Amount): Amount => ({ ...amount, asks: kind })

type Extra = Partial<Omit<Challenge, 'id' | 'source' | 'suit' | 'name' | 'standard' | 'light'>>

/** `title` defaults to the name. */
const c = (suit: Suit, slug: string, name: string, standard: Amount, light: Amount, extra: Extra = {}): Challenge => ({
  id: `lib:${slug}`,
  source: 'library',
  suit,
  name,
  title: name,
  standard,
  light,
  checkType: 'tap',
  topics: [],
  food: false,
  workout: false,
  evening: false,
  boonCover: true,
  ...extra,
})

const eating: Topic[] = ['food']
const phones: Topic[] = ['phones']
const social: Topic[] = ['social']
const workout: Extra = { topics: ['workouts'], safety: 'workout', workout: true }

/** The challenges of Part 2 of the spec. The light version has five days, unless its text says another number (D60). */
export const library: Challenge[] = [
  /* Body */
  c('body', 'walk', 'Walk', a('20 minutes'), l('10 minutes'), { title: 'Go for a walk' }),
  c('body', 'work-out', 'Work out', a('30 minutes', 4), a('15 minutes', 4), workout),
  c('body', 'strength', 'Strength', a('10 minutes', 4), a('5 minutes', 4), { ...workout, title: 'Strength training' }),
  c('body', 'morning-stretch', 'Morning stretch', a('10 minutes', 7, 10, 'minutes'), l('3 minutes', 3, 'minutes'), { checkType: 'timer' }),
  c('body', 'sleep-enough', 'Sleep enough', a('8 hours or more', 7, 8, 'hours'), l('7 hours or more', 7, 'hours'), { checkType: 'atLeast', morning: true }),
  c('body', 'same-bedtime', 'Same bedtime', asks('time', a('Within 30 minutes')), asks('time', l('Within an hour')), { morning: true }),
  c('body', 'stairs', 'Take the stairs', a('Every time you can'), l('Once a day')),
  c('body', 'cook-dinner', 'Cook dinner', a('Every evening'), a('Four evenings', 4), { topics: eating }),
  c('body', 'cook-every-meal', 'Cook every meal', a('All meals', 7, 3, 'meals'), l('Two meals a day', 2, 'meals'), { checkType: 'atLeast', topics: eating }),
  c('body', 'vegetables', 'Vegetables', a('At two meals'), l('At one meal'), { title: 'Eat vegetables', topics: eating }),
  c('body', 'mediterranean', 'Mediterranean-style eating', a('Two meals a day'), l('One meal a day'), { topics: eating, food: true }),
  c('body', 'water-with-meals', 'Water with meals', a('Every meal'), l('Two meals'), { topics: eating }),
  c('body', 'overnight-fast', 'Overnight fast', a('16 hours, such as 7 pm to 11 am'), l('12 hours, such as 7 pm to 7 am'), { topics: ['fasting', 'food'], safety: 'fasting', food: true, morning: true }),
  c('body', 'short-trips', 'Walk or cycle short trips', a('Every short trip'), l('One trip a day')),
  c('body', 'every-hour', 'Get up every hour', a('Every hour you sit'), l('Three times a day')),
  c('body', 'dance', 'Dance', a('15 minutes'), l('One song')),
  c('body', 'balance', 'Practise your balance', a('5 minutes', 7, 5, 'minutes'), l('2 minutes', 2, 'minutes'), { checkType: 'timer' }),
  c('body', 'floss', 'Floss your teeth', a('Once a day'), l('Five days a week')),
  c('body', 'morning-light', 'Morning daylight', a('15 minutes outside'), l('5 minutes outside')),
  c('body', 'sunset', 'Watch the sunset', a('15 minutes outside'), l('5 minutes outside')),
  c('body', 'midday-rest', 'Midday rest', a('20 minutes', 7, 20, 'minutes'), l('10 minutes', 10, 'minutes'), { checkType: 'timer' }),

  /* Go without */
  c('without', 'alcohol', 'Alcohol', a('None'), a('Four alcohol-free days', 4), { title: 'No alcohol', topics: ['alcohol'], safety: 'alcohol', evening: true }),
  // Without a weekend off: nobody should start to smoke again on a Saturday (D60).
  c('without', 'smoking', 'Smoking and vaping', a('None'), a('None at home', 7), { title: 'Smoke-free and vape-free', topics: ['smoking'], safety: 'smoking', evening: true, boonCover: false }),
  c('without', 'meat', 'Meat', a('None'), l('One meat-free meal a day'), { title: 'No meat', topics: eating, food: true, evening: true }),
  c('without', 'sugary-drinks', 'Sugary drinks', a('None'), l('One a day'), { title: 'No sugary drinks', topics: eating, food: true, evening: true }),
  // One takeaway in the week leaves six days without.
  c('without', 'takeaway', 'Takeaway', a('None'), a('One this week', 6), { title: 'No takeaway', topics: eating, evening: true }),
  c('without', 'social-media', 'Social media', a('None', 7, 0, 'minutes'), l('30 minutes a day', 30, 'minutes'), { title: 'No social media', checkType: 'atMost', topics: phones, evening: true }),
  // Both are known in the morning, so they do not wait for the evening.
  c('without', 'phone-first-hour', 'Phone in the first hour', a('None'), l('None for 20 minutes'), { title: 'Phone-free first hour', topics: phones, morning: true }),
  c('without', 'phone-last-hour', 'Phone in the last hour', a('None'), l('None for 20 minutes'), { title: 'Phone-free last hour', topics: phones, morning: true }),
  c('without', 'calls-and-texts', 'Phone beyond calls and texts', a('All day'), l('After 8 pm'), { title: 'Calls and texts only', topics: phones, evening: true }),
  // About last night, so it is known in the morning too.
  c('without', 'phone-bedroom', 'Phone in the bedroom', a('None'), l('Out of reach of the bed'), { title: 'Phone out of the bedroom', topics: phones, morning: true }),
  c('without', 'tv', 'TV and streaming', a('None'), l('One episode a day'), { title: 'No TV or streaming', topics: phones, evening: true }),
  c('without', 'games', 'Games and consoles', a('None'), l('One hour a day'), { title: 'No games or consoles', topics: phones, evening: true }),
  // The person sets the amount, so there is no target here.
  c('without', 'spending', 'Spending over your limit', asks('limit', a('You set the daily amount')), l('Write down what you spend'), { title: 'Stick to a spending limit', checkType: 'atMost', topics: ['money'], evening: true }),
  // The ID is older than the name (D71).
  c('without', 'impulse-buys', 'Non-essential buys', a('Food, health and basics only'), l('Wait 24 hours before buying'), { title: 'Buy only the essentials', topics: ['money'], evening: true }),
  // Known as soon as the person is up.
  c('without', 'snooze', 'Snooze button', a('None'), l('One snooze'), { title: 'No snoozing', morning: true }),
  c('without', 'headphones', 'Headphones', a('None'), l('None outside'), { title: 'No headphones', evening: true }),
  c('without', 'news', 'News', a('None'), l('Once a day'), { title: 'No news', evening: true }),
  c('without', 'single-use', 'Single-use items', a('None'), l('No bottles or bags'), { title: 'No single-use items', evening: true }),
  c('without', 'evening-work', 'Work in the evening', a('None after 6 pm'), l('None after 8 pm'), { title: 'No work in the evening', evening: true }),
  c('without', 'negativity', 'Negativity', a('None'), l('None before noon'), { title: 'No negativity', evening: true }),

  /* Mind */
  c('mind', 'meditate', 'Meditate', a('13 minutes', 7, 13, 'minutes'), l('5 minutes', 5, 'minutes'), { checkType: 'timer', note: 'Benefits show after eight weeks.', eightWeeks: true }),
  c('mind', 'pray', 'Pray', asks('prayer', a('15 minutes')), asks('prayer', l('One short prayer')), { topics: ['prayer'] }),
  c('mind', 'longer-prayer', 'Prayer session', asks('prayer', a('One hour')), asks('prayer', l('30 minutes')), { topics: ['prayer'] }),
  c('mind', 'gratitude', 'Gratitude journal', a('Three good things'), l('One good thing'), { checkType: 'write', thenDays: 1 }),
  c('mind', 'breathing', 'Breathing break', a('5 minutes', 7, 5, 'minutes'), l('1 minute', 1, 'minutes'), { checkType: 'timer' }),
  c('mind', 'journal', 'Journal', a('One page'), l('Three lines'), { title: 'Write a journal', checkType: 'write' }),
  c('mind', 'read', 'Read', a('20 minutes', 7, 20, 'minutes'), l('Five pages'), { checkType: 'timer' }),
  // The ID is older than the name (D71).
  c('mind', 'one-thing', 'One chore at a time', a('30 minutes', 7, 30, 'minutes'), l('10 minutes', 10, 'minutes'), { checkType: 'timer' }),
  c('mind', 'reflect', 'Look back on your day', a('30 minutes', 7, 30, 'minutes'), l('10 minutes', 10, 'minutes'), { checkType: 'timer' }),
  c('mind', 'quiet-outside', 'Quiet time outside', a('30 minutes, no headphones', 7, 30, 'minutes'), l('15 minutes', 15, 'minutes'), { checkType: 'timer' }),
  c('mind', 'longer-outside', 'More quiet time outside', a('60 minutes, no headphones', 7, 60, 'minutes'), l('30 minutes', 30, 'minutes'), { checkType: 'timer' }),
  c('mind', 'learn', 'Learn something', a('15 minutes'), l('5 minutes')),
  c('mind', 'poem-or-song', 'Write a poem or a song', a('20 minutes'), l('10 minutes')),
  c('mind', 'paint-or-draw', 'Paint or draw', a('20 minutes'), l('10 minutes')),
  // The ID is older than the name (D71).
  c('mind', 'make', 'Repair or craft something', a('20 minutes'), l('10 minutes')),
  c('mind', 'tidy', 'Quick tidy up', a('15 minutes'), l('One surface')),
  c('mind', 'big-tidy', 'Tidy up', a('30 minutes'), l('One room')),
  c('mind', 'wind-down', 'Screen-free wind-down', a('60 minutes before bed'), l('30 minutes'), { topics: phones }),
  c('mind', 'mood', 'Name your mood', a('Two sentences'), l('One word'), { checkType: 'write' }),
  c('mind', 'draw-mood', 'Draw your day or mood', a('One drawing'), l('A quick doodle')),

  /* People and plans */
  c('people', 'friend', 'One friend a day', a('A call or a proper chat'), l('A text'), { checkType: 'person', topics: social }),
  c('people', 'relative', 'One relative a day', a('A call or a proper chat'), l('A text'), { checkType: 'person', topics: social }),
  c('people', 'get-in-touch', 'Get back in touch', a('One message a day'), l('Five days a week'), { checkType: 'person', topics: social }),
  c('people', 'eat-with-someone', 'Eat with someone', a('One shared meal a day'), l('A shared coffee or tea'), { checkType: 'person', topics: ['social', 'food'] }),
  c('people', 'leave-the-house', 'Leave the house', a('30 minutes'), l('10 minutes')),
  c('people', 'plan-tomorrow', 'Plan tomorrow tonight', a('Three things'), l('One thing'), { checkType: 'write' }),
  // One card since D61. The ID is older than the name.
  c('people', 'book-outing', 'Plan an outing', a('One small step a day'), l('Five steps this week'), { topics: social }),
  c('people', 'share-memory', 'Share a memory', a('A photo or a story a day'), l('Five days a week'), { checkType: 'person', topics: social }),
  c('people', 'photo-album', 'Photo album', a('20 minutes'), l('10 minutes'), { title: 'Make a photo album', topics: social }),
  c('people', 'invite', 'Invite someone', a('One invitation a day'), l('Five days a week'), { checkType: 'person', topics: social }),
  c('people', 'thank', 'Thank someone', a('Say it or call'), l('Send a text'), { checkType: 'person', topics: social }),
  c('people', 'favour', 'Do a favour', a('One a day'), l('Five days a week'), { topics: social }),
  c('people', 'phones-away', 'Phones away at the table', a('Every shared meal'), l('One meal a day'), { topics: phones }),
  c('people', 'say-hello', 'Say hello to someone new', a('One person a day'), l('Five days a week'), { topics: social }),
  c('people', 'put-off', 'Do something you put off', a('One thing a day'), l('One small thing a day')),
  c('people', 'paperwork', 'Paperwork', a('15 minutes'), l('One letter or form'), { title: 'Sort your paperwork' }),
  c('people', 'new-place', 'Go somewhere new', a('One new place a day'), l('One new street or route')),
  c('people', 'give-away', 'Give something away', a('One thing a day'), l('Five days a week')),
  c('people', 'street', 'Look after your street', a('Pick up litter for 10 minutes'), l('Pick up one thing')),
  c('people', 'compliment', 'Give a compliment', a('One a day'), l('Five days a week'), { checkType: 'person', topics: social }),
]
