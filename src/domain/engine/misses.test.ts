import { describe, expect, it } from 'vitest'
import { fixtureLibrary, Sim } from './fixtures'
import { weekMisses } from './misses'

const misses = (sim: Sim) => weekMisses(sim.state, sim.state.weeks[0].id, fixtureLibrary)

describe('weekMisses', () => {
  it('counts only days that put the goal out of reach, and the day after', () => {
    const sim = new Sim()
    const run = sim.take('walk')
    const { days } = sim.state.runWeeks[0].amount
    // Every day except day 2.
    sim.check(run, 1, 3, 4, 5, 6, 7)
    // With free days nothing is missed; with seven days needed, day 2 is.
    expect(misses(sim)).toEqual(days === 7 ? [{ covered: false, nextDayDone: true }] : [])
  })

  it('tells a covered day from an open one', () => {
    const sim = new Sim()
    const run = sim.take('walk')
    const row = sim.state.runWeeks[0]
    sim.state.runWeeks = [{ ...row, amount: { ...row.amount, days: 7 } }]
    sim.check(run, 1)
    sim.day(3)
    sim.ok(sim.cover(run, 2))
    sim.check(run, 3)
    sim.check(run, 6)
    expect(misses(sim)).toEqual([
      { covered: true, nextDayDone: true },
      { covered: false, nextDayDone: false },
      { covered: false, nextDayDone: true },
    ])
  })
})
