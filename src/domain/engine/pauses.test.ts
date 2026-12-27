import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { day, Sim } from './fixtures'

const holiday = (from: number, backOn: number) =>
  ({ type: 'startPause', kind: 'holiday', from: day(from), backOn: day(backOn) }) as const
const health = (from: number, backOn?: number) =>
  ({ type: 'startPause', kind: 'health', from: day(from), backOn: backOn ? day(backOn) : undefined }) as const

/** A walk with `weeks` full weeks behind it. `d` is the first day of the open week as a day number. */
const walking = (weeks = 0) => {
  const sim = new Sim()
  const walk = sim.take('walk')
  for (let i = 0; i < weeks; i++) sim.fullWeek(walk)
  const d = weeks * 7 + 1
  sim.day(d)
  return { sim, walk, d }
}

describe('pauses', () => {
  it('stops the week and picks it up where it left off (D1)', () => {
    const { sim, walk } = walking()
    sim.check(walk, 1, 2)
    sim.day(3, '09:00').ok(holiday(3, 6))
    sim.day(4)
    expect(sim.view()).toMatchObject({ mode: 'paused', pause: { day: 2 }, dayOfWeek: 2, keptDue: [] })
    expect(sim.card(walk)).toMatchObject({ canCheckIn: false, coverable: [], label: expect.stringContaining('Paused.') })
    sim.no({ type: 'checkIn', runId: walk, date: day(4) }, 'paused')
    sim.no({ type: 'undoCheckIn', runId: walk, date: day(4) }, 'paused')
    expect(sim.day(6).view()).toMatchObject({ mode: 'running', dayOfWeek: 3 })
    expect(sim.card(walk).pips).toEqual(['done', 'done', 'today', 'open', 'open', 'open', 'open'])
    // Seven unpaused days: 1, 2, 6, 7, 8, 9, 10.
    expect(sim.day(10).view().mode).toBe('running')
    expect(sim.day(11).view().mode).toBe('review')
  })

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
    expect(sim.view()).toMatchObject({ mode: 'running', dayOfWeek: 1 })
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

  it('asks for the review first', () => {
    const { sim } = walking()
    sim.day(8)
    sim.no(holiday(8, 10), 'reviewFirst')
    sim.no(health(8), 'reviewFirst')
  })

  it.each([
    // Ended after this many days; boons left of the 4 after paying 2.
    [0, 3],
    [6, 3],
    [7, 2],
    [10, 2],
  ])('gives back the unused boon of a two-boon holiday ended after %i days', (days, left) => {
    const { sim, d } = walking(3)
    sim.ok(holiday(d, d + 14))
    sim.day(d + days).ok({ type: 'endPause' })
    expect(sim.boons).toBe(left)
    expect(sim.view().mode).toBe('running')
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

  it('suggests light in the week a pause ended in, and no longer', () => {
    const { sim, walk } = walking()
    sim.ok(holiday(1, 3))
    expect(sim.view().suggestLightAfterPause).toBe(false)
    expect(sim.day(3).view().suggestLightAfterPause).toBe(true)
    expect(sim.day(9).view().suggestLightAfterPause).toBe(true)
    sim.day(10).review()
    expect(sim.view().suggestLightAfterPause).toBe(false)
    expect(sim.card(walk).count).toBe(0)
  })

  it('suggests light in the next week when the pause ended on the week boundary', () => {
    const { sim, walk } = walking()
    sim.check(walk, 1, 2, 3, 4, 5, 6)
    sim.day(7, '09:00').ok(holiday(8, 10))
    sim.check(walk, 7)
    sim.review()
    expect(sim.week!.startedOn).toBe(day(8))
    expect(sim.day(9).view().mode).toBe('paused')
    expect(sim.day(10).view()).toMatchObject({ mode: 'running', dayOfWeek: 1, suggestLightAfterPause: true })
    sim.day(17).review()
    expect(sim.view().suggestLightAfterPause).toBe(false)
  })
})

describe('safety reminder', () => {
  it('shows on days 1 to 3 of every alcohol week (D19)', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    for (const n of [1, 2, 3]) expect(sim.day(n).card(alcohol).showSafetyReminder, `day ${n}`).toBe(true)
    expect(sim.day(4).card(alcohol).showSafetyReminder).toBe(false)
    sim.day(8)
    sim.review()
    for (const n of [8, 9, 10]) expect(sim.day(n).card(alcohol).showSafetyReminder, `day ${n}`).toBe(true)
    expect(sim.day(11).card(alcohol).showSafetyReminder).toBe(false)
  })

  it('counts active days, not paused ones, and not other cards', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    sim.ok(health(2, 6))
    expect(sim.day(7).card(alcohol).showSafetyReminder).toBe(true)
    expect(sim.day(8).card(alcohol).showSafetyReminder).toBe(false)
    const other = new Sim()
    expect(other.card(other.take('walk')).showSafetyReminder).toBe(false)
  })

  it('starts when a waiting alcohol card joins', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const from = sim.week!.startedOn
    sim.on(addDays(from, 1))
    const alcohol = sim.take('alcohol')
    expect(sim.card(alcohol).showSafetyReminder).toBe(false)
    sim.on(addDays(from, 7))
    sim.review()
    expect(sim.card(alcohol).showSafetyReminder).toBe(true)
  })
})
