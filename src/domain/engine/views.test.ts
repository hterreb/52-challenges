import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { at, day, engine, fixtureLibrary, START, Sim } from './fixtures'

describe('badges', () => {
  it('first full week, then one for each suit, in any weeks', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6, 7)
    expect(sim.view().review!.newBadges).toEqual(['firstFullWeek'])
    sim.review({ [walk]: { next: 'finish' } })
    expect(sim.badges).toEqual(['firstFullWeek'])
    for (const id of ['meat', 'read', 'outing']) {
      expect(sim.badges).not.toContain('allSuits')
      const runId = sim.take(id)
      sim.fullWeek(runId)
      sim.ok({ type: 'stopRun', runId })
    }
    expect(sim.badges).toContain('allSuits')
  })

  it('13, 26 and 52 reviewed weeks', () => {
    const sim = new Sim()
    sim.take('walk')
    const reviewed = new Map<number, string[]>()
    for (let week = 1; week <= 52; week++) {
      sim.on(addDays(sim.week!.startedOn, 7))
      if (week === 13) expect(sim.view().review!.newBadges).toEqual(['weeks13'])
      sim.review()
      reviewed.set(week, [...sim.badges])
    }
    expect(reviewed.get(12)).toEqual([])
    expect(reviewed.get(13)).toEqual(['weeks13'])
    expect(reviewed.get(26)).toEqual(['weeks13', 'weeks26'])
    expect(reviewed.get(52)).toEqual(['weeks13', 'weeks26', 'weeks52'])
  })

  it.each([
    ['after a missed day', [1, 3], true],
    ['with no miss', [1, 2], false],
  ])('comeback %s', (_name, days, earned) => {
    const sim = new Sim()
    sim.check(sim.take('walk'), ...days)
    expect(sim.badges.includes('comeback')).toBe(earned)
  })

  it('comeback after a covered miss', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(2, '13:00').ok(sim.cover(walk, 1))
    sim.check(walk, 2)
    expect(sim.badges).toContain('comeback')
  })

  it('no comeback for a free day of a four-day card, but one after a real miss', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.check(gym, 3)
    expect(sim.badges).not.toContain('comeback')
    sim.check(gym, 6) // Days 4 and 5 empty: day 5 put the goal out of reach.
    expect(sim.badges).toContain('comeback')
  })

  it('comeback looks past a pause and into the week before', () => {
    const paused = new Sim()
    const a = paused.take('walk')
    paused.day(2, '13:00').ok({ type: 'startPause', kind: 'health', from: day(2), backOn: day(5) })
    paused.check(a, 5)
    expect(paused.badges).toContain('comeback')

    const next = new Sim()
    const b = next.take('walk')
    next.day(8, '13:00')
    next.review()
    next.check(b, 8)
    expect(next.badges).toContain('comeback')
  })
})

describe('the year view', () => {
  it('has 52 cells and fills one for each week (D1)', () => {
    const sim = new Sim()
    expect(sim.year()).toMatchObject({ position: 1, year: 1 })
    expect(sim.year().cells).toEqual(Array(52).fill({ state: 'open' }))
    const walk = sim.take('walk')
    sim.fullWeek(walk)
    sim.on(addDays(sim.week!.startedOn, 7))
    sim.review()
    const view = sim.year()
    expect(view.cells).toHaveLength(52)
    expect(view.cells.slice(0, 4)).toEqual([
      { state: 'full', suit: 'body' }, { state: 'short', suit: 'body' }, { state: 'now', suit: 'body' }, { state: 'open' },
    ])
    expect(view.position).toBe(3)
  })

  it('fills one cell for each full seven days of a pause', () => {
    const sim = new Sim()
    sim.take('walk')
    sim.day(2).ok({ type: 'startPause', kind: 'health', from: day(2) })
    const paused = () => sim.year().cells.filter((c) => c.state === 'paused').length
    expect(sim.day(8).view().mode).toBe('paused')
    expect(paused()).toBe(0)
    sim.day(9)
    expect(paused()).toBe(1)
    sim.day(22)
    expect(paused()).toBe(2)
    sim.ok({ type: 'endPause' })
    expect(sim.year().cells.slice(0, 3).map((c) => c.state)).toEqual(['now', 'paused', 'paused'])
    expect(sim.year().position).toBe(1)
  })

  it('takes the colour and result of the week’s newest card', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const read = sim.take('read')
    sim.fullWeek(read)
    expect(sim.year().cells[4]).toEqual({ state: 'full', suit: 'mind' })
    expect(sim.year().challenges.map((c) => c.runId)).toEqual([read, walk])
  })

  it('turns to a second year after 52 cells', () => {
    const sim = new Sim()
    sim.take('walk')
    for (let week = 1; week <= 53; week++) {
      sim.on(addDays(sim.week!.startedOn, 7))
      sim.review()
    }
    expect(sim.year()).toMatchObject({ year: 2, position: 2 })
    expect(sim.year().cells[0].state).toBe('short')
    expect(sim.year().cells[1].state).toBe('now')
    expect(sim.year(1).cells.every((c) => c.state === 'short')).toBe(true)
    expect(sim.year(9).cells.every((c) => c.state === 'open')).toBe(true)
  })
})

