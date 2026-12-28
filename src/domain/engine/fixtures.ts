/** Small made-up challenges and a driver for the engine tests. Not the real library. */
import { expect } from 'vitest'
import type { AppState, CardView, Challenge, Command, DayCount, Refusal, ReviewDecision } from '../types'
import { addDays, localDate, mondayOf, weekDays } from './dates'
import { createEngine } from './index'

const make = (id: string, patch: Partial<Challenge> & { days?: DayCount; lightDays?: DayCount } = {}): Challenge => {
  const { days = 7, lightDays = days, ...rest } = patch
  return {
    id: `lib:${id}`, source: 'library', suit: 'body', name: id, title: id,
    standard: { text: '20 minutes', activeDays: days }, light: { text: '10 minutes', activeDays: lightDays },
    checkType: 'tap', topics: [], food: false, workout: false, evening: false, boonCover: true,
    ...rest,
  }
}

export const fixtureLibrary: Challenge[] = [
  make('walk', { title: 'Walk' }),
  make('stretch'),
  make('gym', { days: 4, workout: true, safety: 'workout', topics: ['workouts'] }),
  make('veg', { food: true, topics: ['food'] }),
  make('fast', { food: true, safety: 'fasting', topics: ['fasting', 'food'] }),
  make('alcohol', {
    suit: 'without', title: 'No alcohol', safety: 'alcohol', topics: ['alcohol'], evening: true, lightDays: 4,
    standard: { text: 'None', activeDays: 7 },
  }),
  make('smoke', { suit: 'without', safety: 'smoking', topics: ['smoking'], evening: true, boonCover: false }),
  make('meat', { suit: 'without', food: true, topics: ['food'], evening: true }),
  make('spend', {
    suit: 'without', checkType: 'atMost', topics: ['money'],
    standard: { text: 'Under 10', activeDays: 7, target: 10 },
  }),
  make('read', { suit: 'mind' }),
  make('thanks', { suit: 'mind', thenDays: 1 }),
  make('pray', { suit: 'mind', standard: { text: 'Daily', activeDays: 7, asks: 'prayer' } }),
  make('meditate', { suit: 'mind', checkType: 'atLeast', standard: { text: '13 minutes', activeDays: 7, target: 13 } }),
  make('make', { suit: 'mind', days: 5 }),
  make('outing', { suit: 'people', days: 1 }),
  make('visit', { suit: 'people', days: 2 }),
  make('invite', { suit: 'people', days: 3 }),
  make('friend', { suit: 'people' }),
]

export const fixtureScreen = (c: Pick<Challenge, 'name' | 'title' | 'standard' | 'light'>) => {
  const text = `${c.name} ${c.title} ${c.standard.text} ${c.light.text}`.toLowerCase()
  if (/\b16 hours\b/.test(text)) return { refusal: 'fastTooLong' as const }
  if (/calories/.test(text)) return { refusal: 'notAllowed' as const }
  if (/\bfast\b/.test(text)) return { safety: 'fasting' as const }
  if (/beer/.test(text)) return { safety: 'alcohol' as const }
  if (/cigar/.test(text)) return { safety: 'smoking' as const }
  return {}
}

export const engine = createEngine({ library: fixtureLibrary, screenOwn: fixtureScreen })

/** Monday 4 January 2027. */
export const START = '2027-01-04'
export const day = (n: number) => addDays(START, n - 1)

export const at = (date: string, time = '20:00') => {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, min)
}

export class Sim {
  state: AppState = engine.initialState(at(START))
  now = at(START)

  constructor(setup: { today?: string } | false = {}) {
    if (!setup) return
    this.on(setup.today ?? START)
    this.ok({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  }

  on(date: string, time = '20:00') {
    this.now = at(date, time)
    return this
  }
  /** Day `n` counted from 4 January 2027 as day 1. */
  day(n: number, time = '20:00') {
    return this.on(day(n), time)
  }

  run(command: Command) {
    const result = engine.reduce(this.state, command, this.now)
    if (result.ok) this.state = engine.apply(this.state, result.changes)
    return result
  }
  ok(command: Command) {
    const result = this.run(command)
    expect(result, JSON.stringify(command)).toMatchObject({ ok: true })
  }
  no(command: Command, reason: Refusal) {
    const before = JSON.stringify(this.state)
    expect(this.run(command), JSON.stringify(command)).toEqual({ ok: false, reason })
    expect(JSON.stringify(this.state)).toBe(before)
  }

  /** Takes a library card and returns the run ID. */
  take(id: string, level: 'light' | 'standard' = 'standard') {
    this.ok({ type: 'takeCard', challengeId: `lib:${id}`, level, safetyPassed: true })
    return this.runId(id)
  }
  runId(id: string) {
    return this.state.runs.filter((r) => r.challengeId === `lib:${id}`).at(-1)!.id
  }
  refuse(id: string, reason: Refusal) {
    this.no({ type: 'takeCard', challengeId: `lib:${id}`, level: 'standard', safetyPassed: true }, reason)
  }

  check(runId: string, ...days: number[]) {
    for (const n of days) {
      this.day(n)
      this.ok({ type: 'checkIn', runId, date: day(n) })
    }
  }
  /** Takes a rest day or a day off on these days. */
  rest(runId: string, ...days: number[]) {
    for (const n of days) {
      this.day(n)
      this.ok({ type: 'checkIn', runId, date: day(n), rest: true })
    }
  }
  cover(runId: string, n: number): Command {
    return { type: 'coverDay', runId, date: day(n) }
  }

  view() {
    return engine.todayView(this.state, this.now)
  }
  card(runId: string): CardView {
    return this.view().cards.find((c) => c.runId === runId)!
  }
  year(year?: number) {
    return engine.yearView(this.state, this.now, year)
  }
  get boons() {
    return engine.boonsView(this.state, this.now).balance
  }
  get badges() {
    return this.state.badges.map((b) => b.id)
  }
  /** What one card made of the week that starts on day `n`, as the year shows it. */
  result(runId: string, n: number) {
    return this.year().details.find((d) => d.from === day(n))!.cards.find((c) => c.runId === runId)?.result
  }

  /** Answers the review: every run keeps going unless told otherwise. */
  review(answers: Record<string, Partial<ReviewDecision>> = {}) {
    const { weeks, items } = this.view().review!
    this.ok({
      type: 'reviewWeek',
      weeks,
      decisions: items.filter((i) => i.decide).map((i) => ({
        runId: i.card.runId,
        next: 'keepGoing' as const,
        ...(i.askHabit && { habitScore: 2 as const }),
        ...answers[i.card.runId],
      })),
    })
  }

  /** Fills one day of a card that needs no more than that: active until the goal is reached, then a rest day. */
  fill(runId: string) {
    const { count, needed, canCheckIn, canRest } = this.card(runId)
    const rest = count >= needed && canRest
    if (canCheckIn || rest) this.ok({ type: 'checkIn', runId, date: localDate(this.now), rest })
  }
  /** Lives the current week from Monday to Sunday with these cards, without the review. */
  live(...runIds: string[]) {
    for (const date of weekDays(mondayOf(localDate(this.now)))) {
      this.on(date)
      for (const runId of runIds) this.fill(runId)
    }
  }
  /** The same, and answers the review on the next Monday. */
  fullWeek(...runIds: string[]) {
    this.live(...runIds)
    this.on(addDays(localDate(this.now), 1))
    this.review()
  }
}
