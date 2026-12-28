import { describe, expect, it } from 'vitest'
import { localDate, weekDays } from './dates'
import { day, engine, Sim } from './fixtures'

describe('covering with boons (D3, D47, D50)', () => {
  /** A sim holding four boons at the start of a week, with `id` running beside a steady walk. */
  const rich = (id: string) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const runId = sim.take(id)
    expect(sim.boons).toBe(4)
    return { sim, runId, days: weekDays(localDate(sim.now)) }
  }

  it.each([
    ['7 active days', 'stretch', 2],
    ['5 active days', 'make', 2],
    ['4 active days', 'gym', 2],
    ['3 active days', 'invite', 1],
    ['2 active days', 'visit', 1],
    ['1 active day', 'outing', 0],
  ])('allows the right number for %s, also after Sunday', (_name, id, limit) => {
    const { sim, runId, days } = rich(id)
    const { restLeft } = sim.card(runId)
    sim.day(4 * 7 + 9)
    for (const date of days.slice(0, restLeft)) sim.ok({ type: 'checkIn', runId, date, rest: true })
    const open = days.slice(restLeft)
    for (const date of open.slice(0, limit)) sim.ok({ type: 'coverDay', runId, date })
    sim.no({ type: 'coverDay', runId, date: open[limit] }, 'coverLimit')
    expect(sim.boons).toBe(4 - limit)
  })

  it('counts the limit for each week of its own', () => {
    const { sim, runId, days } = rich('stretch')
    sim.day(4 * 7 + 11)
    for (const date of [days[0], days[1], day(4 * 7 + 8), day(4 * 7 + 9)]) sim.ok({ type: 'coverDay', runId, date })
    expect(sim.boons).toBe(0)
  })

  it('covers an active day only: while a day off is left, that fills the day', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.rest(gym, 1, 2)
    sim.day(4).no(sim.cover(gym, 3), 'restDaysLeft')
    sim.rest(gym, 4)
    sim.day(5).ok(sim.cover(gym, 3))
    expect(sim.card(gym)).toMatchObject({ count: 1, pips: ['rest', 'rest', 'covered', 'rest', 'today', 'open', 'open'] })
  })

  it('makes a covered week: it counts, and earns nothing', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6)
    sim.day(8).ok(sim.cover(walk, 7))
    expect(sim.view().review!.items[0]).toMatchObject({ goodWeeksAfter: 1, weeks: [{ result: 'covered', earnsBoon: false }] })
    sim.review()
    expect(sim.boons).toBe(0)
    expect(sim.badges).not.toContain('firstFullWeek')
    expect(sim.state.boons.find((b) => b.kind === 'cover')).toMatchObject({ date: day(7), amount: -1, runId: walk })
  })

  it('cannot go below zero', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(3).ok(sim.cover(walk, 1))
    sim.no(sim.cover(walk, 2), 'noBoons')
    expect(sim.boons).toBe(0)
  })

  it('refuses today, a day already done or covered, and does not check in a covered day', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.no(sim.cover(walk, 1), 'dayNotOpen')
    sim.check(walk, 1)
    sim.day(3).no(sim.cover(walk, 1), 'alreadyDone')
    sim.ok(sim.cover(walk, 2))
    sim.no(sim.cover(walk, 2), 'alreadyDone')
    sim.no({ type: 'checkIn', runId: walk, date: day(2) }, 'alreadyDone')
  })

  it('never covers a smoke-free day (D7)', () => {
    const sim = new Sim()
    const smoke = sim.take('smoke')
    sim.day(3)
    expect(sim.card(smoke).pastDays[0]).toEqual({ date: day(1), can: ['checkIn'] })
    sim.no(sim.cover(smoke, 1), 'cannotCover')
  })

  it('never spends a boon on a week that cannot reach its goal', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(2).ok({ type: 'startPause', kind: 'health', from: day(2), backOn: day(3) })
    sim.day(4).no(sim.cover(walk, 1), 'cannotCover')
    const other = new Sim()
    const read = other.take('read')
    other.day(3).ok({ type: 'stopRun', runId: read })
    other.no(other.cover(read, 1), 'cannotCover')
  })

  it('never holds more than four, and says so', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 3; i++) sim.fullWeek(walk)
    expect(sim.boons).toBe(4)
    sim.live(walk)
    expect(sim.view().review!.items[0].weeks).toMatchObject([{ result: 'full', earnsBoon: false, boonsFull: true }])
    sim.review()
    expect(sim.boons).toBe(4)
  })

  it('takes nothing away after a short week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.fullWeek(walk)
    sim.check(walk, 8)
    sim.day(15)
    expect(sim.view().review!.items[0]).toMatchObject({ goodWeeksAfter: 1, weeks: [{ result: 'short', earnsBoon: false }] })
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
      swappable: [],
    })
    sim.ok(sim.cover(walk, 1))
    expect(engine.boonsView(sim.state, sim.now)).toMatchObject({ longestHoliday: 0, coverable: [] })
  })
})
