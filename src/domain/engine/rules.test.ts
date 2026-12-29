/** D30, D31, D34, D37, D38, D40, D35 and deleting an own card. */
import { describe, expect, it } from 'vitest'
import { library } from '../library'
import type { Challenge } from '../types'
import { Sim, at, day, engine, fixtureLibrary, fixtureScreen } from './fixtures'
import { createEngine } from './index'

const amount = (activeDays: 1 | 4 | 5 | 7) => ({ text: 'some', activeDays })
const own = (patch: Partial<Omit<Challenge, 'id' | 'source'>> = {}) => ({
  suit: 'body' as const, name: 'Mine', title: 'Mine', standard: amount(7), light: amount(7), checkType: 'tap' as const,
  topics: ['social' as const], food: false, workout: false, evening: false, boonCover: true, ...patch,
})

/** Lives `n` full weeks from the current Monday and answers each review. */
const weeks = (sim: Sim, id: string, n: number) => {
  for (let i = 0; i < n; i++) sim.fullWeek(id)
}

describe('your own number (D30)', () => {
  it('changes the amount and keeps the days of the card', () => {
    const sim = new Sim()
    sim.ok({
      type: 'planCard', week: day(8), challengeId: 'lib:gym', level: 'own',
      // Days that are sent along are dropped.
      ownAmount: { text: '50 minutes', activeDays: 1 } as { text: string },
    })
    const [{ runId: id }] = sim.view().askSafety
    sim.ok({ type: 'answerSafety', runId: id, suitable: true })
    sim.day(8).ok({ type: 'changeCue', runId: id })
    expect(sim.card(id).amount).toEqual({ text: '50 minutes', activeDays: 4 })
    expect(sim.state.runs[0].ownAmount).not.toHaveProperty('activeDays')
    sim.ok({ type: 'changeLevel', runId: id, level: 'own', ownAmount: { text: '5 minutes' } })
    expect(sim.card(id).nextAmount.activeDays).toBe(4)
  })

  it.each([
    ['marked as a workout', { workout: true, safety: 'workout' as const, standard: amount(5), light: amount(4) }],
    ['with a long light version', { workout: true, standard: amount(4), light: amount(5) }],
  ])('refuses an own workout card %s with more than four days', (_name, patch) => {
    new Sim().no({ type: 'saveOwn', challenge: own(patch) }, 'tooManyWorkoutDays')
  })

  it('takes four', () => {
    new Sim().ok({ type: 'saveOwn', challenge: own({ workout: true, standard: amount(4), light: amount(4) }) })
  })
})

describe('28 smoke-free days (D31)', () => {
  /** Lives a week and says whether its review says it. Then answers it. */
  const said = (sim: Sim, id: string, level?: 'light' | 'standard') => {
    sim.live(id)
    sim.day((Math.floor((sim.now.getTime() - at(day(1)).getTime()) / 604_800_000) + 1) * 7 + 1)
    const [first] = sim.view().review!.items
    sim.review(level ? { [id]: { level } } : {})
    return first.smokeFree
  }
  const smoking = () => {
    const sim = new Sim()
    return { sim, id: sim.take('smoke') }
  }

  it('is said once, in the fourth good week in a row', () => {
    const { sim, id } = smoking()
    expect(Array.from({ length: 9 }, () => said(sim, id))).toEqual([false, false, false, true, false, false, false, false, false])
  })

  it('is said when all four weeks are answered together', () => {
    const { sim, id } = smoking()
    for (let i = 0; i < 4; i++) sim.day(1 + i * 7).live(id)
    sim.day(29)
    expect(sim.view().review!.items[0].smokeFree).toBe(true)
  })

  it('starts again after a short or an empty week', () => {
    for (const checked of [true, false]) {
      const { sim, id } = smoking()
      expect([said(sim, id), said(sim, id), said(sim, id)]).toEqual([false, false, false])
      if (checked) sim.check(id, 22)
      sim.day(29).review()
      expect(Array.from({ length: 4 }, () => said(sim, id))).toEqual([false, false, false, true])
    }
  })

  it('does not count a light week, which breaks the row', () => {
    const { sim, id } = smoking()
    said(sim, id)
    said(sim, id)
    said(sim, id)
    sim.day(22).ok({ type: 'changeLevel', runId: id, level: 'light' })
    expect(said(sim, id, 'standard')).toBe(false)
    expect(Array.from({ length: 4 }, () => said(sim, id))).toEqual([false, false, false, true])
  })

  it('is not broken by a paused week', () => {
    const { sim, id } = smoking()
    said(sim, id)
    said(sim, id)
    sim.day(15).ok({ type: 'startPause', kind: 'health', from: day(15), backOn: day(22) })
    sim.day(22)
    if (sim.view().review) sim.review()
    sim.day(22).ok({ type: 'answerSafety', runId: id, suitable: true })
    expect([said(sim, id), said(sim, id)]).toEqual([false, true])
  })

  it('is about the smoking card only', () => {
    const sim = new Sim()
    const id = sim.take('walk')
    expect(Array.from({ length: 4 }, () => said(sim, id))).not.toContain(true)
  })
})

