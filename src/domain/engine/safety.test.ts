import { afterEach, describe, expect, it, vi } from 'vitest'
import { mergeStates } from '../../store/merge'
import { parseState } from '../../store/validate'
import type { Command } from '../types'
import { day, Sim } from './fixtures'

const health = (from: number, backOn?: number) =>
  ({ type: 'startPause', kind: 'health', from: day(from), backOn: backOn ? day(backOn) : undefined }) as const
const answer = (runId: string, suitable = true) => ({ type: 'answerSafety', runId, suitable }) as const
const asked = (sim: Sim) => sim.view().askSafety.map((a) => a.runId)

/** A card taken on day 1, checked in that day, then paused on days 2 and 3. It is now day 4. */
const paused = (id: string) => {
  const sim = new Sim()
  const run = sim.take(id)
  sim.check(run, 1)
  sim.day(2).ok(health(2, 4))
  sim.day(4)
  return { sim, run }
}

const copy = (sim: Sim) => Object.assign(new Sim(false), { state: structuredClone(sim.state), now: sim.now })

afterEach(() => void vi.useRealTimers())

describe('the safety check after a pause (D32)', () => {
  it('is asked once the pause is over, however short, and not before', () => {
    const sim = new Sim()
    const fast = sim.take('fast')
    sim.day(2).ok(health(2, 3))
    expect(asked(sim)).toEqual([])
    sim.no(answer(fast), 'paused')
    sim.day(3)
    expect(sim.view().askSafety).toMatchObject([{ runId: fast, challenge: { id: 'lib:fast' }, kinds: ['fasting'] }])
  })

  it('blocks check-ins, rest days and boons for days after the pause, not for the days before', () => {
    const sim = new Sim()
    const fast = sim.take('fast')
    sim.day(2).ok(health(2, 4))
    sim.day(5)
    expect(sim.card(fast)).toMatchObject({
      waitsForSafety: true, canCheckIn: false, canRest: false, label: expect.stringContaining('safety question'),
    })
    expect(sim.card(fast).pastDays.map((d) => d.date)).toEqual([day(1)])
    for (const date of [day(4), day(5)]) {
      sim.no({ type: 'checkIn', runId: fast, date }, 'needsSafetyCheck')
      sim.no({ type: 'checkIn', runId: fast, date, rest: true }, 'needsSafetyCheck')
    }
    sim.no(sim.cover(fast, 4), 'needsSafetyCheck')
    sim.ok({ type: 'checkIn', runId: fast, date: day(1) })
    sim.ok(answer(fast))
    expect(asked(sim)).toEqual([])
    expect(sim.card(fast)).toMatchObject({ waitsForSafety: false, canCheckIn: true })
    sim.ok({ type: 'checkIn', runId: fast, date: day(4) })
    sim.no(answer(fast), 'alreadyDone')
  })

  it('keeps only that the run is cleared for this pause', () => {
    const { sim, run } = paused('alcohol')
    sim.ok(answer(run))
    const [pause] = sim.state.pauses
    expect(sim.state.clearances).toEqual([{ id: `${run}:${pause.id}`, runId: run, pauseId: pause.id, updatedAt: sim.now.getTime() }])
  })

  it('stops the card and hides the challenge when it is not suitable, and the next card waits for Monday', () => {
    const { sim, run } = paused('fast')
    sim.ok(answer(run, false))
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [], askSafety: [], newCardStartsOn: day(8) })
    expect(sim.state.settings.hiddenChallenges).toEqual(['lib:fast'])
    expect(sim.state.clearances).toEqual([])
    expect(sim.asked('fast')).toBe('notAllowed')
    // The week stays in the year (D29).
    expect(sim.year().details[0].cards).toMatchObject([{ runId: run, count: 1 }])
  })

  it.each(['walk', 'veg'])('asks nothing of a card without a check: %s', (id) => {
    const { sim, run } = paused(id)
    expect(asked(sim)).toEqual([])
    sim.ok({ type: 'checkIn', runId: run, date: day(4) })
    sim.no(answer(run), 'alreadyDone')
  })

  it('asks for a check that only an own amount brought in (D8)', () => {
    const sim = new Sim()
    const ownAmount = { text: 'no beer', activeDays: 7 } as const
    sim.take('walk', { level: 'own', ownAmount })
    sim.day(2).ok(health(2, 4))
    expect(sim.day(4).view().askSafety).toMatchObject([{ kinds: ['alcohol'] }])
  })

  it('only advises for a workout: asked again, but check-ins go on (D24)', () => {
    const { sim, run } = paused('gym')
    expect(asked(sim)).toEqual([run])
    expect(sim.card(run)).toMatchObject({ waitsForSafety: false, canCheckIn: true })
    sim.ok({ type: 'checkIn', runId: run, date: day(4) })
    sim.ok(answer(run))
    expect(asked(sim)).toEqual([])
  })

  it('asks nothing after a pause that never touched a running card', () => {
    const sim = new Sim()
    // Over before the card was taken.
    sim.ok(health(1, 3))
    sim.day(3)
    const fast = sim.take('fast')
    expect(asked(sim.day(9))).toEqual([])
    // Cancelled before it began, and ended on its first day.
    sim.ok(health(10, 12))
    sim.ok({ type: 'endPause' })
    sim.ok(health(9))
    sim.ok({ type: 'endPause' })
    expect(asked(sim.day(12))).toEqual([])
    sim.ok({ type: 'checkIn', runId: fast, date: day(12) })
    // Over before a waiting card starts.
    const waiting = new Sim()
    waiting.day(2)
    waiting.take('alcohol')
    waiting.ok(health(3, 5))
    expect(asked(waiting.day(8))).toEqual([])
  })

  it('asks once after two pauses in a row, after the last', () => {
    const { sim, run } = paused('fast')
    sim.ok(health(4, 6))
    expect(asked(sim)).toEqual([])
    sim.day(6)
    expect(asked(sim)).toEqual([run])
    sim.ok(answer(run))
    expect(asked(sim)).toEqual([])
    sim.ok({ type: 'checkIn', runId: run, date: day(6) })
  })

  it('keeps the days between two unanswered pauses closed, and asks again after a later one', () => {
    const { sim, run } = paused('fast')
    sim.day(5).ok(health(6, 7))
    sim.day(7)
    sim.no({ type: 'checkIn', runId: run, date: day(5) }, 'needsSafetyCheck')
    sim.ok(answer(run))
    sim.ok({ type: 'checkIn', runId: run, date: day(5) })
    sim.ok(health(8, 9))
    expect(asked(sim.day(9))).toEqual([run])
  })

  it('still asks after a restore from a backup, unless it was answered', () => {
    const { sim, run } = paused('fast')
    // The check of a file takes no time stamp from the future.
    vi.useFakeTimers({ toFake: ['Date'], now: sim.now })
    const restore = () => Object.assign(copy(sim), { state: parseState(JSON.parse(JSON.stringify(sim.state)))! })
    expect(asked(restore())).toEqual([run])
    sim.ok(answer(run))
    expect(asked(restore())).toEqual([])
  })

  it('is not asked on a second device that gets the answer', () => {
    const { sim, run } = paused('fast')
    const other = copy(sim)
    sim.ok(answer(run))
    // The other phone changes the card later, without the answer.
    other.on(day(5)).ok({ type: 'changeCue', runId: run, cue: { text: 'After dinner' } })
    expect(asked(other)).toEqual([run])
    other.state = mergeStates(other.state, sim.state)
    expect(asked(other)).toEqual([])
  })
})

