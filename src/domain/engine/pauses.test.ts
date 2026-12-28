import { describe, expect, it } from 'vitest'
import { day, Sim } from './fixtures'

const holiday = (from: number, backOn: number) =>
  ({ type: 'startPause', kind: 'holiday', from: day(from), backOn: day(backOn) }) as const
const health = (from: number, backOn?: number) =>
  ({ type: 'startPause', kind: 'health', from: day(from), backOn: backOn ? day(backOn) : undefined }) as const

/** A walk with `weeks` full weeks behind it. `d` is the Monday of the current week as a day number. */
const walking = (weeks = 0) => {
  const sim = new Sim()
  const walk = sim.take('walk')
  for (let i = 0; i < weeks; i++) sim.fullWeek(walk)
  return { sim, walk, d: weeks * 7 + 1 }
}

describe('a pause in a calendar week (D28)', () => {
  it('never moves the week, and its days cannot be checked in and are never missed', () => {
    const { sim, walk } = walking()
    sim.check(walk, 1, 2)
    sim.day(3).ok(holiday(3, 6))
    sim.day(4)
    expect(sim.view()).toMatchObject({ mode: 'paused', pause: { day: 2 }, dayOfWeek: 4, keptDue: [] })
    expect(sim.card(walk)).toMatchObject({
      canCheckIn: false, canRest: false, canUndo: false, label: expect.stringContaining('Thursday paused'),
      pips: ['done', 'done', 'paused', 'paused', 'paused', 'open', 'open'],
    })
    sim.no({ type: 'checkIn', runId: walk, date: day(4) }, 'paused')
    sim.no({ type: 'undoCheckIn', runId: walk, date: day(4) }, 'paused')
    expect(sim.day(7).view()).toMatchObject({ mode: 'running', dayOfWeek: 7 })
    expect(sim.card(walk).pastDays.map((d) => d.date)).toEqual([day(1), day(2), day(6)])
    expect(sim.day(8).view().review!.weeks).toEqual([day(1)])
  })

  it('shows a week it touches as paused, neither good nor short, and does not suggest light', () => {
    const { sim, walk } = walking()
    sim.check(walk, 1)
    sim.day(2).ok(health(2, 4))
    sim.check(walk, 4, 5, 6, 7)
    sim.day(8)
    expect(sim.view().review!.items[0]).toMatchObject({
      suggestLight: false, goodWeeksAfter: 0, weeks: [{ result: 'paused', count: 5, earnsBoon: false }],
    })
    sim.review()
    expect(sim.year().cells[0].state).toBe('paused')
  })

  it('uses up rest days first, so the goal can still be reached', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.ok(health(1, 4))
    expect(sim.day(4).card(gym)).toMatchObject({ restLeft: 0, canRest: false })
    sim.no({ type: 'checkIn', runId: gym, date: day(4), rest: true }, 'noRestDays')
    sim.check(gym, 4, 5, 6, 7)
    expect(sim.view().review!.items[0].weeks[0]).toMatchObject({ result: 'covered', earnsBoon: false })
    sim.review()
    expect(sim.boons).toBe(1)
  })

  it.each([
    ['one paused day without a check-in is enough', [1, 2, 3, 4, 5, 6], health(7, 8)],
    ['three check-ins, then a pause until Sunday', [1, 2, 3], health(4, 8)],
  ])('gives a week that reached its goal as a good week without a boon: %s', (_name, days, pause) => {
    const sim = new Sim()
    const invite = sim.take('invite')
    for (const n of days) sim.day(n).fill(invite)
    sim.day(days.length + 1).ok(pause)
    sim.day(8)
    expect(sim.view().review!.items[0]).toMatchObject({
      goodWeeksAfter: 1, weeks: [{ result: 'covered', count: 3, needed: 3, earnsBoon: false, boonsFull: false }],
    })
    sim.review()
    expect(sim.boons).toBe(1)
    expect(sim.card(invite).goodWeeks).toBe(1)
  })

  it('still earns the boon if every day was checked in before the pause', () => {
    const sim = new Sim()
    const invite = sim.take('invite')
    sim.live(invite)
    sim.ok(health(7, 9))
    sim.day(9).review()
    expect(sim.boons).toBe(2)
  })

  it('shows paused if too few days are left for the active days', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.ok(health(1, 5))
    sim.check(gym, 5, 6, 7)
    expect(sim.view().review!.items[0].weeks[0].result).toBe('paused')
  })

  it('can start on any day from today on and end on any day', () => {
    const { sim } = walking()
    sim.day(3)
    sim.ok(health(5, 6))
    sim.ok(holiday(9, 12))
    expect([5, 6, 9, 11, 12].map((n) => sim.day(n).view().mode)).toEqual(['paused', 'running', 'paused', 'paused', 'running'])
  })
})

