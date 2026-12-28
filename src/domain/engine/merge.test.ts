/** What comes out when two phones worked alone and their records are merged one by one. */
import { describe, expect, it } from 'vitest'
import { mergeStates } from '../../store/merge'
import type { AppState, Run } from '../types'
import { day, engine, Sim } from './fixtures'

const stamp = { updatedAt: 1 }
const run = (id: string, challengeId: string, startedOn = day(1)): Run => ({
  id, challengeId, level: 'standard', startedOn, state: 'active', askHabitAt: 10, ...stamp,
})
const add = (sim: Sim, records: Partial<{ [K in keyof AppState]: unknown[] }>) => {
  const state = sim.state as unknown as Record<string, unknown[]>
  sim.state = { ...state, ...Object.fromEntries(Object.entries(records).map(([k, v]) => [k, [...v, ...state[k]]])) } as unknown as AppState
}

/** Two phones with the same data from here on. */
const twins = (sim: Sim): [Sim, Sim] =>
  [0, 1].map(() => Object.assign(new Sim(false), { state: sim.state, now: sim.now })) as [Sim, Sim]
const merged = (a: Sim, b: Sim) =>
  Object.assign(new Sim(false), { state: mergeStates(a.state, b.state), now: a.now > b.now ? a.now : b.now })

describe('two phones that worked alone', () => {
  const start = () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2)
    const [a, b] = twins(sim)
    return { a, b, walk }
  }

  it('make one week with the check-ins of both', () => {
    const { a, b, walk } = start()
    a.check(walk, 3, 5, 7)
    b.check(walk, 4, 6)
    const both = merged(a, b)
    expect(both.view().review!.items[0].weeks).toMatchObject([{ weekId: day(1), result: 'full', count: 7 }])
    both.review()
    expect(both.boons).toBe(2)
  })

  it('reward a week once if both answered its review', () => {
    const { a, b, walk } = start()
    for (const sim of [a, b]) {
      sim.check(walk, 3, 4, 5, 6, 7)
      sim.day(8).review()
    }
    const both = merged(a, b)
    expect(both.boons).toBe(2)
    expect(both.card(walk).goodWeeks).toBe(1)
    expect(both.state.runWeeks).toHaveLength(1)
  })

  it('count the check-ins that arrive after the answer, but give no boon for them', () => {
    const { a, b, walk } = start()
    a.day(8).review()
    b.check(walk, 3, 4, 5, 6, 7)
    const both = merged(a, b)
    both.day(8)
    expect(both.result(walk, 1)).toBe('full')
    expect(both.card(walk).goodWeeks).toBe(1)
    expect(both.boons).toBe(1)
  })

  it('never lose a good week when the check-ins of the other phone are older', () => {
    const { a, b, walk } = start()
    a.check(walk, 3, 4, 5, 6, 7)
    a.review()
    a.state = { ...a.state, checkIns: a.state.checkIns.map((c) => (c.date === day(7) ? { ...c, deleted: true as const } : c)) }
    expect(merged(a, b).card(walk).goodWeeks).toBe(1)
  })

  it('make one card if both took the same one', () => {
    const [a, b] = twins(new Sim())
    const walk = a.take('walk')
    expect(b.take('walk')).toBe(walk)
    a.check(walk, 1)
    b.check(walk, 2)
    expect(merged(a, b).view().cards).toMatchObject([{ runId: walk, count: 2 }])
  })

  it('keep a change made during a week when the other phone only filled in a missing record', () => {
    const { a, b, walk } = start()
    a.day(9).ok({ type: 'changeLevel', runId: walk, level: 'light' })
    b.day(10).ok({ type: 'changeLevel', runId: walk, level: 'own', ownAmount: { text: 'a mile' } })
    expect(merged(a, b).card(walk)).toMatchObject({ level: 'light', nextLevel: 'own' })
  })
})

