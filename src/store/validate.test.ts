import vm from 'node:vm'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { engine } from '../domain/engine'
import { emptyState } from './testData'
import { parseState } from './validate'

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-10T12:00') }))
afterEach(() => void vi.useRealTimers())

/** Stops the code after this time, also in a loop that never ends. A time limit of the test runner cannot do that. */
const within = <T>(ms: number, run: () => T): T => vm.runInNewContext('run()', { run }, { timeout: ms })

/** One card with one check-in, and one health pause without an end. */
const hostile = (startedOn: string, pausedFrom: string) => ({
  ...emptyState(),
  settings: { ...emptyState().settings, adult: true, startOn: startedOn, planSeed: 7 },
  runs: [{ id: 'r', updatedAt: 1, challengeId: 'lib:walk', level: 'standard', startedOn, state: 'active', askHabitAt: 10 }],
  checkIns: [{ id: 'r:2027-03-07', updatedAt: 1, runId: 'r', date: '2027-03-07' }],
  pauses: [{ id: 'p', updatedAt: 1, kind: 'health', from: pausedFrom }],
})

it.each([
  ['2027-01-04', '0000-01-01'],
  ['2027-01-04', '0099-12-31'],
  ['2027-01-04', '0100-01-01'],
  ['2027-01-04', '0999-12-31'],
  ['1970-01-05', '2027-03-10'],
])('refuses a file that would freeze the app: a card from %s, a pause from %s', (startedOn, pausedFrom) => {
  const state = parseState(hostile(startedOn, pausedFrom))
  // Shown first, so that a file which gets through is seen to freeze.
  if (state) within(5000, () => engine.todayView(engine.catchUp(state, new Date()), new Date()))
  expect(state).toBeUndefined()
})

it.each([
  ['2026-01-05', '2026-01-01'],
  ['2026-01-05', '2100-12-31'],
  ['2100-12-27', '2026-01-01'],
])('shows a file with the widest dates it takes: a card from %s, a pause from %s', (startedOn, pausedFrom) => {
  const state = parseState(hostile(startedOn, pausedFrom))!
  within(5000, () => {
    const now = new Date()
    const current = engine.catchUp(state, now)
    engine.todayView(current, now)
    engine.yearView(current, now)
    engine.boonsView(current, now)
  })
})