describe('the review while a safety answer is missing', () => {
  /** A pause in week 1 and no answer, now the Monday of week 2. */
  const monday = (id: string) => {
    const { sim, run } = paused(id)
    sim.day(8)
    return { sim, run }
  }
  const close: Command = { type: 'reviewWeek', weeks: [day(1)], decisions: [] }

  it.each([true, false])('waits, and comes once answered (suitable: %s)', (suitable) => {
    const { sim, run } = monday('fast')
    expect(sim.view().review).toBeUndefined()
    expect(asked(sim)).toEqual([run])
    sim.no(close, 'needsSafetyCheck')
    sim.ok(answer(run, suitable))
    expect(sim.view().review!.weeks).toEqual([day(1)])
    sim.review()
  })

  it('does not wait for a workout check, which only advises', () => {
    const { sim, run } = monday('gym')
    expect(asked(sim)).toEqual([run])
    expect(sim.view().review!.weeks).toEqual([day(1)])
  })

  it('does not wait during another pause, when nothing is asked', () => {
    const { sim } = paused('fast')
    sim.day(7).ok(health(8, 10))
    expect(sim.day(8).view().review!.weeks).toEqual([day(1)])
  })

  it('does not wait when no blocked day is empty', () => {
    const sim = new Sim()
    sim.take('fast')
    sim.day(5).ok(health(5, 8))
    expect(sim.day(8).view().review!.weeks).toEqual([day(1)])
  })
})

