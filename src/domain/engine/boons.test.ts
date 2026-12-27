import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { day, engine, Sim } from './fixtures'

describe('missed days (D2)', () => {
  it('counts a four-day card as missed only when the goal is out of reach', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    expect(sim.day(4).card(gym)).toMatchObject({ pips: ['today', 'open', 'open', 'open'], coverable: [] })
    // Day 5: three days left for four needed.
    expect(sim.day(5, '09:00').card(gym)).toMatchObject({
      pips: ['missed', 'today', 'open', 'open'],
      yesterday: { date: day(4), canCheckIn: true, canCover: true },
    })
    sim.no(sim.cover(gym, 5), 'dayNotOpen')
    sim.ok(sim.cover(gym, 2))
    expect(sim.card(gym)).toMatchObject({ pips: ['covered', 'today', 'open', 'open'], coverable: [], count: 1 })
    sim.no(sim.cover(gym, 1), 'nothingMissed')
  })

  it('marks each missed day of a seven-day card in its place', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 3)
    expect(sim.day(4).card(walk).pips).toEqual(['done', 'missed', 'done', 'today', 'open', 'open', 'open'])
    expect(sim.card(walk).coverable).toEqual([day(2)])
  })

  it('counts today, once done, as no longer left', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 3)
    expect(sim.card(walk).coverable).toEqual([day(2)])
  })

  it('shows yesterday only when yesterday caused the miss', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    expect(sim.day(3, '09:00').card(gym).yesterday).toBeUndefined()
    expect(sim.day(6, '09:00').card(gym).yesterday?.date).toBe(day(5))
    sim.check(gym, 6)
    // Day 7: still two days short. Day 6 was done, so it caused nothing.
    expect(sim.day(7, '09:00').card(gym).yesterday).toBeUndefined()
  })

  it('keeps yesterday open for a cover after noon, and drops it without boons', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    expect(sim.day(2, '12:00').card(walk).yesterday).toEqual({ date: day(1), canCheckIn: false, canCover: true })
    sim.ok(sim.cover(walk, 1))
    expect(sim.card(walk).yesterday).toBeUndefined()
    expect(sim.day(3, '12:00').card(walk).yesterday).toBeUndefined()
    expect(sim.day(3, '09:00').card(walk).yesterday).toEqual({ date: day(2), canCheckIn: true, canCover: false })
  })
})

describe('covering with boons (D3)', () => {
  /** A sim holding four boons at the start of a week, with `id` running beside a steady walk. */
  const rich = (id: string) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const runId = sim.take(id)
    expect(sim.boons).toBe(4)
    const from = sim.week!.startedOn
    return { sim, runId, nth: (n: number) => addDays(from, n - 1) }
  }

  it.each([
    ['7 days', 'stretch', 2],
    ['5 days', 'make', 2],
    ['4 days', 'gym', 2],
    ['3 days', 'invite', 1],
    ['2 days', 'visit', 1],
    ['1 day', 'outing', 0],
  ])('allows the right number for %s', (_name, id, limit) => {
    const { sim, runId, nth } = rich(id)
    sim.on(nth(8))
    for (let n = 1; n <= limit; n++) sim.ok({ type: 'coverDay', runId, date: nth(n) })
    sim.no({ type: 'coverDay', runId, date: nth(limit + 1) }, 'coverLimit')
    expect(sim.boons).toBe(4 - limit)
  })

  it('makes a covered week: it counts, and earns nothing', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6)
    sim.day(8).ok(sim.cover(walk, 7))
    expect(sim.view().review!.items[0]).toMatchObject({ result: 'covered', earnsBoon: false, goodWeeksAfter: 1 })
    sim.review()
    expect(sim.boons).toBe(0)
    expect(sim.badges).not.toContain('firstFullWeek')
    // The covered day keeps its own date.
    expect(sim.state.boons.find((b) => b.kind === 'cover')).toMatchObject({ date: day(7), amount: -1, runId: walk })
  })

  it('cannot go below zero', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(3).ok(sim.cover(walk, 1))
    sim.no(sim.cover(walk, 2), 'noBoons')
    expect(sim.boons).toBe(0)
  })

  it('refuses a day already done or covered, and does not check in a covered day', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    sim.day(3, '09:00').no(sim.cover(walk, 1), 'alreadyDone')
    sim.ok(sim.cover(walk, 2))
    sim.no(sim.cover(walk, 2), 'alreadyDone')
    sim.no({ type: 'checkIn', runId: walk, date: day(2) }, 'alreadyDone')
  })

  it('never covers a smoke-free day (D7)', () => {
    const sim = new Sim()
    const smoke = sim.take('smoke')
    sim.day(3, '09:00')
    expect(sim.card(smoke)).toMatchObject({ coverable: [], yesterday: { canCheckIn: true, canCover: false } })
    sim.no(sim.cover(smoke, 1), 'cannotCover')
  })

  it('never holds more than four, and says so', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 3; i++) sim.fullWeek(walk)
    expect(sim.boons).toBe(4)
    const from = sim.week!.startedOn
    for (let i = 0; i < 7; i++) {
      sim.on(addDays(from, i)).ok({ type: 'checkIn', runId: walk, date: addDays(from, i) })
    }
    expect(sim.view().review!.items[0]).toMatchObject({ result: 'full', earnsBoon: false, boonsFull: true })
    sim.review()
    expect(sim.boons).toBe(4)
  })

  it('takes nothing away after a short week, and suggests light', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.fullWeek(walk)
    sim.on(addDays(sim.week!.startedOn, 7))
    expect(sim.view().review!.items[0]).toMatchObject({
      result: 'short', earnsBoon: false, goodWeeksAfter: 1, suggestLight: true,
    })
    sim.review()
    expect(sim.boons).toBe(2)
    expect(sim.card(walk).goodWeeks).toBe(1)
  })

  it('lists what can be covered and the longest holiday', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(2)
    expect(engine.boonsView(sim.state, sim.now)).toEqual({
      balance: 1, max: 4, longestHoliday: 7, coverable: [{ runId: walk, title: 'Walk', date: day(1) }],
    })
    sim.ok(sim.cover(walk, 1))
    expect(engine.boonsView(sim.state, sim.now).longestHoliday).toBe(0)
  })
})