/** Keeps a walk, which takes ten good weeks. */
function kept() {
  const sim = new Sim()
  const id = sim.take('walk')
  weeks(sim, id, 9)
  sim.live(id)
  sim.day(71).review({ [id]: { next: 'keep', habitScore: 5 } })
  return { sim, id }
}
const answer = (sim: Sim, id: string, n: number, stillDoing: boolean) => {
  sim.day(n).ok({ type: 'keptCheck', runId: id, stillDoing })
}

describe('a kept habit (D34)', () => {
  it('shows nothing after one “no”, and offers the card back after two in a row', () => {
    const { sim, id } = kept()
    answer(sim, id, 78, false)
    expect(sim.view().bringBack).toEqual([])
    answer(sim, id, 85, true)
    answer(sim, id, 92, false)
    expect(sim.view().bringBack).toEqual([])
    answer(sim, id, 99, false)
    expect(sim.view().bringBack).toEqual([{ runId: id, challengeId: 'lib:walk', title: 'Walk' }])
    // It stays kept until the person says yes.
    expect(sim.year().challenges).toMatchObject([{ state: 'kept', corner: 'K' }])
  })

  it('offers nothing while no slot is free', () => {
    const { sim, id } = kept()
    for (const n of ['stretch', 'read', 'friend']) {
      sim.day(71)
      sim.take(n)
      break
    }
    answer(sim, id, 78, false)
    answer(sim, id, 85, false)
    // The newest card is not steady.
    expect(sim.view().bringBack).toEqual([])
  })

  it('comes back on the next Monday with its good weeks, and is a habit no more', () => {
    const { sim, id } = kept()
    answer(sim, id, 78, false)
    answer(sim, id, 85, false)
    sim.day(86).ok({ type: 'bringBack', runId: id })
    expect(sim.view().bringBack).toEqual([])
    sim.no({ type: 'bringBack', runId: id }, 'alreadyDone')
    const back = `run:${day(92)}:lib:walk`
    sim.day(92).ok({ type: 'changeCue', runId: back })
    expect(sim.state.runs.at(-1)).toMatchObject({ startedOn: day(92), askHabitAt: 12 })
    expect(sim.card(back)).toMatchObject({ goodWeeks: 10, corner: 10, stage: 'steady' })
    expect(sim.view().bringBack).toEqual([])
    expect(sim.view().keptDue).toEqual([])
    expect(sim.year().challenges).toMatchObject([{ runId: back, state: 'active', goodWeeks: 10 }])
  })
})

