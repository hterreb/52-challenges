/** A boon swaps a running card in the middle of a week (D62). */
import { describe, expect, it } from 'vitest'
import { mergeStates } from '../../store/merge'
import type { BoonEntry, Command, Run } from '../types'
import { day, engine, fixtureLibrary, fixtureScreen, Sim } from './fixtures'
import { read } from './model'

const swap = (runId: string, id: string, more: object = {}): Command => ({ type: 'swapCard', runId, challengeId: `lib:${id}`, ...more })
const runOf = (id: string, n = 1) => `run:${day(n)}:lib:${id}`

/** Monday and Tuesday done with this card. Now it is Wednesday. */
function onWednesday(id = 'walk') {
  const sim = new Sim()
  const old = sim.take(id)
  sim.check(old, 1, 2)
  sim.day(3)
  return { sim, old }
}

describe('swapping a card for a boon (D62)', () => {
  it('keeps the days so far, and the new card takes the days from today on', () => {
    const { sim, old } = onWednesday()
    expect(sim.card(old)).toMatchObject({ canSwap: false, canSwapForBoon: true })
    sim.ok(swap(old, 'read'))
    expect(sim.boons).toBe(0)
    expect(sim.view().cards.map((c) => c.runId)).toEqual([runOf('read')])
    expect(sim.card(runOf('read'))).toMatchObject({
      count: 2, canCheckIn: true, pips: ['done', 'done', 'today', 'open', 'open', 'open', 'open'],
    })
    // The days of the old card stay as they are.
    expect(sim.card(runOf('read')).pastDays).toEqual([])
    sim.no({ type: 'undoCheckIn', runId: old, date: day(1) }, 'dayNotOpen')
  })

  it('makes a good week without a boon, and goes on as usual', () => {
    const { sim, old } = onWednesday()
    sim.ok(swap(old, 'read'))
    sim.check(runOf('read'), 3, 4, 5, 6, 7)
    sim.day(8)
    const { items } = sim.view().review!
    expect(items.map((i) => i.card.runId)).toEqual([runOf('read')])
    expect(items[0]).toMatchObject({ goodWeeksAfter: 1, weeks: [{ result: 'covered', earnsBoon: false }] })
    sim.review()
    expect(sim.boons).toBe(0)
    sim.live(runOf('read'))
    sim.day(15).review()
    expect(sim.boons).toBe(1)
  })

  it('leaves today with the old card if it is checked in already', () => {
    const { sim, old } = onWednesday()
    sim.check(old, 3)
    sim.ok(swap(old, 'read'))
    expect(sim.card(runOf('read'))).toMatchObject({ count: 3, doneToday: true, canCheckIn: false, canUndo: false })
    sim.day(4)
    expect(sim.card(runOf('read'))).toMatchObject({ canCheckIn: true })
  })

  it('asks for no more active days than the days off so far leave', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.rest(gym, 1, 2)
    sim.day(3).ok(swap(gym, 'read'))
    expect(sim.card(runOf('read'))).toMatchObject({ needed: 5, restLeft: 0 })
    sim.check(runOf('read'), 3, 4, 5, 6, 7)
    sim.day(8)
    expect(sim.view().review!.items[0].weeks[0]).toMatchObject({ result: 'covered' })
    sim.review()
    expect(sim.card(runOf('read'))).toMatchObject({ needed: 7 })
  })

  it('works for a card that has run for weeks, and keeps those weeks', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.fullWeek(walk)
    sim.ok(swap(walk, 'read'))
    expect(sim.result(walk, 1)).toBe('full')
    expect(sim.view().cards.map((c) => c.runId)).toEqual([runOf('read', 8)])
    expect(sim.year().challenges.map((c) => [c.challenge.id, c.goodWeeks])).toEqual([['lib:read', 0], ['lib:walk', 1]])
  })

  it('happens once a week, and leaves the free swap alone', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.no(swap(walk, 'read'), 'weekStarted')
    sim.check(walk, 1)
    sim.day(2).ok(swap(walk, 'read'))
    sim.state = engine.apply(sim.state, [{ table: 'boons', record: { id: 'earned:x', kind: 'earned', amount: 1, date: day(1), updatedAt: 0 } as BoonEntry }])
    expect(sim.card(runOf('read'))).toMatchObject({ canSwap: false, canSwapForBoon: false })
    sim.no(swap(runOf('read'), 'stretch'), 'weekStarted')
    sim.no({ type: 'swapWeek', week: day(1) }, 'weekStarted')
    sim.no({ type: 'planCard', week: day(1), challengeId: 'lib:stretch' }, 'weekStarted')
  })

  it('needs a boon, a day that is left, and no pause', () => {
    const { sim, old } = onWednesday()
    const poor = new Sim({ boons: 0 })
    const walk = poor.take('walk')
    poor.check(walk, 1)
    poor.no(swap(walk, 'read'), 'noBoons')
    expect(poor.card(walk).canSwapForBoon).toBe(false)
    sim.check(old, 3, 4, 5, 6, 7)
    sim.no(swap(old, 'read'), 'weekStarted')
    const { sim: away, old: paused } = onWednesday()
    away.ok({ type: 'startPause', kind: 'health', from: day(3) })
    away.no(swap(paused, 'read'), 'paused')
  })

  it('asks the safety check before the boon is spent (D24)', () => {
    const { sim, old } = onWednesday()
    sim.no(swap(old, 'alcohol'), 'needsSafetyCheck')
    sim.no(swap(old, 'read', { level: 'own', ownAmount: { text: 'one beer book' } }), 'needsSafetyCheck')
    sim.ok(swap(old, 'alcohol', { cleared: true }))
    expect(sim.card(runOf('alcohol'))).toMatchObject({ waitsForSafety: false, canCheckIn: true })
    expect(sim.view().askSafety).toEqual([])
  })

  it('keeps the rules for cards that run side by side', () => {
    const { sim, old } = onWednesday()
    sim.no(swap(old, 'walk'), 'alreadyRunning')
    sim.no(swap(old, 'nope'), 'unknownChallenge')
    sim.no(swap('nope', 'read'), 'unknownRun')
    const two = new Sim()
    const [gym, veg, walk] = [two.take('gym'), two.take('veg'), two.take('walk')]
    two.check(walk, 1)
    two.no(swap(walk, 'fast', { cleared: true }), 'fastAndWorkout')
    two.no(swap(walk, 'meat'), 'oneFoodCard')
    two.ok(swap(walk, 'read'))
    expect(two.view().cards.map((c) => c.runId).sort()).toEqual([gym, runOf('read'), veg].sort())
  })

  it('never counts towards the 28 smoke-free days (D31)', () => {
    const { sim, old } = onWednesday()
    sim.ok(swap(old, 'smoke', { cleared: true }))
    const smoke = runOf('smoke')
    sim.check(smoke, 3, 4, 5, 6, 7)
    sim.day(8).review()
    const smokeFree = () => sim.view().review!.items[0].smokeFree
    for (const monday of [15, 22, 29]) {
      sim.live(smoke)
      sim.day(monday)
      expect(smokeFree(), `day ${monday}`).toBe(false)
      sim.review()
    }
    sim.live(smoke)
    sim.day(36)
    expect(smokeFree()).toBe(true)
  })

  it('stays one swap when two phones meet', () => {
    const { sim, old } = onWednesday()
    const start = sim.state
    sim.ok(swap(old, 'read'))
    const first = sim.state
    // The other phone did not know of it, and changed the old card later.
    sim.state = start
    sim.day(4).ok({ type: 'changeCue', runId: old, cue: { text: 'After lunch' } })
    sim.check(old, 4)
    sim.state = mergeStates(first, sim.state)
    expect(sim.view().cards.map((c) => c.runId)).toEqual([runOf('read')])
    expect(sim.card(runOf('read')).pips.slice(0, 4)).toEqual(['done', 'done', 'missed', 'done'])
    // Both phones swapped: one of the two new cards stays.
    sim.state = start
    sim.day(3).ok(swap(old, 'stretch'))
    sim.state = mergeStates(first, sim.state)
    expect(sim.view().cards).toHaveLength(1)
    expect(sim.boons).toBe(0)
  })

  it('keeps the days before the second swap if two phones swap the same card in different weeks', () => {
    const { sim, old } = onWednesday()
    const start = sim.state
    sim.ok(swap(old, 'read'))
    const first = sim.state
    // The other phone went on with the old card, and swapped it a week later.
    sim.state = start
    sim.check(old, 3, 4, 5, 6, 7)
    sim.day(8).review()
    sim.check(old, 8, 9)
    sim.day(10).ok(swap(old, 'stretch'))
    const state = mergeStates(first, sim.state)
    const m = read(state, fixtureLibrary, fixtureScreen, sim.now)
    const row = m.rowOn(runOf('stretch', 8), day(8))
    expect(row && m.progress(row).days.slice(0, 2)).toEqual(['done', 'done'])
  })

  it('reads a run that says it took over from itself', () => {
    const { sim, old } = onWednesday()
    const run = sim.state.runs.find((r) => r.id === old)!
    const state = engine.apply(sim.state, [{ table: 'runs', record: { ...run, takesOver: old } as Run }])
    expect(() => read(state, fixtureLibrary, fixtureScreen, sim.now)).not.toThrow()
    expect(() => engine.todayView(state, sim.now)).not.toThrow()
  })
})