describe('pauses', () => {
  it.each([
    [1, 1],
    [7, 1],
    [8, 2],
    [14, 2],
  ])('charges a holiday of %i days %i boons', (length, cost) => {
    const { sim, d } = walking(3)
    sim.ok(holiday(d, d + length))
    expect(sim.boons).toBe(4 - cost)
  })

  it.each([
    ['more than 14 days', holiday(1, 16), 'pauseTooLong'],
    ['no way back', { type: 'startPause', kind: 'holiday', from: day(1) }, 'invalidDates'],
    ['a start in the past', holiday(0, 3), 'invalidDates'],
    ['back on the day it starts', holiday(3, 3), 'invalidDates'],
    ['a date that is not one', { type: 'startPause', kind: 'health', from: 'soon' }, 'invalidDates'],
    ['an unknown kind', { type: 'startPause', kind: 'sabbatical', from: day(1) }, 'invalidInput'],
    ['more boons than held', holiday(1, 9), 'noBoons'],
  ] as const)('refuses %s', (_name, command, reason) => {
    walking().sim.no(command as never, reason)
  })

  it('needs one unpaused day between two holidays', () => {
    const { sim, d } = walking(3)
    sim.ok(holiday(d + 2, d + 4))
    sim.no(holiday(d + 4, d + 6), 'invalidDates')
    sim.no(holiday(d, d + 2), 'invalidDates')
    sim.ok(holiday(d + 5, d + 6))
  })

  it('refuses overlapping pauses, and lets a health pause follow anything', () => {
    const { sim, d } = walking(3)
    sim.ok(holiday(d + 2, d + 5))
    sim.no(health(d + 4, d + 8), 'paused')
    sim.no(health(d), 'paused')
    sim.ok(health(d + 5, d + 8))
    sim.ok(health(d + 8))
  })

  it('gives a health pause free, for any length', () => {
    const { sim } = walking()
    sim.ok(health(1))
    expect(sim.boons).toBe(1)
    expect(sim.day(200).view()).toMatchObject({ mode: 'paused', pause: { day: 200 } })
    sim.ok({ type: 'endPause' })
    expect(sim.view()).toMatchObject({ mode: 'running', dayOfWeek: 4 })
    sim.no({ type: 'endPause' }, 'notPaused')
  })

  it('starts tomorrow when today is already checked in', () => {
    const { sim, walk } = walking()
    sim.check(walk, 1)
    sim.ok(holiday(1, 4))
    expect(sim.state.pauses[0]).toMatchObject({ from: day(2), backOn: day(4) })
    expect(sim.view().mode).toBe('running')
    expect(sim.boons).toBe(0)
  })

  it('refuses a one-day pause that would move past its own end', () => {
    const { sim, walk } = walking()
    sim.check(walk, 1)
    sim.no(holiday(1, 2), 'invalidDates')
  })

  it('can start while a review waits', () => {
    const { sim } = walking()
    sim.day(8).ok(holiday(8, 10))
    expect(sim.view()).toMatchObject({ mode: 'paused', review: { weeks: [day(1)] } })
    sim.review()
    expect(sim.view().mode).toBe('paused')
  })

  it.each([
    // Ended after this many days; boons left of the 4 after paying 2.
    [0, 3],
    [6, 3],
    [7, 3],
    [8, 2],
    [10, 2],
  ])('gives back the unused boon of a two-boon holiday ended after %i days', (days, left) => {
    const { sim, d } = walking(3)
    sim.ok(holiday(d, d + 14))
    sim.day(d + days).ok({ type: 'endPause' })
    expect(sim.boons).toBe(left)
    expect(sim.view().mode).toBe('running')
    const { id } = sim.state.pauses[0]
    expect(sim.state.boons.filter((b) => b.id === `refund:${id}`)).toHaveLength(left === 3 ? 1 : 0)
  })

  it('keeps the boon of a one-boon holiday ended early', () => {
    const { sim, d } = walking(3)
    sim.ok(holiday(d, d + 7))
    sim.day(d + 2).ok({ type: 'endPause' })
    expect(sim.boons).toBe(3)
  })

  it('gives everything back for a holiday cancelled before it begins', () => {
    const { sim, d } = walking(3)
    sim.ok(holiday(d + 3, d + 13))
    sim.ok({ type: 'endPause' })
    expect(sim.boons).toBe(4)
    expect(sim.state.pauses[0].deleted).toBe(true)
    expect(sim.day(d + 4).view().mode).toBe('running')
  })

  it('never lifts the balance above four with a refund', () => {
    const { sim, walk, d } = walking(3)
    sim.live(walk)
    sim.day(d + 7).live(walk)
    sim.day(d + 14).ok(holiday(d + 14, d + 28))
    sim.review()
    expect(sim.boons).toBe(4)
    sim.ok({ type: 'endPause' })
    expect(sim.boons).toBe(4)
  })

  it('suggests light in the first seven days after a pause, and no longer', () => {
    const { sim } = walking()
    sim.ok(holiday(1, 3))
    expect(sim.view().suggestLightAfterPause).toBe(false)
    expect(sim.day(3).view().suggestLightAfterPause).toBe(true)
    expect(sim.day(9).view().suggestLightAfterPause).toBe(true)
    expect(sim.day(10).view().suggestLightAfterPause).toBe(false)
  })

  it('does not suggest light for a pause that ended before it began to count', () => {
    const { sim } = walking()
    sim.ok(holiday(1, 3))
    sim.ok({ type: 'endPause' })
    expect(sim.view()).toMatchObject({ mode: 'running', suggestLightAfterPause: false })
  })
})