describe('suggestions', () => {
  const next = (sim: Sim, skip?: string[]) => engine.suggest(sim.state, sim.now, skip)

  const all = (sim: Sim) => {
    const skip: string[] = []
    for (let i = 0; i < fixtureLibrary.length; i++) {
      const c = next(sim, skip)
      if (!c || skip.includes(c.id)) break
      skip.push(c.id)
    }
    return skip
  }

  it('never offers a safety check first, however often you swap', () => {
    const sim = new Sim()
    const offered = all(sim)
    expect(offered.length).toBe(fixtureLibrary.filter((c) => !c.safety).length)
    for (const id of offered) expect(fixtureLibrary.find((c) => c.id === id)!.safety).toBeUndefined()
  })

  it('offers checked cards from the second card on', () => {
    const sim = new Sim()
    sim.ok({ type: 'stopRun', runId: sim.take('walk') })
    expect(all(sim)).toContain('lib:alcohol')
  })

  it('starts again from the top when everything was swapped away', () => {
    const sim = new Sim()
    const offered = all(sim)
    expect(next(sim, offered)!.id).toBe(offered[0])
    expect(next(sim, [...offered, offered[0]])!.id).toBe(offered[1])
  })

  it('gives the same order in one week and a new one later', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const first = all(sim)
    expect(all(sim)).toEqual(first)
    sim.fullWeek(walk)
    expect(all(sim)).not.toEqual(first)
  })

  it('offers the least used suit first', () => {
    const sim = new Sim()
    for (const id of ['walk', 'meat', 'read']) sim.ok({ type: 'stopRun', runId: sim.take(id) })
    expect(next(sim)!.suit).toBe('people')
  })

  it('skips hidden topics, hidden cards, and cards from the last 12 weeks', () => {
    const sim = new Sim()
    sim.ok({ type: 'stopRun', runId: sim.take('walk') })
    sim.ok({ type: 'hideChallenge', challengeId: 'lib:read' })
    sim.ok({ type: 'updateSettings', patch: { hiddenTopics: ['food'] } })
    const offered = all(sim)
    for (const id of ['lib:walk', 'lib:read', 'lib:veg', 'lib:meat', 'lib:fast']) expect(offered).not.toContain(id)
    expect(offered).toContain('lib:stretch')
    sim.on(addDays(START, 83))
    expect(all(sim)).not.toContain('lib:walk')
    sim.on(addDays(START, 84))
    expect(all(sim)).toContain('lib:walk')
  })

  it('offers nothing when no card can be added', () => {
    const sim = new Sim()
    sim.take('walk')
    expect(next(sim)).toBeUndefined()
    expect(next(new Sim(false))).toBeUndefined()
  })
})

describe('card labels for screen readers', () => {
  it('reads as one sentence', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    expect(sim.card(walk).label).toBe('Week 1. Walk 20 minutes. 0 of 7 days done. Today is open.')
    sim.check(walk, 1)
    expect(sim.card(walk).label).toBe('Week 1. Walk 20 minutes. 1 of 7 days done. Today is done.')
  })

  it('says when a go-without card opens, and leaves out “None”', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    expect(sim.day(1, '09:00').card(alcohol).label).toBe(
      'Week 1. No alcohol. 0 of 7 days done. Today opens at 18:00.',
    )
  })
})

