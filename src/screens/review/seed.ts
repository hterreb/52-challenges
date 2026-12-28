/* Test data for the review and boon screens: real engine, real storage, a pretend clock. */
import { expect, vi } from 'vitest'
import { addDays } from '../../domain/engine/dates'
import type { CardSetup, Command } from '../../domain/types'
import { dispatch } from '../../store'
import { setUpOnSunday, startCard } from '../../test/plan'

/** Monday 4 January 2027. */
export const START = '2027-01-04'
export const day = (n: number) => addDays(START, n - 1)

export function on(n: number, time = '20:00') {
  vi.setSystemTime(new Date(`${day(n)}T${time}`))
}

export async function ok(command: Command) {
  expect(await dispatch(command), JSON.stringify(command)).toMatchObject({ ok: true })
}

/** Sets up on the Sunday before day 1, and this library card starts on day 1. */
export async function begin(slug = 'walk', card?: Partial<CardSetup>) {
  await setUpOnSunday()
  on(1)
  return take(slug, card)
}

/** This card starts this Monday, beside the others. */
export const take = (slug: string, card?: Partial<CardSetup>) => startCard(`lib:${slug}`, card)

export async function check(runId: string, ...days: number[]) {
  for (const n of days) {
    on(n)
    await ok({ type: 'checkIn', runId, date: day(n) })
  }
}

export const week = (w: number, count = 7) => Array.from({ length: count }, (_, i) => (w - 1) * 7 + i + 1)

/** Lives weeks `from` to `to` in full for these runs, and answers each review. */
export async function goodWeeks(runIds: string[], from: number, to: number) {
  for (let w = from; w <= to; w++) {
    for (const runId of runIds) await check(runId, ...week(w))
    // On Sunday with every day filled the review is open already (D27).
    await ok({ type: 'reviewWeek', weeks: [day((w - 1) * 7 + 1)], decisions: runIds.map((runId) => ({ runId, next: 'keepGoing' as const })) })
  }
}