describe('a finished card that is taken again (D37)', () => {
  it('carries its good weeks on, and nothing is said twice', () => {
    const sim = new Sim()
    const first = sim.take('walk')
    weeks(sim, first, 3)
    sim.live(first)
    sim.day(29).review({ [first]: { next: 'finish' } })
    expect(sim.badges).toContain('steady')
    sim.day(36)
    const second = sim.take('walk')
    expect(sim.card(second)).toMatchObject({ goodWeeks: 4, corner: 5, stage: 'steady' })
    // Steady from the start, so the next card has a slot.
    expect(sim.asked('read')).toBe('offer')
    sim.live(second)
    sim.day(43)
    const review = sim.view().review!
    expect(review.items[0]).toMatchObject({ goodWeeksAfter: 5, becomesSteady: false })
    expect(review.newBadges).not.toContain('steady')
  })

  it('asks the habit question by the number of all its good weeks', () => {
    const sim = new Sim()
    const first = sim.take('walk')
    weeks(sim, first, 8)
    sim.live(first)
    sim.day(64).review({ [first]: { next: 'finish' } })
    sim.day(71)
    const second = sim.take('walk')
    sim.live(second)
    sim.day(78)
    expect(sim.view().review!.items[0]).toMatchObject({ goodWeeksAfter: 10, askHabit: true })
  })
})

describe('morning cards (D38)', () => {
  const morning = library.filter((c) => c.morning).map((c) => c.name)
  const evening = createEngine({
    library: fixtureLibrary.map((c) => (c.id === 'lib:meat' ? { ...c, morning: true as const } : c)),
    screenOwn: fixtureScreen,
  })

  it('are the cards about last night and the start of the day', () => {
    expect(morning).toEqual([
      'Sleep enough', 'Same bedtime', 'Overnight fast', 'Phone in the first hour', 'Phone in the last hour', 'Phone in the bedroom', 'Snooze button',
    ])
  })

  it('can be checked in from the morning on, whatever the evening rule says', () => {
    const sim = new Sim()
    const id = sim.take('meat')
    sim.day(1, '07:00')
    const command = { type: 'checkIn' as const, runId: id, date: day(1) }
    expect(engine.reduce(sim.state, command, sim.now)).toEqual({ ok: false, reason: 'tooEarlyInDay' })
    expect(evening.reduce(sim.state, command, sim.now).ok).toBe(true)
    expect(evening.todayView(sim.state, sim.now).cards[0]).toMatchObject({ canCheckIn: true, opensAt: undefined })
  })
})

describe('card details (D40)', () => {
  it('marks the spending, bedtime and prayer cards', () => {
    const asked = library.flatMap((c) =>
      (['standard', 'light'] as const).flatMap((level) => (c[level].asks ? [`${c.name}, ${level}: ${c[level].asks}`] : [])),
    )
    expect(asked).toEqual([
      'Same bedtime, standard: time',
      'Same bedtime, light: time',
      'Spending over your limit, standard: limit',
      'Pray, standard: prayer',
      'Pray, light: prayer',
      'Prayer session, standard: prayer',
      'Prayer session, light: prayer',
    ])
  })

  it('refuses the first check-in until the detail is there', () => {
    const sim = new Sim()
    const id = sim.take('pray')
    expect(sim.card(id)).toMatchObject({ canCheckIn: true, amount: { asks: 'prayer' } })
    sim.no({ type: 'checkIn', runId: id, date: day(1) }, 'needsDetail')
    sim.ok({ type: 'changeDetail', runId: id, detail: '  Evening prayer ' })
    expect(sim.card(id).detail).toBe('Evening prayer')
    sim.ok({ type: 'checkIn', runId: id, date: day(1) })
    sim.ok({ type: 'changeDetail', runId: id, detail: ' ' })
    expect(sim.card(id).detail).toBeUndefined()
  })

  it('takes the detail with the card, and keeps it when the card is taken again', () => {
    const sim = new Sim()
    const first = sim.take('pray', { detail: 'Compline' })
    sim.ok({ type: 'checkIn', runId: first, date: day(1) })
    sim.ok({ type: 'stopRun', runId: first })
    sim.day(8)
    expect(sim.card(sim.take('pray')).detail).toBe('Compline')
  })
})

