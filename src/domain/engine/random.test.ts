/** Two simulated years of random commands, with the rules that must always hold checked after each one. */
import { describe, expect, it } from 'vitest'
import type { AppState, Command } from '../types'
import { addDays, daysBetween, localDate } from './dates'
import { at, engine, fixtureLibrary, START } from './fixtures'
import { live } from './model'

/** mulberry32: the same seed gives the same run. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

function simulate(seed: number) {
  const roll = random(seed)
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)]
  const chance = (p: number) => roll() < p
  /** The store hands arrays over sorted by ID, so no order can be relied on. */
  const shuffle = (s: AppState) =>
    Object.fromEntries(
      Object.entries(s).map(([key, value]) => {
        if (!Array.isArray(value)) return [key, value]
        const list = [...value]
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(roll() * (i + 1))
          ;[list[i], list[j]] = [list[j], list[i]]
        }
        return [key, list]
      }),
    ) as unknown as AppState

  let date = START
  let hour = 9
  let state: AppState = freeze(engine.initialState(at(date)))
  const goodWeeks = new Map<string, number>()
  const done: Record<string, number> = {}

  const command = (now: Date): Command => {
    const view = engine.todayView(state, now)
    const today = localDate(now)
    const runId = chance(0.97) ? (pick(live(state.runs))?.id ?? 'none') : 'none'
    const active = view.cards.map((c) => c.runId)
    const someRun = active.length && chance(0.9) ? pick(active) : runId
    const day = () => addDays(today, pick([0, 0, 0, 0, -1, -2, 1]))
    const amount = { text: 'some', days: pick([1, 2, 3, 4, 7] as const) }
    if (view.mode === 'setup') return { type: 'completeSetup', hiddenTopics: [], startOn: addDays(today, 1), country: 'GB' }
    if (view.mode === 'review' && chance(0.8)) {
      return {
        type: 'reviewWeek',
        decisions: view.review!.items.map((i) => ({
          runId: i.card.runId,
          next: i.askHabit && chance(0.6) ? 'keep' : chance(0.93) ? 'keepGoing' : 'finish',
          habitScore: i.askHabit ? pick([1, 3, 4, 5] as const) : undefined,
          level: chance(0.1) ? pick(['light', 'standard'] as const) : undefined,
        })),
      }
    }
    if (view.mode === 'running' && active.length && chance(0.7)) {
      const card = view.cards.find((c) => c.canCheckIn) ?? pick(view.cards)
      return { type: 'checkIn', runId: card.runId, date: chance(0.9) ? today : addDays(today, -1) }
    }
    if ((view.mode === 'choose' || view.canAddCard) && chance(0.4)) {
      const challenge = chance(0.7) ? engine.suggest(state, now) : pick(engine.allChallenges(state))
      return {
        type: 'takeCard', challengeId: challenge?.id ?? 'lib:none',
        level: pick(['light', 'standard']), safetyPassed: chance(0.9),
      }
    }
    const from = addDays(today, pick([-1, 0, 0, 1, 3, 9]))
    const others: (() => Command)[] = [
      () => ({ type: 'checkIn', runId: someRun, date: day() }),
      () => ({ type: 'undoCheckIn', runId: someRun, date: day() }),
      () => ({ type: 'coverDay', runId: someRun, date: day() }),
      () => {
        const card = view.cards.find((c) => c.coverable.length)
        return { type: 'coverDay', runId: card?.runId ?? someRun, date: card?.coverable[0] ?? day() }
      },
      () => ({ type: 'changeLevel', runId: someRun, level: pick(['light', 'standard', 'own']), ownAmount: amount }),
      () => ({ type: 'startPause', kind: 'holiday', from, backOn: addDays(from, pick([0, 1, 3, 7, 8, 14, 15])) }),
      () => ({
        type: 'startPause', kind: 'health', from,
        backOn: chance(0.5) ? addDays(from, pick([2, 9, 30])) : undefined,
      }),
      () => ({ type: 'endPause' }),
      () => ({ type: 'endPause' }),
      () => ({ type: 'keptCheck', runId: view.keptDue[0]?.runId ?? runId, stillDoing: chance(0.5) }),
      () => ({ type: 'keptCheck', runId: view.keptDue[0]?.runId ?? runId, stillDoing: chance(0.5) }),
      () => (chance(0.3) ? { type: 'stopRun', runId: someRun } : { type: 'changeCue', runId: someRun }),
      () => ({ type: 'hideChallenge', challengeId: pick(fixtureLibrary).id }),
      () => ({ type: 'unhideChallenge', challengeId: pick([...state.settings.hiddenChallenges]) ?? 'lib:walk' }),
      () => ({
        type: 'saveOwn',
        id: chance(0.3) ? pick(live(state.own))?.id : undefined,
        challenge: {
          suit: pick(['body', 'without', 'mind', 'people']), name: 'own', title: pick(['own', 'own fast', 'own beer']),
          standard: amount, light: amount, checkType: 'tap', topics: [], food: false, workout: chance(0.2),
          evening: chance(0.2), boonCover: true,
        },
      }),
      () => ({ type: 'deleteOwn', id: pick(live(state.own))?.id ?? 'own:none' }),
    ]
    return pick(others)()
  }

  function invariants(now: Date) {
    const boons = engine.boonsView(state, now)
    const sum = live(state.boons).reduce((s, b) => s + b.amount, 0)
    expect(boons.balance).toBe(sum)
    expect(sum).toBeGreaterThanOrEqual(0)
    expect(sum).toBeLessThanOrEqual(4)

    const active = live(state.runs).filter((r) => r.state === 'active')
    expect(active.length).toBeLessThanOrEqual(3)
    const challenges = engine.allChallenges(state)
    const running = active.map((r) => challenges.find((c) => c.id === r.challengeId)!)
    expect(running.filter((c) => c.food).length).toBeLessThanOrEqual(1)
    expect(running.some((c) => c.safety === 'fasting') && running.some((c) => c.workout)).toBe(false)

    // Every kept check names a week that exists, in the ID format the backup check expects.
    for (const k of live(state.keptChecks)) {
      expect(k.id).toBe(`${k.runId}:${k.weekId}`)
      expect(state.weeks.some((w) => w.id === k.weekId)).toBe(true)
    }

    const year = engine.yearView(state, now)
    expect(year.cells).toHaveLength(52)
    for (const c of year.challenges) {
      expect(c.goodWeeks).toBeGreaterThanOrEqual(goodWeeks.get(c.runId) ?? 0)
      goodWeeks.set(c.runId, c.goodWeeks)
    }
    expect(live(state.weeks).filter((w) => !w.reviewedOn).length).toBeLessThanOrEqual(1)
    for (const card of engine.todayView(state, now).cards) {
      expect(card.pips).toHaveLength(card.needed)
      expect(card.count).toBeLessThanOrEqual(card.needed)
    }
  }

  let steps = 0
  while (daysBetween(START, date) < 731) {
    hour += pick([1, 2, 3, 5, 9])
    if (hour >= 24) {
      date = addDays(date, chance(0.97) ? 1 : pick([3, 10]))
      hour = pick([8, 11, 13, 19])
    }
    const now = at(date, `${String(hour).padStart(2, '0')}:00`)
    const next = command(now)
    const result = engine.reduce(state, next, now) // state is frozen: a write to it would throw
    if (result.ok) {
      state = freeze(shuffle(engine.apply(state, result.changes)))
      done[next.type] = (done[next.type] ?? 0) + 1
    }
    invariants(now)
    steps++
  }
  return { steps, done }
}

describe('random use over two years', () => {
  it.each([1, 2, 3])('keeps every rule true, seed %i', (seed) => {
    const { steps, done } = simulate(seed)
    expect(steps).toBeGreaterThan(700)
    // The run is only worth something if the commands really happen.
    for (const type of ['checkIn', 'reviewWeek', 'takeCard', 'coverDay', 'startPause', 'endPause', 'changeLevel'] as const) {
      expect(done[type] ?? 0, type).toBeGreaterThan(5)
    }
  }, 120_000)
})
