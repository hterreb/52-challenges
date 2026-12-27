/** States the engine would never make itself, but a record-by-record merge can. */
import { describe, expect, it } from 'vitest'
import type { AppState, Run, RunWeek, Week } from '../types'
import { addDays } from './dates'
import { day, engine, Sim } from './fixtures'

const stamp = { updatedAt: 1 }
const week = (index: number, startedOn: string, id = `week:${index}`): Week => ({ id, index, startedOn, ...stamp })
const run = (id: string, challengeId: string, startedOn = day(1)): Run => ({
  id, challengeId, level: 'standard', startedOn, state: 'active', askHabitAt: 10, ...stamp,
})
const row = (weekId: string, runId: string): RunWeek => ({
  id: `${weekId}:${runId}`, weekId, runId, level: 'standard', amount: { text: '20 minutes', days: 7 }, ...stamp,
})
const add = (sim: Sim, records: Partial<{ [K in keyof AppState]: unknown[] }>) => {
  const state = sim.state as unknown as Record<string, unknown[]>
  sim.state = { ...state, ...Object.fromEntries(Object.entries(records).map(([k, v]) => [k, [...v, ...state[k]]])) } as unknown as AppState
}
const open = (sim: Sim) => sim.state.weeks.filter((w) => !w.deleted && !w.reviewedOn)

describe('two unreviewed weeks', () => {
  /** A walk in week 1, and a second week from another phone with three days of the same walk. */
  const split = (index: number) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    const other = week(index, day(2), 'week:other')
    add(sim, {
      weeks: [other],
      runWeeks: [row(other.id, walk)],
      checkIns: [2, 3].map((n) => ({ id: `${walk}:${day(n)}`, runId: walk, weekId: other.id, date: day(n), ...stamp })),
    })
    return { sim, walk }
  }

  it.each([1, 2])('keeps the week that started first open (other index %i) and still shows its check-ins', (index) => {
    const { sim, walk } = split(index)
    sim.day(4, '09:00')
    expect(sim.view()).toMatchObject({ mode: 'running', weekIndex: 1, dayOfWeek: 4 })
    expect(sim.card(walk)).toMatchObject({ count: 3, pips: ['done', 'done', 'done', 'today', 'open', 'open', 'open'] })
    expect(sim.year().cells.slice(0, 3).map((c) => c.state)).toEqual(['now', 'short', 'open'])
    // A day already filed under the other week is not overwritten.
    sim.no({ type: 'checkIn', runId: walk, date: day(3) }, 'alreadyDone')
  })

  it('returns to one open week after the review', () => {
    const { sim } = split(1)
    sim.day(8)
    sim.review()
    expect(open(sim)).toMatchObject([{ index: 2, startedOn: day(8) }])
    expect(sim.state.weeks.filter((w) => w.reviewedOn)).toHaveLength(2)
    expect(sim.state.runWeeks.filter((rw) => rw.weekId === 'week:other')[0].result).toBe('short')
  })

  it('counts a full stray week as a good week, with no extra boon', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    add(sim, {
      weeks: [week(2, day(8))],
      runWeeks: [row('week:2', walk)],
      checkIns: [8, 9, 10, 11, 12, 13, 14].map((n) => ({
        id: `${walk}:${day(n)}`, runId: walk, weekId: 'week:2', date: day(n), ...stamp,
      })),
    })
    expect(sim.day(3).card(walk).goodWeeks).toBe(1)
    sim.day(15)
    sim.review()
    expect(sim.card(walk).goodWeeks).toBe(1)
    expect(sim.boons).toBe(1)
  })

  it('lets the other week take over when the open one is emptied', () => {
    const { sim, walk } = split(2)
    sim.day(3).ok({ type: 'stopRun', runId: walk })
    expect(open(sim)).toMatchObject([{ id: 'week:other' }])
  })
})

