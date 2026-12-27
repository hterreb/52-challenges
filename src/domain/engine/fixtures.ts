/** Small made-up challenges and a driver for the engine tests. Not the real library. */
import { expect } from 'vitest'
import type { AppState, CardView, Challenge, Command, DayCount, Refusal, ReviewDecision } from '../types'
import { addDays } from './dates'
import { createEngine } from './index'

const make = (id: string, patch: Partial<Challenge> & { days?: DayCount; lightDays?: DayCount } = {}): Challenge => {
  const { days = 7, lightDays = days, ...rest } = patch
  return {
    id: `lib:${id}`, source: 'library', suit: 'body', name: id, title: id,
    standard: { text: '20 minutes', days }, light: { text: '10 minutes', days: lightDays },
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
    standard: { text: 'None', days: 7 },
  }),
  make('smoke', { suit: 'without', safety: 'smoking', topics: ['smoking'], evening: true, boonCover: false }),
  make('meat', { suit: 'without', food: true, topics: ['food'], evening: true }),
  make('spend', {
    suit: 'without', checkType: 'atMost', topics: ['money'],
    standard: { text: 'Under 10', days: 7, target: 10 },
  }),
  make('read', { suit: 'mind' }),
  make('meditate', { suit: 'mind', checkType: 'atLeast', standard: { text: '13 minutes', days: 7, target: 13 } }),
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

  constructor(setup: { startOn?: string; today?: string } | false = {}) {
    if (!setup) return
    this.on(setup.today ?? START)
    this.ok({ type: 'completeSetup', hiddenTopics: [], startOn: setup.startOn ?? setup.today ?? START, country: 'GB' })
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
  get week() {
    return this.state.weeks.filter((w) => !w.deleted && !w.reviewedOn).at(-1)
  }

  /** Answers the review: every run keeps going unless told otherwise. */
  review(answers: Record<string, Partial<ReviewDecision>> = {}) {
    const items = this.view().review!.items
    this.ok({
      type: 'reviewWeek',
      decisions: items.map((i) => ({
        runId: i.card.runId,
        next: 'keepGoing' as const,
        ...(i.askHabit && { habitScore: 2 as const }),
        ...answers[i.card.runId],
      })),
    })
  }

  /** Lives one whole week (the open one), checking every day for these runs, and reviews it the day after. */
  fullWeek(...runIds: string[]) {
    const from = this.week!.startedOn
    for (let i = 0; i < 7; i++) {
      this.on(addDays(from, i))
      for (const runId of runIds) {
        if (this.card(runId).canCheckIn) this.ok({ type: 'checkIn', runId, date: addDays(from, i) })
      }
    }
    this.on(addDays(from, 7))
    this.review()
  }
}