describe('a kept habit with a safety check', () => {
  /** A fast kept after its tenth good week. */
  const kept = () => {
    const sim = new Sim()
    const fast = sim.take('fast')
    for (let i = 0; i < 9; i++) sim.fullWeek(fast)
    sim.live(fast)
    sim.day(71)
    sim.review({ [fast]: { next: 'keep', habitScore: 4 } })
    return { sim, fast }
  }

  it('is asked with its next weekly check, and blocks nothing', () => {
    const { sim, fast } = kept()
    sim.ok(health(72, 73))
    expect(sim.day(73).view()).toMatchObject({ askSafety: [], keptDue: [] })
    sim.day(78)
    expect(sim.view().keptDue).toHaveLength(1)
    expect(asked(sim)).toEqual([fast])
    sim.ok({ type: 'keptCheck', runId: fast, stillDoing: true })
    // Still open: the weekly check does not wait for it, and does not answer it.
    expect(asked(sim)).toEqual([fast])
    sim.ok(answer(fast))
    expect(asked(sim)).toEqual([])
  })

  it('stops being kept when it is not suitable', () => {
    const { sim, fast } = kept()
    sim.ok(health(72, 73))
    sim.day(78).ok(answer(fast, false))
    expect(sim.view()).toMatchObject({ keptDue: [], askSafety: [] })
    expect(sim.state.settings.hiddenChallenges).toEqual(['lib:fast'])
  })
})

describe('the light version after a pause (D33)', () => {
  const light = (runId: string) => ({ type: 'changeLevel', runId, level: 'light' }) as const
  const row = (sim: Sim, monday: number) => sim.state.runWeeks.find((r) => r.weekId === day(monday) && !r.deleted)!

  it('costs this week’s boon once something is checked in', () => {
    const { sim, run } = paused('walk')
    expect(sim.view().suggestLightAfterPause).toBe(true)
    expect(sim.card(run)).toMatchObject({ lightNow: true, lightCostsBoon: true })
    sim.ok(light(run))
    expect(row(sim, 1)).toMatchObject({ level: 'light', switchedToLight: true })
  })

  it('costs it for a pause that ended inside the week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.ok(health(1, 3))
    expect(sim.day(3).card(walk).lightCostsBoon).toBe(true)
  })

  it.each([5, 8])('costs nothing for a pause back on day %i, over by Monday, with nothing checked in (D52)', (backOn) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    sim.day(2).ok(health(2, backOn))
    sim.day(9)
    expect(sim.view().suggestLightAfterPause).toBe(true)
    expect(sim.card(walk)).toMatchObject({ lightNow: true, lightCostsBoon: false })
    sim.ok(light(walk))
    expect(row(sim, 8)).toMatchObject({ level: 'light' })
    expect(row(sim, 8).switchedToLight).toBeUndefined()
  })

  it('costs it without a pause', () => {
    const sim = new Sim()
    expect(sim.card(sim.take('walk')).lightCostsBoon).toBe(true)
  })
})

describe('the alcohol warning after a pause (D19, D32)', () => {
  it('shows on the three days after the pause, even late in the week', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    sim.day(5).ok(health(5, 6))
    const shown = [4, 6, 7].map((n) => sim.day(n).card(alcohol).showSafetyReminder)
    expect(shown).toEqual([false, true, true])
    sim.day(12).ok(health(12, 13))
    expect([13, 14].map((n) => sim.day(n).card(alcohol).showSafetyReminder)).toEqual([true, true])
    // Day 3 after that pause is Monday of the next week, and days 1 to 3 go on as ever.
    expect([15, 17, 18].map((n) => sim.on(day(n)).card(alcohol).showSafetyReminder)).toEqual([true, true, false])
  })
})
