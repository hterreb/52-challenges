import { describe, expect, it } from 'vitest'
import { day, fixtureLibrary, Sim } from './fixtures'
import { weekMisses } from './misses'

const misses = (sim: Sim) => weekMisses(sim.state, day(1), fixtureLibrary)

describe('weekMisses', () => {
  it('counts each day without a check-in, and says if the day after had one', () => {
    const sim = new Sim()
    const run = sim.take('walk')
    sim.check(run, 1, 3, 4)
    sim.day(8)
    // Day 7 is left out: the day after it belongs to another week.
    expect(misses(sim)).toEqual([
      { covered: false, nextDayDone: true },
      { covered: false, nextDayDone: false },
      { covered: false, nextDayDone: false },
    ])
  })

  it('takes a rest day as a check-in (D50)', () => {
    const sim = new Sim()
    const run = sim.take('gym')
    sim.check(run, 1, 2, 3, 4)
    sim.rest(run, 6, 7)
    expect(misses(sim)).toEqual([{ covered: false, nextDayDone: true }])
  })

  it('tells a covered day from an open one', () => {
    const sim = new Sim()
    const run = sim.take('walk')
    sim.check(run, 1, 3, 4, 5, 7)
    sim.ok(sim.cover(run, 2))
    expect(misses(sim)).toEqual([
      { covered: true, nextDayDone: true },
      { covered: false, nextDayDone: true },
    ])
  })

  it('counts no paused day, no day after a stop and no week without a check-in', () => {
    const paused = new Sim()
    const a = paused.take('walk')
    paused.check(a, 1)
    paused.day(2).ok({ type: 'startPause', kind: 'health', from: day(2) })
    expect(misses(paused.day(9))).toEqual([])
    const stopped = new Sim()
    const b = stopped.take('walk')
    stopped.check(b, 1)
    stopped.ok({ type: 'stopRun', runId: b })
    expect(misses(stopped.day(9))).toEqual([])
    const away = new Sim()
    away.take('walk')
    expect(misses(away.day(9))).toEqual([])
  })
})