describe('gratitude journal (D40)', () => {
  it('needs one day a week from its second week on, without a question', () => {
    const sim = new Sim()
    const id = sim.take('thanks')
    expect(sim.card(id).needed).toBe(7)
    sim.live(id)
    sim.day(8)
    // Before the review is answered too: the new week has already started.
    expect(sim.card(id)).toMatchObject({ needed: 1, restLeft: 6 })
    sim.review()
    expect(sim.card(id)).toMatchObject({ needed: 1, nextAmount: { activeDays: 1 } })
    sim.check(id, 8)
    sim.rest(id, 9, 10, 11, 12, 13, 14)
    sim.day(15)
    expect(sim.view().review!.items[0].weeks).toMatchObject([{ result: 'full', needed: 1 }])
  })

  it.each([['short', [1, 2, 3]], ['empty', []]] as const)('does so after a first week that was %s too', (result, days) => {
    const sim = new Sim()
    const id = sim.take('thanks')
    expect(sim.card(id)).toMatchObject({ needed: 7, nextAmount: { activeDays: 1 } })
    sim.check(id, ...days)
    sim.day(8)
    expect(sim.card(id).needed).toBe(1)
    sim.review()
    expect(sim.result(id, 1)).toBe(result)
    expect(sim.card(id).needed).toBe(1)
  })

  it('does so when it is taken again, but not when it was swapped away before it ran', () => {
    const sim = new Sim()
    const first = sim.take('thanks')
    sim.check(first, 1)
    sim.ok({ type: 'stopRun', runId: first })
    sim.day(8)
    expect(sim.card(sim.take('thanks')).needed).toBe(1)

    const other = new Sim()
    other.day(5, '08:00')
    const never = other.take('thanks')
    other.ok({ type: 'planCard', week: day(8), challengeId: 'lib:walk' })
    other.day(8)
    expect(other.card(never)).toBeUndefined()
    other.day(15)
    expect(other.card(other.take('thanks')).needed).toBe(7)
  })
})

describe('one tap (D35)', () => {
  it.each(['tap', 'atLeast', 'atMost', 'timer', 'write', 'person'] as const)('takes a %s check-in without anything', (checkType) => {
    const sim = new Sim()
    const standard = { text: '10', activeDays: 7 as const, target: 10, unit: 'minutes' }
    sim.ok({ type: 'saveOwn', challenge: own({ checkType, standard, light: standard }) })
    sim.take(sim.state.own[0].id)
    sim.ok({ type: 'checkIn', runId: sim.state.runs[0].id, date: day(1) })
  })
})

describe('deleting an own card', () => {
  it('keeps its weeks, good weeks and badges, with name and suit', () => {
    const sim = new Sim()
    sim.ok({ type: 'saveOwn', challenge: own({ suit: 'mind' }) })
    const challengeId = sim.state.own[0].id
    const id = sim.take(challengeId)
    sim.live(id)
    sim.day(8).review({ [id]: { next: 'finish' } })
    sim.day(15)
    const year = sim.year()
    sim.ok({ type: 'deleteOwn', id: challengeId })
    const { cells, details, badges } = year
    expect(sim.year()).toMatchObject({ cells, details, badges })
    expect(sim.year().challenges).toMatchObject([{ goodWeeks: 1, challenge: { title: 'Mine', suit: 'mind' } }])
    expect(engine.allChallenges(sim.state).map((c) => c.id)).not.toContain(challengeId)
    sim.no({ type: 'planCard', week: sim.view().newCardStartsOn, challengeId }, 'unknownChallenge')
    sim.no({ type: 'saveOwn', id: challengeId, challenge: own() }, 'unknownChallenge')
  })

  it('erases a card that was never taken', () => {
    const sim = new Sim()
    sim.ok({ type: 'saveOwn', challenge: own() })
    sim.ok({ type: 'deleteOwn', id: sim.state.own[0].id })
    expect(sim.state.own[0].deleted).toBe(true)
  })
})