describe('safety reminder', () => {
  it('shows on days 1 to 3 of every alcohol week (D19)', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    for (const n of [1, 2, 3]) expect(sim.day(n).card(alcohol).showSafetyReminder, `day ${n}`).toBe(true)
    expect(sim.day(4).card(alcohol).showSafetyReminder).toBe(false)
    for (const n of [8, 9, 10]) expect(sim.day(n).card(alcohol).showSafetyReminder, `day ${n}`).toBe(true)
    expect(sim.day(11).card(alcohol).showSafetyReminder).toBe(false)
  })

  it('leaves out paused days and other cards', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    sim.ok(health(2, 6))
    // Day 1, day 6 and day 7.
    expect(sim.day(7).card(alcohol).showSafetyReminder).toBe(true)
    sim.ok(health(15, 17))
    expect(sim.day(19).card(alcohol).showSafetyReminder).toBe(true)
    expect(sim.day(20).card(alcohol).showSafetyReminder).toBe(false)
    const other = new Sim()
    expect(other.card(other.take('walk')).showSafetyReminder).toBe(false)
  })

  it('starts when a waiting alcohol card joins', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    sim.day(4 * 7 + 2)
    const alcohol = sim.take('alcohol')
    expect(sim.day(4 * 7 + 7).view().cards.map((c) => c.runId)).toEqual([walk])
    expect(sim.day(4 * 7 + 8).card(alcohol).showSafetyReminder).toBe(true)
  })
})
