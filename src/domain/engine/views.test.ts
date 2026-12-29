import { describe, expect, it } from 'vitest'
import { firstMonday, weekNo, yearOf } from './dates'
import { at, day, engine, START, Sim } from './fixtures'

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

  it('gives each coming week its planned card, and says that the person chose it (D63)', () => {
    const sim = new Sim()
    sim.ok({ type: 'planCard', week: day(8), challengeId: 'lib:read' })
    expect(sim.year().cells[1]).toMatchObject({ week: day(8), state: 'open', challenge: { id: 'lib:read', suit: 'mind' }, chosen: true })
  })

  it('counts a week to the year of its Thursday (D63)', () => {
    expect(['2026-12-28', '2027-01-04', '2027-12-27', '2028-01-03'].map((id) => [yearOf(id), weekNo(id)])).toEqual([
      [2026, 53], [2027, 1], [2027, 52], [2028, 1],
    ])
    expect([2026, 2027, 2028].map(firstMonday)).toEqual(['2025-12-29', '2027-01-04', '2028-01-03'])
  })

  it('has 53 weeks in 2026, blank before the first one, and opens on the next year when none is left to plan (D63)', () => {
    const sim = new Sim({ today: '2026-12-16' })
    expect(sim.year()).toMatchObject({ year: 2026, years: [2026, 2027], position: 51, weeksLeft: 2 })
    expect(sim.year().cells).toHaveLength(53)
    expect(sim.year().cells.slice(49).map((c) => c.state)).toEqual(['before', 'before', 'open', 'open'])
    sim.on('2026-12-28')
    expect(sim.year()).toMatchObject({ year: 2027, position: undefined, weeksLeft: 52 })
    expect(sim.year(2026)).toMatchObject({ position: 53, weeksLeft: 0 })
  })

  it('marks a good week in the light version (D64)', () => {
    const sim = new Sim()
    const walk = sim.take('walk', { level: 'light' })
    sim.fullWeek(walk)
    expect(sim.year().cells[0]).toMatchObject({ state: 'full', light: true })
    sim.check(walk, 8)
    sim.day(15).review()
    expect(sim.year().cells[1]).toMatchObject({ state: 'short', light: false })
  })

  it('gives the suits of the other cards that ran, and the last good week of a card that is a habit now (D70)', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const read = sim.take('read')
    for (let i = 0; i < 5; i++) sim.fullWeek(walk, read)
    sim.live(walk, read)
    expect(sim.year().cells.some((c) => c.kept?.length)).toBe(false)
    sim.day(71).review({ [walk]: { next: 'keep', habitScore: 4 } })
    const { cells } = sim.year()
    expect(cells.slice(3, 11).map((c) => [c.challenge?.id, c.others])).toEqual([
      ['lib:walk', []], ...Array(6).fill(['lib:read', ['body']]), ['lib:read', []],
    ])
    expect(cells.flatMap((c, i) => (c.kept?.length ? [[i, c.kept]] : []))).toEqual([[9, [{ id: 'lib:walk', suit: 'body', title: 'Walk' }]]])
  })

  it('has a cell for each week of the year and fills it, whatever happened (D22)', () => {
    const sim = new Sim()
    expect(sim.year()).toMatchObject({ position: 1, year: 2027 })
    expect(sim.year().cells).toHaveLength(52)
    const walk = sim.take('walk')
    sim.fullWeek(walk)
    sim.check(walk, 8)
    sim.day(15).review()
    const card = { suit: 'body' }
    expect(sim.year().cells.slice(0, 4)).toMatchObject([
      { state: 'full', challenge: card }, { state: 'short', challenge: card }, { state: 'now', challenge: card }, { state: 'open' },
    ])
    expect(sim.year().position).toBe(3)
  })

  it('fills the weeks from the first Monday of the person, whatever happened in them', () => {
    const sim = new Sim({ today: day(3) })
    expect(states(sim, 3)).toEqual(['before', 'open', 'open'])
    // No card at all, then a card that nobody checks in.
    sim.day(15)
    expect(states(sim, 4)).toEqual(['before', 'empty', 'now', 'open'])
    sim.take('walk')
    sim.day(30)
    expect(states(sim, 6)).toEqual(['before', 'empty', 'empty', 'empty', 'now', 'open'])
    expect(sim.year().position).toBe(5)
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
    // The year shows the seven days of each card.
    const [paused] = sim.year().details[2]!.cards
    expect(paused!.pips).toHaveLength(7)
    expect(paused!.pips.slice(0, 2)).toEqual(['paused', 'paused'])
  })

  it('takes the card and result of the week’s newest card', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const read = sim.take('read')
    sim.fullWeek(read)
    expect(sim.year().cells[4]).toMatchObject({ state: 'full', challenge: { suit: 'mind' } })
    expect(sim.year().challenges.map((c) => c.runId)).toEqual([read, walk])
  })

  it('starts a new year in its first week', () => {
    const sim = new Sim()
    sim.take('walk')
    expect(sim.day(52 * 7).year(2027)).toMatchObject({ year: 2027, position: 52, weeksLeft: 0 })
    expect(sim.day(52 * 7 + 1).year()).toMatchObject({ year: 2028, position: 1 })
    sim.day(53 * 7 + 1)
    expect(sim.year()).toMatchObject({ year: 2028, position: 2 })
    expect(states(sim, 3)).toEqual(['empty', 'now', 'open'])
    expect(sim.year(2027).cells.every((c) => c.state === 'empty')).toBe(true)
    expect(sim.year(2029).cells.every((c) => c.state === 'open')).toBe(true)
    expect(sim.year(2035).year).toBe(2028)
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
      'Week 1. No alcohol. Every day. Monday today, opens at 20:00, Tuesday to come, Wednesday to come, Thursday to come, ' +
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
    expect(sim.year().cells[0]).toMatchObject({ state: 'paused', challenge: undefined })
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
