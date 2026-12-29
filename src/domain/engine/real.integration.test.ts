import { afterEach, expect, it, vi } from 'vitest'
import { createBackup, dispatch, eraseEverything, loadState, newLock, restoreBackup } from '../../store'
import type { AppState, Command, Suit } from '../types'
import { setClock } from '../../test/clock'
import { engine } from '.'
import { localDate } from './dates'
import { library } from '../library'

/** Day 1 is Monday 4 January 2027. */
const at = (day: number, hour = 20) => new Date(2027, 0, 3 + day, hour)
const dateOf = (day: number) => localDate(at(day))

/** Runs commands on the real engine with the real library. */
function play(start: AppState) {
  let state = start
  return {
    get state() {
      return state
    },
    run(command: Command, now: Date) {
      const result = engine.reduce(state, command, now)
      expect(result, JSON.stringify(command)).toMatchObject({ ok: true })
      if (result.ok) state = engine.apply(state, result.changes)
    },
  }
}

afterEach(() => void vi.useRealTimers())

it('every library challenge can be run for a full week and earns a boon', () => {
  for (const challenge of library) {
    const game = play(engine.initialState(at(0)))
    game.run({ type: 'completeSetup', hiddenTopics: [], country: 'GB' }, at(0))
    game.run({ type: 'planCard', week: dateOf(1), challengeId: challenge.id, level: 'standard', detail: 'mine' }, at(0))
    const [ask] = engine.todayView(game.state, at(0)).askSafety
    expect(ask?.kinds[0], challenge.id).toBe(challenge.safety)
    if (ask) game.run({ type: 'answerSafety', runId: ask.runId, suitable: true }, at(0))
    const { runId } = engine.todayView(game.state, at(1)).cards[0]
    expect(runId).toContain(challenge.id)
    for (let day = 1; day <= 7; day++) {
      const rest = day > challenge.standard.activeDays
      const card = engine.todayView(game.state, at(day)).cards[0]
      expect(rest ? card.canRest : card.canCheckIn, `${challenge.id} day ${day}`).toBe(true)
      game.run({ type: 'checkIn', runId, date: dateOf(day), rest }, at(day))
    }
    const { weeks } = engine.todayView(game.state, at(8)).review!
    game.run({ type: 'reviewWeek', weeks, decisions: [{ runId, next: 'keepGoing' }] }, at(8))
    expect(engine.boonsView(game.state, at(8)).balance, challenge.id).toBe(1)
  }
})

it('brings a new card every week of the year by itself, in all suits, and starts none with a safety check that had no answer (D73)', () => {
  const game = play(engine.initialState(at(1)))
  game.run({ type: 'completeSetup', hiddenTopics: ['alcohol', 'money'], country: 'GB', seed: 1 }, at(1))
  const suits: Suit[] = []
  for (let week = 0; week < 52; week++) {
    const now = at(8 + week * 7)
    const [{ runId, challenge }, ...more] = engine.todayView(game.state, at(1 + week * 7)).cards
    expect(more).toEqual([])
    expect(challenge.safety).toBeUndefined()
    expect(challenge.topics).not.toContain('money')
    suits.push(challenge.suit)
    game.run({ type: 'reviewWeek', weeks: [dateOf(1 + week * 7)], decisions: [{ runId, next: 'finish' }] }, now)
  }
  for (const suit of ['body', 'without', 'mind', 'people'] as const) {
    expect(suits.filter((s) => s === suit).length, suit).toBeGreaterThan(6)
  }
})

it('a backup of real use restores to the same state', async () => {
  setClock()
  const day = dateOf(1)
  const commands: Command[] = [
    { type: 'completeSetup', hiddenTopics: ['money'], country: 'DE' },
    {
      type: 'saveOwn',
      challenge: {
        suit: 'mind', name: 'Practise guitar', title: 'Practise guitar', standard: { text: '15 minutes', activeDays: 5 }, light: { text: '5 minutes', activeDays: 5 },
        checkType: 'tap', topics: [], food: false, workout: false, evening: false, boonCover: true,
      },
    },
    { type: 'planCard', week: dateOf(8), challengeId: 'lib:friend', level: 'standard', cue: { text: 'After work', time: '18:00' } },
    { type: 'savePerson', person: { name: 'Sam', kind: 'friend' } },
    { type: 'startPause', kind: 'health', from: day },
    { type: 'endPause' },
  ]
  for (const command of commands) expect(await dispatch(command), command.type).toMatchObject({ ok: true })
  const { runs } = await loadState()
  await dispatch({ type: 'changeDetail', runId: runs[0].id, detail: 'mine' })
  expect(await dispatch({ type: 'checkIn', runId: runs[0].id, date: day, person: 'Sam' })).toMatchObject({ ok: true })

  const before = await loadState()
  const lock = await newLock('four small words')
  const { blob } = await createBackup(lock)
  await eraseEverything()
  expect(await loadState()).toMatchObject({ runs: [], plan: [] })
  expect(await restoreBackup(blob, lock)).toEqual({ ok: true })
  expect(await loadState()).toEqual(before)
})