describe('people and outings', () => {
  it('saves, edits and deletes with a tombstone', () => {
    const sim = new Sim()
    sim.ok({ type: 'savePerson', person: { name: ' Sam ', kind: 'friend' } })
    const id = sim.state.people[0].id
    sim.ok({ type: 'savePerson', id, person: { name: 'Sam B', kind: 'relative', phone: '0' } })
    expect(sim.state.people).toMatchObject([{ id, name: 'Sam B', kind: 'relative' }])
    sim.ok({ type: 'deletePerson', id })
    expect(sim.state.people).toMatchObject([{ id, deleted: true }])
    sim.no({ type: 'deletePerson', id }, 'invalidInput')
    sim.no({ type: 'savePerson', id, person: { name: 'Sam', kind: 'friend' } }, 'invalidInput')
    sim.no({ type: 'savePerson', person: { name: '  ', kind: 'friend' } }, 'invalidInput')

    sim.ok({ type: 'saveOuting', outing: { what: 'Cinema', date: day(3), time: '19:00' } })
    const outing = sim.state.outings[0].id
    sim.ok({ type: 'deleteOuting', id: outing })
    expect(sim.state.outings[0].deleted).toBe(true)
    sim.no({ type: 'saveOuting', outing: { what: '', date: day(3) } }, 'invalidInput')
    sim.no({ type: 'saveOuting', outing: { what: 'x', date: 'soon' } }, 'invalidDates')
    sim.no({ type: 'saveOuting', outing: { what: 'x', date: day(3), time: 'noon' } }, 'invalidInput')
  })

  it('refuses bad settings', () => {
    const sim = new Sim()
    sim.no({ type: 'updateSettings', patch: { eveningTime: '6pm' } }, 'invalidInput')
    sim.no({ type: 'updateSettings', patch: { country: '' } }, 'invalidInput')
    expect(engine.todayView(sim.state, at(START)).mode).toBe('choose')
  })
})

describe('what a filled week of the year holds', () => {
  it('names each card with its days, and only closed weeks have a result', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2)
    sim.on(addDays(sim.week!.startedOn, 7))
    sim.review()
    const [first, second] = sim.year().details
    expect(sim.year().details).toHaveLength(2)
    expect(first).toMatchObject({ from: START, cards: [{ runId: walk, count: 2, needed: 7, result: 'short' }] })
    expect(second.cards[0]).toMatchObject({ count: 0, result: undefined })
  })

  it('marks the cell of a pause', () => {
    const sim = new Sim()
    sim.take('walk')
    sim.day(2).ok({ type: 'startPause', kind: 'health', from: day(2) })
    sim.day(9)
    expect(sim.year().details[1]).toEqual({ from: day(2), pause: 'health', cards: [] })
  })
})

describe('what Today and the card details need', () => {
  it('says whether a card has joined and whether light would change this week', () => {
    const s = new Sim()
    const id = s.take('walk')
    expect(s.card(id)).toMatchObject({ joined: true, lightNow: true, nextLevel: 'standard' })
    s.ok({ type: 'changeLevel', runId: id, level: 'light' })
    expect(s.card(id)).toMatchObject({ lightNow: false, nextLevel: 'light', nextAmount: { text: '10 minutes' } })
    s.ok({ type: 'changeLevel', runId: id, level: 'standard' })
    // Back to standard waits for the next week.
    expect(s.card(id)).toMatchObject({ level: 'light', nextLevel: 'standard', nextAmount: { text: '20 minutes' } })
  })

  it('keeps the words and names of a run, newest first', () => {
    const s = new Sim()
    const id = s.take('walk')
    s.ok({ type: 'checkIn', runId: id, date: day(1), text: 'first' })
    s.day(2).ok({ type: 'checkIn', runId: id, date: day(2), person: 'Sam' })
    s.day(3).ok({ type: 'checkIn', runId: id, date: day(3) })
    expect(s.card(id).journal).toEqual([
      { date: day(2), person: 'Sam', text: undefined },
      { date: day(1), text: 'first', person: undefined },
    ])
  })
})
