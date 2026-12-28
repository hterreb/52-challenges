import { describe, expect, it } from 'vitest'
import { Sim, at, day, fixtureLibrary, fixtureScreen } from './fixtures'
import { createEngine, holidayCost } from './index'

const noted = createEngine({
  library: fixtureLibrary.map((c) =>
    c.id === 'lib:read' ? { ...c, note: 'One active day a week after week 1' } : c.id === 'lib:meditate' ? { ...c, note: 'Suggest eight weeks' } : c,
  ),
  screenOwn: fixtureScreen,
})

/** The review item for the week that starts on day `from`, with every day done. */
function week(sim: Sim, runId: string, from = 1) {
  sim.day(from).live(runId)
  sim.day(from + 7)
  return item(sim)
}
const item = (sim: Sim) => noted.todayView(sim.state, sim.now).review!.items[0]

describe('library notes in the review', () => {
  it('offers gratitude once a week after a good week, and not after a short first one', () => {
    const sim = new Sim()
    const id = sim.take('read')
    expect(week(sim, id).weeklyOption).toEqual({ text: '20 minutes', activeDays: 1 })
    const short = new Sim()
    short.check(short.take('read'), 1, 2, 3)
    short.day(8)
    expect(item(short).weeklyOption).toBeUndefined()
  })

  it('says the eight weeks once, at the second good week', () => {
    const sim = new Sim()
    const id = sim.take('meditate')
    const said: boolean[] = []
    for (let n = 0; n < 3; n++) {
      said.push(week(sim, id, 1 + n * 7).suggestEightWeeks)
      sim.review()
    }
    expect(said).toEqual([false, true, false])
  })

  it('says them too when several weeks are answered together', () => {
    const sim = new Sim()
    const id = sim.take('meditate')
    for (const n of [0, 1]) week(sim, id, 1 + n * 7)
    expect(week(sim, id, 15).suggestEightWeeks).toBe(true)
  })

  it('leaves other challenges alone', () => {
    const sim = new Sim()
    const walk = week(sim, sim.take('walk'))
    expect(walk.weeklyOption).toBeUndefined()
    expect(walk.suggestEightWeeks).toBe(false)
  })
})

describe('comeback in the review (D48)', () => {
  const badges = (step: (sim: Sim, id: string) => void, card = 'walk') => {
    const sim = new Sim()
    step(sim, sim.take(card))
    return sim.view().review!.newBadges
  }

  it.each([
    ['a check-in the day after a missed one', (sim: Sim, id: string) => sim.check(id, 1, 3), 'walk', true],
    ['a rest day the day after a missed one', (sim: Sim, id: string) => sim.rest(id, 1, 3), 'gym', true],
    ['the first check-in on day 1', (sim: Sim, id: string) => sim.check(id, 1), 'walk', false],
    ['a missed day with nothing after it', (sim: Sim, id: string) => sim.check(id, 1, 2, 3), 'walk', false],
    ['a day filled in later, so that none is missed', (sim: Sim, id: string) => {
      sim.check(id, 1, 3)
      sim.ok({ type: 'checkIn', runId: id, date: day(2) })
    }, 'walk', false],
    ['a day after a covered one, which is not empty (D52)', (sim: Sim, id: string) => {
      sim.check(id, 1, 3)
      sim.ok(sim.cover(id, 2))
    }, 'walk', false],
    ['paused days are not missed', (sim: Sim, id: string) => {
      sim.check(id, 1)
      sim.day(2).ok({ type: 'startPause', kind: 'health', from: day(2), backOn: day(4) })
      sim.check(id, 4)
    }, 'walk', false],
    ['a missed day before a pause', (sim: Sim, id: string) => {
      sim.check(id, 1)
      sim.day(3).ok({ type: 'startPause', kind: 'health', from: day(3), backOn: day(5) })
      sim.check(id, 5)
    }, 'walk', true],
  ] as const)('%s', (_name, step, card, earned) => {
    expect(badges((sim, id) => {
      step(sim, id)
      sim.day(8)
    }, card).includes('comeback')).toBe(earned)
  })

  it('looks back over the week boundary', () => {
    expect(badges((sim, id) => {
      sim.check(id, 1, 2, 3, 4, 5, 6)
      sim.day(8).review()
      sim.check(id, 8)
      sim.day(15)
    })).toContain('comeback')
  })

  it('is named for the week it was earned in, and not later', () => {
    const sim = new Sim()
    const id = sim.take('walk')
    sim.check(id, 1, 3)
    sim.day(8)
    expect(sim.view().review!.newBadges).toContain('comeback')
    expect(sim.badges).toEqual([])
    sim.review()
    sim.day(15)
    expect(sim.view().review!.newBadges).not.toContain('comeback')
  })
})

describe('pauses for the boons sheet', () => {
  it('prices a started week as one boon', () => {
    expect([1, 7, 8, 14].map((n) => holidayCost(day(1), day(1 + n)))).toEqual([1, 1, 2, 2])
  })

  it('shows the planned pause, then the running one', () => {
    const sim = new Sim()
    sim.take('walk')
    sim.ok({ type: 'startPause', kind: 'health', from: day(3) })
    const view = () => noted.boonsView(sim.state, sim.now).pause
    expect(view()?.from).toBe(day(3))
    sim.now = at(day(4))
    expect(view()?.from).toBe(day(3))
    sim.ok({ type: 'endPause' })
    expect(view()).toBeUndefined()
  })
})