describe('more cards than the rules allow', () => {
  const crowded = (...challengeIds: string[]) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    add(sim, { runs: challengeIds.map((c, i) => run(`run:x${i}`, c)) })
    return { sim, walk }
  }

  it.each([
    ['the same challenge twice', ['lib:walk'], 1],
    ['a fourth and a fifth card', ['lib:read', 'lib:friend', 'lib:stretch', 'lib:make'], 3],
    ['two food challenges', ['lib:veg', 'lib:meat'], 2],
    ['a fast and a workout', ['lib:fast', 'lib:gym'], 2],
  ])('stops the newer one: %s', (_name, ids, left) => {
    const { sim } = crowded(...ids)
    const { cards } = sim.view()
    expect(cards).toHaveLength(left)
    // The next command writes it down, and nothing changes on the screen.
    sim.ok({ type: 'updateSettings', patch: { country: 'IE' } })
    expect(sim.state.runs.filter((r) => r.state === 'active')).toHaveLength(left)
    expect(sim.view().cards).toEqual(cards)
  })

  it('keeps the week and the check-ins of a card that is stopped this way', () => {
    const { sim, walk } = crowded('lib:walk')
    add(sim, { checkIns: [{ id: `run:x0:${day(1)}`, runId: 'run:x0', date: day(1), ...stamp }] })
    sim.day(9)
    expect(sim.view().cards.map((c) => c.runId)).toEqual([walk])
    expect(sim.view().review!.items.map((i) => [i.card.runId, i.decide])).toEqual([['run:x0', false], [walk, true]])
  })

  it('lets a card that ends on Monday stand beside the one that starts then (D52)', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 8)
    sim.review({ [walk]: { next: 'finish' } })
    const next = sim.day(9).take('walk')
    expect(sim.view().cards.map((c) => [c.runId, c.leaving])).toEqual([[walk, 'finished']])
    expect(sim.view().next).toMatchObject({ week: day(15), what: 'starts', card: { challenge: { id: 'lib:walk' } } })
    expect(sim.day(15).view().cards.map((c) => c.runId)).toEqual([next])
  })
})

describe('other leftovers of a merge', () => {
  it('counts extra covers once each and allows no further one', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    add(sim, {
      boons: [1, 2, 3].map((n) => ({
        id: `cover:${walk}:${day(n)}`, kind: 'cover', amount: -1, date: day(n), runId: walk, ...stamp,
      })).concat({ id: 'adjust:1', kind: 'adjust', amount: 3, date: day(1), runId: walk, ...stamp }),
    })
    sim.day(5)
    expect(sim.boons).toBe(1)
    expect(sim.card(walk)).toMatchObject({ count: 3, pastDays: [{ date: day(4), can: ['checkIn'] }] })
    sim.no(sim.cover(walk, 4), 'coverLimit')
  })

  it('does not count a day twice when it is both checked in and covered', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    add(sim, {
      boons: [{ id: `cover:${walk}:${day(1)}`, kind: 'cover', amount: -1, date: day(1), runId: walk, ...stamp }],
    })
    expect(sim.card(walk).count).toBe(1)
  })

  it('ignores records that point at a run or challenge that is not there', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    const row = { level: 'standard', amount: { text: 'x', activeDays: 7 }, weekId: day(1), ...stamp }
    add(sim, {
      runs: [run('run:ghost', 'own:gone')],
      runWeeks: ['run:ghost', 'run:none'].map((runId) => ({ id: `${day(1)}:${runId}`, runId, ...row })),
      checkIns: [{ id: `run:none:${day(1)}`, runId: 'run:none', date: day(1), ...stamp }],
      keptChecks: [{ id: `run:none:${day(1)}`, runId: 'run:none', date: day(1), stillDoing: true, ...stamp }],
    })
    expect(sim.view().cards.map((c) => c.runId)).toEqual([walk])
    expect(sim.year().challenges).toHaveLength(1)
    sim.no({ type: 'checkIn', runId: 'run:ghost', date: day(1) }, 'unknownRun')
    sim.day(8)
    expect(sim.view().review!.items).toHaveLength(1)
    sim.review()
  })

  it('does not depend on the order of any array', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    sim.take('read')
    sim.day(4 * 7 + 10)
    const reversed = Object.fromEntries(
      Object.entries(sim.state).map(([k, v]) => [k, Array.isArray(v) ? [...v].reverse() : v]),
    ) as unknown as AppState
    for (const view of ['todayView', 'yearView', 'boonsView', 'nextWeek', 'allChallenges'] as const) {
      expect(engine[view](reversed, sim.now), view).toEqual(engine[view](sim.state, sim.now))
    }
  })

  it('writes record IDs in the formats of types.ts', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6, 7)
    sim.review()
    expect(walk).toBe(`run:${day(1)}:lib:walk`)
    expect(sim.state.weeks[0]).toMatchObject({ id: day(1), reviewedOn: day(7) })
    expect(sim.state.runWeeks[0].id).toBe(`${day(1)}:${walk}`)
    expect(sim.state.checkIns[0].id).toBe(`${walk}:${day(1)}`)
    expect(sim.state.boons.map((b) => b.id)).toContain(`earned:${day(1)}:${walk}`)
    expect(sim.badges).toEqual(['firstFullWeek'])
  })
})