describe('more runs than the rules allow', () => {
  const crowded = (challengeIds: string[]) => {
    const sim = new Sim()
    sim.take('walk')
    const runs = challengeIds.map((c, i) => run(`run:x${i}`, c))
    add(sim, { runs, runWeeks: runs.map((r) => row('week:1', r.id)) })
    return sim
  }

  it('shows two runs of one challenge and refuses another', () => {
    const sim = crowded(['lib:walk'])
    expect(sim.view().cards).toHaveLength(2)
    sim.refuse('walk', 'alreadyRunning')
    sim.ok({ type: 'checkIn', runId: 'run:x0', date: day(1) })
  })

  it('shows five active runs, refuses a sixth, and keeps them all through the review', () => {
    const sim = crowded(['lib:read', 'lib:friend', 'lib:stretch', 'lib:make'])
    expect(sim.view().cards).toHaveLength(5)
    expect(sim.view()).toMatchObject({ canAddCard: false, goodWeeksToAdd: undefined })
    sim.refuse('outing', 'stackFull')
    sim.day(8)
    expect(sim.view().review!.items).toHaveLength(5)
    sim.review()
    expect(sim.view().cards).toHaveLength(5)
    expect(sim.state.runs.every((r) => r.state === 'active')).toBe(true)
  })
})

describe('other leftovers of a merge', () => {
  it('counts extra covers once each and allows no further one', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    add(sim, {
      boons: [1, 2, 3].map((n) => ({
        id: `cover:${walk}:${day(n)}`, kind: 'cover', amount: -1, date: day(n), runId: walk, weekId: 'week:1', ...stamp,
      })).concat({ id: 'adjust:1', kind: 'adjust', amount: 3, date: day(1), runId: walk, weekId: 'week:1', ...stamp }),
    })
    sim.day(5)
    expect(sim.boons).toBe(1)
    expect(sim.card(walk)).toMatchObject({ count: 3, coverable: [] })
    sim.no(sim.cover(walk, 4), 'coverLimit')
  })

  it('does not count a day twice when it is both checked in and covered', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    add(sim, {
      boons: [{ id: `cover:${walk}:${day(1)}`, kind: 'cover', amount: -1, date: day(1), runId: walk, weekId: 'week:1', ...stamp }],
    })
    expect(sim.card(walk).count).toBe(1)
  })

  it('ignores records that point at a run, week or challenge that is not there', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    add(sim, {
      runs: [run('run:ghost', 'own:gone')],
      runWeeks: [row('week:1', 'run:ghost'), row('week:1', 'run:none'), row('week:9', walk)],
      checkIns: [{ id: `run:none:${day(1)}`, runId: 'run:none', weekId: 'week:9', date: day(1), ...stamp }],
      keptChecks: [{ id: 'run:none:week:9', runId: 'run:none', weekId: 'week:9', date: day(1), stillDoing: true, ...stamp }],
    })
    expect(sim.view().cards.map((c) => c.runId)).toEqual([walk])
    expect(sim.year().challenges).toHaveLength(1)
    expect(sim.card(walk).goodWeeks).toBe(0)
    sim.no({ type: 'checkIn', runId: 'run:ghost', date: day(1) }, 'unknownRun')
    sim.day(8)
    sim.review()
    expect(open(sim)).toHaveLength(1)
  })

  it('does not depend on the order of any array', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    sim.take('read')
    sim.on(addDays(sim.week!.startedOn, 2))
    const reversed = Object.fromEntries(
      Object.entries(sim.state).map(([k, v]) => [k, Array.isArray(v) ? [...v].reverse() : v]),
    ) as unknown as AppState
    for (const view of ['todayView', 'yearView', 'boonsView', 'suggest', 'allChallenges'] as const) {
      expect(engine[view](reversed, sim.now), view).toEqual(engine[view](sim.state, sim.now))
    }
  })

  it('writes record IDs in the formats of types.ts', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6, 7)
    sim.review()
    expect(sim.state.runWeeks[0].id).toBe(`week:1:${walk}`)
    expect(sim.state.checkIns[0].id).toBe(`${walk}:${day(1)}`)
    expect(sim.state.boons.map((b) => b.id)).toContain(`earned:week:1:${walk}`)
    expect(sim.badges).toEqual(['firstFullWeek'])
  })
})
