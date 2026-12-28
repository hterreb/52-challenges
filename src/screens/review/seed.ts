/* Test data for the review and boon screens: real engine, real storage, a pretend clock. */
import { expect, vi } from 'vitest'
import { addDays } from '../../domain/engine/dates'
import type { Command } from '../../domain/types'
import { dispatch, loadState } from '../../store'

/** Monday 4 January 2027. */
export const START = '2027-01-04'
export const day = (n: number) => addDays(START, n - 1)

export function on(n: number, time = '20:00') {
  vi.setSystemTime(new Date(`${day(n)}T${time}`))
}

export async function ok(command: Command) {
  expect(await dispatch(command), JSON.stringify(command)).toMatchObject({ ok: true })
}

/** Sets up on day 1, a Monday, and takes this library card. */
export async function begin(slug = 'walk') {
  vi.useFakeTimers({ toFake: ['Date'] })
  on(1)
  await ok({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  return take(slug)
}

export async function take(slug: string) {
  await ok({ type: 'takeCard', challengeId: `lib:${slug}`, level: 'standard', safetyPassed: true })
  return (await loadState()).runs.find((r) => r.challengeId === `lib:${slug}`)!.id
}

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
