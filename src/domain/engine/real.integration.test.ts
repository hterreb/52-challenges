import { expect, it } from 'vitest'
import { createBackup, dispatch, eraseEverything, loadState, restoreBackup } from '../../store'
import type { AppState, Command, Suit } from '../types'
import { engine } from '.'
import { library } from '../library'

const at = (day: number, hour = 19) => new Date(2027, 0, day, hour)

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

it('every library challenge can be run for a full week and earns a boon', () => {
  for (const challenge of library) {
    const game = play(engine.initialState(at(1)))
    game.run({ type: 'completeSetup', hiddenTopics: [], startOn: '2027-01-01', country: 'GB' }, at(1))
    game.run({ type: 'takeCard', challengeId: challenge.id, level: 'standard', safetyPassed: true }, at(1))
    const runId = game.state.runs[0].id
    for (let day = 1; day <= challenge.standard.days; day++) {
      expect(engine.todayView(game.state, at(day)).cards[0].canCheckIn, `${challenge.id} day ${day}`).toBe(true)
      game.run({ type: 'checkIn', runId, date: `2027-01-0${day}` }, at(day))
    }
    expect(engine.todayView(game.state, at(8)).mode, challenge.id).toBe('review')
    game.run({ type: 'reviewWeek', decisions: [{ runId, next: 'keepGoing' }] }, at(8))
    expect(engine.boonsView(game.state, at(8)).balance, challenge.id).toBe(2)
  }
})

it('suggestions go through all suits and never start with a safety check', () => {
  const game = play(engine.initialState(at(1)))
  game.run({ type: 'completeSetup', hiddenTopics: ['alcohol', 'fasting'], startOn: '2027-01-01', country: 'GB' }, at(1))
  expect(engine.suggest(game.state, at(1))?.safety).toBeUndefined()
  const suits = new Set<Suit>()
  for (let week = 0; week < 4; week++) {
    const now = at(1 + week * 7)
    const card = engine.suggest(game.state, now)!
    expect(card.topics).not.toContain('alcohol')
    suits.add(card.suit)
    game.run({ type: 'takeCard', challengeId: card.id, level: 'light', safetyPassed: true }, now)
    const runId = engine.todayView(game.state, now).cards[0].runId
    game.run({ type: 'reviewWeek', decisions: [{ runId, next: 'finish' }] }, at(8 + week * 7))
  }
  expect(suits.size).toBe(4)
})

it('a backup of real use restores to the same state', async () => {
  const today = new Date()
  const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  const commands: Command[] = [
    { type: 'completeSetup', hiddenTopics: ['money'], startOn: day, country: 'DE' },
    {
      type: 'saveOwn',
      challenge: {
        suit: 'mind', name: 'Practise guitar', title: 'Practise guitar', standard: { text: '15 minutes', days: 5 }, light: { text: '5 minutes', days: 5 },
        checkType: 'tap', topics: [], food: false, workout: false, evening: false, boonCover: true,
      },
    },
    { type: 'takeCard', challengeId: 'lib:friend', level: 'standard', cue: { text: 'After work', time: '18:00' } },
    { type: 'savePerson', person: { name: 'Sam', kind: 'friend' } },
    { type: 'startPause', kind: 'health', from: day },
    { type: 'endPause' },
  ]
  for (const command of commands) expect(await dispatch(command), command.type).toMatchObject({ ok: true })
  const { runs } = await loadState()
  expect(await dispatch({ type: 'checkIn', runId: runs[0].id, date: day, person: 'Sam' })).toMatchObject({ ok: true })

  const before = await loadState()
  const { blob } = await createBackup()
  await eraseEverything()
  expect((await loadState()).runs).toEqual([])
  expect(await restoreBackup(blob)).toEqual({ ok: true })
  expect(await loadState()).toEqual(before)
})
