import { describe, expect, it } from 'vitest'
import type { CheckIn } from '../types'
import { outingDay, outingPlan } from './outing'

/** 4 January 2027 is a Monday. */
const day = (n: number) => `2027-01-${String(n + 3).padStart(2, '0')}`
const entry = (n: number, more: Partial<CheckIn> = {}): CheckIn => ({ id: `r:${day(n)}`, updatedAt: 1, runId: 'r', date: day(n), ...more })
const done = (...days: number[]) => days.map((n) => entry(n))

describe('the steps of an outing (D90)', () => {
  it('go on by one with each day that is done, and stay for the rest of that day', () => {
    expect(outingPlan([], 7, day(1)).step).toBe(0)
    expect(outingPlan(done(1), 7, day(1)).step).toBe(0)
    expect(outingPlan(done(1), 7, day(2)).step).toBe(1)
    expect(outingPlan(done(1, 2, 3, 4, 5), 7, day(6)).step).toBe(5)
  })

  it('wait for a day that was missed or taken off', () => {
    expect(outingPlan([...done(1), entry(2, { rest: true })], 5, day(4)).step).toBe(1)
  })

  it('are five in the light version, and the last one is the calendar too', () => {
    const steps = [1, 2, 3, 4, 5, 6].map((n) => outingPlan(done(...[1, 2, 3, 4, 5].filter((d) => d < n)), 5, day(n)).step)
    expect(steps).toEqual([0, 1, 3, 4, 6, 6])
  })

  it('end with the calendar on Sunday, however many are done', () => {
    expect(outingPlan(done(1, 3), 7, day(7)).step).toBe(6)
    expect(outingPlan([], 5, day(7)).step).toBe(6)
  })

  it('start again in the next week, with an empty plan', () => {
    expect(outingPlan([entry(1, { text: 'Cinema' }), entry(2, { text: '2027-01-16' })], 7, day(8))).toEqual({ step: 0, what: undefined })
  })
})

it('finds what and when in the notes of the week, in any order', () => {
  expect(outingPlan([entry(1), entry(3, { text: 'Cinema' }), entry(2, { text: '2027-01-16 19:30' })], 7, day(4))).toEqual({
    step: 3, what: 'Cinema', date: '2027-01-16', time: '19:30',
  })
  expect(outingPlan([entry(1, { text: '2027-01-16' })], 7, day(2))).toEqual({ step: 1, what: undefined, date: '2027-01-16' })
})

it('takes only a day that exists', () => {
  expect(outingDay('2027-02-30')).toBeUndefined()
  expect(outingDay('2027-01-16 with Ana')).toBeUndefined()
  expect(outingDay(undefined)).toBeUndefined()
})
