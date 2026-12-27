import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { Sim, at, day, fixtureLibrary, fixtureScreen } from './fixtures'
import { createEngine, holidayCost } from './index'

const noted = createEngine({
  library: fixtureLibrary.map((c) =>
    c.id === 'lib:read' ? { ...c, note: 'One active day a week after week 1' } : c.id === 'lib:meditate' ? { ...c, note: 'Suggest eight weeks' } : c,
  ),
  screenOwn: fixtureScreen,
})

/** One week of `id`, checked on the first `days` days. Returns the review item. */
function week(sim: Sim, runId: string, days = 7) {
  const from = sim.week!.startedOn
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    sim.on(date)
    sim.ok({ type: 'checkIn', runId, date })
  }
  sim.on(addDays(from, 7))
  return noted.todayView(sim.state, sim.now).review!.items[0]!
}

describe('library notes in the review', () => {
  it('offers gratitude once a week after a good week, and not after a short first one', () => {
    const sim = new Sim()
    const id = sim.take('read')
    expect(week(sim, id).weeklyOption).toEqual({ text: '20 minutes', days: 1 })
    const short = new Sim()
    expect(week(short, short.take('read'), 3).weeklyOption).toBeUndefined()
  })

  it('says the eight weeks once, at the second good week', () => {
    const sim = new Sim()
    const id = sim.take('meditate')
    const said: boolean[] = []
    for (let n = 0; n < 3; n++) {
      said.push(week(sim, id).suggestEightWeeks)
      sim.review()
    }
    expect(said).toEqual([false, true, false])
  })

  it('leaves other challenges alone', () => {
    const sim = new Sim()
    const item = week(sim, sim.take('walk'))
    expect(item.weeklyOption).toBeUndefined()
    expect(item.suggestEightWeeks).toBe(false)
  })
})

describe('comeback in the review', () => {
  it('is named for the week it was earned in, and not later', () => {
    const sim = new Sim()
    const id = sim.take('walk')
    sim.check(id, 1, 3)
    sim.day(8)
    expect(sim.view().review!.newBadges).toContain('comeback')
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
