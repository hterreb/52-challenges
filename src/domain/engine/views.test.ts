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
    let week = 0
    for (const id of ['meat', 'read', 'outing']) {
      expect(sim.badges).not.toContain('allSuits')
      const runId = sim.take(id)
      sim.day(++week * 7 + 1).live(runId)
      sim.review({ [runId]: { next: 'finish' } })
    }
    expect(sim.badges).toContain('allSuits')
  })

  it('13, 26 and 52 closed weeks', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    const reviewed = new Map<number, string[]>()
    for (let week = 1; week <= 52; week++) {
      sim.check(walk, week * 7 - 6)
      sim.day(week * 7 + 1)
      if (week === 13) expect(sim.view().review!.newBadges).toEqual(['weeks13'])
      sim.review()
      reviewed.set(week, sim.badges.filter((b) => b.startsWith('weeks')))
    }
    expect(reviewed.get(12)).toEqual([])
    expect(reviewed.get(13)).toEqual(['weeks13'])
    expect(reviewed.get(26)).toEqual(['weeks13', 'weeks26'])
    expect(reviewed.get(52)).toEqual(['weeks13', 'weeks26', 'weeks52'])
  })

  it('does not count weeks away towards the 13', () => {
    const sim = new Sim()
    sim.take('walk')
    sim.day(20 * 7 + 1).review()
    expect(sim.badges).toEqual([])
  })
})

describe('the year view', () => {
  const states = (sim: Sim, n: number) => sim.year().cells.slice(0, n).map((c) => c.state)

  it('has 52 cells and fills one for each calendar week (D22)', () => {
    const sim = new Sim()
    expect(sim.year()).toMatchObject({ position: 1, year: 1 })
    expect(sim.year().cells).toHaveLength(52)
    const walk = sim.take('walk')
    sim.fullWeek(walk)
    sim.check(walk, 8)
    sim.day(15).review()
    expect(sim.year().cells.slice(0, 4)).toEqual([
      { state: 'full', suit: 'body' }, { state: 'short', suit: 'body' }, { state: 'now', suit: 'body' }, { state: 'open' },
    ])
    expect(sim.year().position).toBe(3)
  })

  it('counts weeks from the first Monday, whatever happened in them', () => {
    const sim = new Sim({ today: day(3) })
    expect(sim.year()).toMatchObject({ position: 1, details: [] })
    expect(states(sim, 2)).toEqual(['open', 'open'])
    // No card at all, then a card that nobody checks in.
    sim.day(15)
    expect(states(sim, 3)).toEqual(['empty', 'now', 'open'])
    sim.take('walk')
    sim.day(30)
    expect(states(sim, 5)).toEqual(['empty', 'empty', 'empty', 'now', 'open'])
    expect(sim.year().position).toBe(4)
  })

  it('shows an empty or paused week at once, and any other result only after the review (D48)', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.live(walk)
    sim.day(15).ok({ type: 'startPause', kind: 'health', from: day(15), backOn: day(17) })
    sim.day(22)
    expect(states(sim, 5)).toEqual(['review', 'empty', 'paused', 'now', 'open'])
    expect(sim.year().details.map((d) => d.cards[0].result)).toEqual([undefined, undefined, undefined, undefined])
    sim.review()
    expect(states(sim, 5)).toEqual(['full', 'empty', 'paused', 'now', 'open'])
    expect(sim.year().details[2]).toMatchObject({ from: day(15), pause: 'health', cards: [{ runId: walk, result: 'paused' }] })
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

  it('starts a new year after 52 weeks', () => {
    const sim = new Sim()
    sim.take('walk')
    expect(sim.day(52 * 7).year()).toMatchObject({ year: 1, position: 52 })
    expect(sim.day(52 * 7 + 1).year()).toMatchObject({ year: 2, position: 1 })
    sim.day(53 * 7 + 1)
    expect(sim.year()).toMatchObject({ year: 2, position: 2 })
    expect(states(sim, 3)).toEqual(['empty', 'now', 'open'])
    expect(sim.year(1).cells.every((c) => c.state === 'empty')).toBe(true)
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
    for (const id of ['walk', 'meat', 'read']) {
      sim.ok({ type: 'stopRun', runId: sim.take(id) })
      sim.day(8)
    }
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
    const rest = 'Tuesday to come, Wednesday to come, Thursday to come, Friday to come, Saturday to come, Sunday to come.'
    expect(sim.card(walk).label).toBe(`Week 1. Walk 20 minutes. Every day. Monday today, open, ${rest}`)
    sim.check(walk, 1)
    expect(sim.card(walk).label).toBe(`Week 1. Walk 20 minutes. Every day. Monday done, ${rest}`)
  })

  it('says when a go-without card opens, and leaves out “None”', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    expect(sim.day(1, '09:00').card(alcohol).label).toBe(
      'Week 1. No alcohol. Every day. Monday today, opens at 18:00, Tuesday to come, Wednesday to come, Thursday to come, ' +
        'Friday to come, Saturday to come, Sunday to come.',
    )
  })

  it('says how many days off are left, or rest days on a workout card (D50)', () => {
    const sim = new Sim()
    expect(sim.card(sim.take('gym')).label).toBe(
      'Week 1. gym 20 minutes. 4 workouts, 3 rest days. Monday today, open, Tuesday to come, Wednesday to come, Thursday to come, ' +
        'Friday to come, Saturday to come, Sunday to come.',
    )
    const other = new Sim()
    const make = other.take('outing')
    other.rest(make, 1, 2, 3, 4, 5)
    expect(other.card(make).label).toBe(
      'Week 1. outing 20 minutes. 1 active day, 6 days off. Monday day off, Tuesday day off, Wednesday day off, Thursday day off, ' +
        'Friday day off, Saturday to come, Sunday to come.',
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
    sim.day(8)
    sim.review()
    const [first, second] = sim.year().details
    expect(sim.year().details).toHaveLength(2)
    expect(first).toMatchObject({ from: START, cards: [{ runId: walk, count: 2, needed: 7, result: 'short' }] })
    expect(second.cards[0]).toMatchObject({ count: 0, result: undefined })
  })

  it('names the pause of a week without a card', () => {
    const sim = new Sim()
    sim.day(2).ok({ type: 'startPause', kind: 'health', from: day(2) })
    expect(sim.day(9).year().details[0]).toEqual({ from: day(1), pause: 'health', cards: [] })
    expect(sim.year().cells[0]).toEqual({ state: 'paused', suit: undefined })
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

describe('the week in the review (D50)', () => {
  it('keeps the seven days of each week it covers', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 3, 8)
    expect(sim.day(15).view().review!.items[0]!.weeks.map((w) => w.pips)).toEqual([
      ['done', 'missed', 'done', 'missed', 'missed', 'missed', 'missed'],
      ['done', 'missed', 'missed', 'missed', 'missed', 'missed', 'missed'],
    ])
  })
})
