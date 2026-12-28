import { describe, expect, it } from 'vitest'
import { fixtureLibrary, Sim } from '../domain/engine/fixtures'
import type { AppState } from '../domain/types'
import { USAGE_KEYS } from './contract'
import { countUsage, leaveUncounted } from './usage'

const count = (before: AppState, after: AppState) =>
  Object.fromEntries(countUsage(before, after, fixtureLibrary).map((c) => [c.key, c.n]))

/** Applies one step and returns what it counts. */
function counted(sim: Sim, step: () => void) {
  const before = sim.state
  step()
  return count(before, sim.state)
}

const hidden = (state: AppState, ...hiddenChallenges: string[]): AppState => ({
  ...state,
  settings: { ...state.settings, hiddenChallenges },
})

describe('countUsage', () => {
  it('counts the first week once it is reviewed, and the second week with its first check-in', () => {
    const sim = new Sim()
    const run = sim.take('walk')
    for (let n = 1; n <= 7; n++) {
      expect(counted(sim, () => sim.check(run, n))).toEqual({})
    }
    sim.day(8)
    expect(counted(sim, () => sim.review())).toEqual({ 'week1.done': 1, 'week1.good': 1 })
    expect(counted(sim, () => sim.check(run, 9))).toEqual({ 'week2.started': 1 })
    expect(counted(sim, () => sim.check(run, 10))).toEqual({})
  })

  it('counts the second week with a late review if it has a check-in by then', () => {
    const sim = new Sim()
    const run = sim.take('walk')
    sim.live(run)
    expect(counted(sim, () => sim.check(run, 9))).toEqual({})
    expect(counted(sim, () => sim.review())).toMatchObject({ 'week1.done': 1, 'week2.started': 1 })
  })

  it('does not call a short week good, and counts its open misses', () => {
    const sim = new Sim()
    sim.check(sim.take('walk'), 1, 3)
    sim.day(8)
    expect(counted(sim, () => sim.review())).toEqual({ 'week1.done': 1, 'miss.open': 4, 'miss.open.next': 1 })
  })

  it('counts becoming steady once', () => {
    const sim = new Sim()
    const run = sim.take('walk')
    const all: Record<string, number>[] = []
    for (let i = 0; i < 5; i++) all.push(counted(sim, () => sim.fullWeek(run)))
    expect(all.filter((c) => c['steady.first'])).toHaveLength(1)
  })

  it('names library challenges when hidden, and never anything a person wrote', () => {
    const sim = new Sim()
    const secret = 'Call Aunt Margaret about the loan'
    const amount = { text: secret, activeDays: 1 as const }
    sim.ok({
      type: 'saveOwn',
      challenge: {
        suit: 'people', name: secret, title: secret, standard: amount, light: amount, checkType: 'tap',
        topics: [], food: false, workout: false, evening: false, boonCover: true,
      },
    })
    const own = sim.state.own[0].id
    const before = sim.state
    sim.ok({ type: 'hideChallenge', challengeId: 'lib:walk' })
    sim.ok({ type: 'hideChallenge', challengeId: own })
    const counts = countUsage(before, sim.state, fixtureLibrary)
    expect(counts).toEqual([
      { key: 'hidden:lib:walk', n: 1 },
      { key: 'hidden:own', n: 1 },
    ])
    for (const { key, ...rest } of counts) {
      expect(Object.keys(rest)).toEqual(['n'])
      expect(USAGE_KEYS.has(key)).toBe(true)
    }
    expect(JSON.stringify(counts)).not.toContain('Margaret')
  })

  it('never counts the hiding of a card with a safety check that can put it away', () => {
    const sim = new Sim()
    const amount = { text: 'No beer', activeDays: 7 as const }
    sim.ok({
      type: 'saveOwn',
      challenge: {
        suit: 'without', name: 'No beer', title: 'No beer', standard: amount, light: amount, checkType: 'tap',
        topics: [], food: false, workout: false, evening: true, boonCover: true,
      },
    })
    const own = sim.state.own[0].id
    expect(countUsage(sim.state, hidden(sim.state, 'lib:alcohol', 'lib:overnight-fast', own))).toEqual([])
    expect(countUsage(sim.state, hidden(sim.state, 'lib:smoking'))).toEqual([{ key: 'hidden:lib:smoking', n: 1 }])
  })

  it('leaves out a card that was marked before it was hidden', () => {
    const { state } = new Sim()
    leaveUncounted('lib:tidy')
    expect(countUsage(state, hidden(state, 'lib:tidy'))).toEqual([])
  })
})
