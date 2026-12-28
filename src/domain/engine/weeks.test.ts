import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { at, day, engine, Sim } from './fixtures'

const DONE = (runId: string, n: number) => ({ type: 'checkIn' as const, runId, date: day(n) })
const REST = (runId: string, n: number) => ({ ...DONE(runId, n), rest: true })
const UNDO = (runId: string, n: number) => ({ type: 'undoCheckIn' as const, runId, date: day(n) })
const keepGoing = (runId: string) => ({ runId, next: 'keepGoing' as const })

describe('set-up', () => {
  it('starts empty and asks for set-up', () => {
    const sim = new Sim(false)
    expect(sim.view()).toMatchObject({ mode: 'setup', weekIndex: 0, next: undefined })
    expect(sim.state.settings).toMatchObject({ adult: false, eveningTime: '20:00', updatedAt: 0 })
    expect(sim.asked('walk')).toBe('notSetUp')
  })

  it('starts without a boon (D62), and happens once', () => {
    const sim = new Sim({ boons: 0 })
    expect(sim.boons).toBe(0)
    expect(sim.view().mode).toBe('choose')
    sim.no({ type: 'completeSetup', hiddenTopics: [], country: 'GB' }, 'notAllowed')
  })

  it.each([
    ['no country', { country: ' ', hiddenTopics: [] }],
    ['an unknown topic', { country: 'GB', hiddenTopics: ['weight' as 'food'] }],
  ])('refuses %s', (_name, input) => {
    new Sim(false).no({ type: 'completeSetup', ...input }, 'invalidInput')
  })

  it('refuses commands it does not know and a clock that is not a time', () => {
    const sim = new Sim()
    sim.no({ type: 'nonsense' } as never, 'invalidInput')
    expect(engine.reduce(sim.state, { type: 'endPause' }, new Date('nope'))).toEqual({ ok: false, reason: 'invalidInput' })
  })

  it.each([
    ['a Monday', 1, 1],
    ['a Tuesday', 2, 8],
    ['a Sunday', 7, 8],
  ])('starts the first week on the first Monday from then on: set up on %s (D22)', (_name, today, first) => {
    const sim = new Sim({ today: day(today) })
    const walk = sim.take('walk')
    expect(walk).toContain(day(first))
    expect(sim.view().mode).toBe(today === 1 ? 'running' : 'waiting')
    expect(sim.day(first).view()).toMatchObject({ mode: 'running', weekIndex: 1, dayOfWeek: 1 })
    expect(sim.card(walk).canCheckIn).toBe(true)
  })

  it('waits for the first Monday', () => {
    const sim = new Sim({ today: day(4) })
    const walk = sim.take('walk')
    expect(sim.view()).toMatchObject({ mode: 'waiting', startsOn: day(8), weekIndex: 0, dayOfWeek: 4 })
    expect(sim.card(walk)).toMatchObject({ canCheckIn: false, canRest: false, joined: false, count: 0, pips: Array(7).fill('open') })
    // It is no running card before its Monday.
    sim.no(DONE(walk, 4), 'unknownRun')
  })
})

describe('calendar weeks (D22)', () => {
  const zone = process.env.TZ
  beforeAll(() => {
    process.env.TZ = 'Europe/London'
    expect(at('2027-07-01').getTimezoneOffset()).not.toBe(at('2027-01-01').getTimezoneOffset())
  })
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it.each([
    ['a year end', '2027-12-27', '2028-01-02', '2028-01-03'],
    ['a leap day', '2028-02-28', '2028-03-05', '2028-03-06'],
    ['the spring clock change', '2027-03-22', '2027-03-28', '2027-03-29'],
    ['the autumn clock change', '2027-10-25', '2027-10-31', '2027-11-01'],
  ])('runs from Monday 00:00 to Sunday across %s', (_name, monday, sunday, next) => {
    const sim = new Sim({ today: monday })
    sim.take('walk')
    expect(sim.on(monday, '00:05').view()).toMatchObject({ mode: 'running', weekIndex: 1, dayOfWeek: 1 })
    expect(sim.on(sunday, '23:55').view()).toMatchObject({ weekIndex: 1, dayOfWeek: 7, review: undefined })
    expect(sim.on(next, '00:05').view()).toMatchObject({ mode: 'running', weekIndex: 2, dayOfWeek: 1, review: { weeks: [monday] } })
  })

  it('names a week and everything in it after its Monday, so that two phones write the same records', () => {
    const [a, b] = ['08:00', '21:00'].map((time) => {
      const sim = new Sim()
      const walk = sim.day(1, time).take('walk')
      sim.ok(DONE(walk, 1))
      sim.day(8, time).review()
      return [sim.state.runs, sim.state.weeks, sim.state.runWeeks, sim.state.checkIns].flat().map((r) => r.id)
    })
    expect(a).toEqual(b)
    expect(a).toEqual([
      `run:${day(1)}:lib:walk`, day(1), `${day(1)}:run:${day(1)}:lib:walk`, `run:${day(1)}:lib:walk:${day(1)}`,
    ])
  })

  it('carries the cards on unchanged every Monday, however long nobody looks', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    const state = JSON.stringify(sim.state)
    sim.day(31)
    expect(sim.view()).toMatchObject({ mode: 'running', weekIndex: 5, dayOfWeek: 3 })
    expect(sim.card(walk)).toMatchObject({ joined: true, level: 'standard', count: 0, canCheckIn: true })
    expect(sim.view().review!.weeks).toEqual([day(1), day(8), day(15), day(22)])
    expect(JSON.stringify(sim.state)).toBe(state)
    sim.ok(DONE(walk, 31))
  })
})

describe('several open weeks (D47)', () => {
  const setUp = () => {
    const sim = new Sim()
    return { sim, walk: sim.take('walk') }
  }

  it.each([
    ['today', 3, '23:59', 3, undefined],
    ['any past day of the week', 6, '20:00', 1, undefined],
    ['tomorrow', 3, '09:00', 4, 'dayNotOpen'],
    ['a day of last week', 10, '09:00', 7, undefined],
    ['a day of a week a month ago', 31, '23:00', 2, undefined],
    ['a day before the first week', 3, '09:00', 0, 'dayNotOpen'],
  ] as const)('%s', (_name, today, time, date, reason) => {
    const { sim, walk } = setUp()
    sim.day(today, time)
    if (reason) sim.no(DONE(walk, date), reason)
    else sim.ok(DONE(walk, date))
  })

  it('lists every past day of every open week with what can be done for it', () => {
    const { sim, walk } = setUp()
    sim.check(walk, 1)
    sim.day(9)
    expect(sim.card(walk).pastDays).toEqual([
      { date: day(1), can: ['undo'] },
      ...[2, 3, 4, 5, 6, 7, 8].map((n) => ({ date: day(n), can: ['checkIn', 'cover'] })),
    ])
    sim.ok(sim.cover(walk, 2)) // The only boon.
    expect(sim.card(walk).pastDays.slice(0, 3)).toEqual([
      { date: day(1), can: ['undo'] }, { date: day(3), can: ['checkIn'] }, { date: day(4), can: ['checkIn'] },
    ])
  })

  it('offers a rest day for a past day while one is left', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.rest(gym, 1, 2)
    sim.day(4)
    expect(sim.card(gym).pastDays.at(-1)).toEqual({ date: day(3), can: ['checkIn', 'rest'] })
    sim.ok(REST(gym, 3))
    expect(sim.day(5).card(gym).pastDays.at(-1)).toEqual({ date: day(4), can: ['checkIn', 'cover'] })
  })

  it('keeps a week open until its review is answered, and then closes it for good', () => {
    const { sim, walk } = setUp()
    sim.check(walk, 1, 2)
    sim.day(9).review()
    for (const command of [DONE(walk, 3), UNDO(walk, 2), sim.cover(walk, 3)]) sim.no(command, 'dayNotOpen')
    expect(sim.card(walk).pastDays).toEqual([{ date: day(8), can: ['checkIn', 'cover'] }])
  })

  it('undoes today and any past day of an open week, and allows the day again', () => {
    const { sim, walk } = setUp()
    sim.no(UNDO(walk, 1), 'invalidInput')
    sim.check(walk, 1, 2)
    expect(sim.card(walk).canUndo).toBe(true)
    sim.ok(UNDO(walk, 2))
    sim.ok(UNDO(walk, 1))
    expect(sim.card(walk)).toMatchObject({ count: 0, canUndo: false })
    sim.day(12).ok(DONE(walk, 1))
    sim.no(UNDO(walk, 13), 'dayNotOpen')
  })
})

describe('check-in', () => {
  it('counts once a day', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    sim.no(DONE(walk, 1), 'alreadyDone')
    sim.no(REST(walk, 1), 'alreadyDone')
    expect(sim.card(walk)).toMatchObject({ count: 1, doneToday: true, canCheckIn: false })
    expect(sim.card(walk).todayCheckIn?.date).toBe(day(1))
  })

  it('refuses a day that is not a date, and an unknown run', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.no({ type: 'checkIn', runId: walk, date: 'today' }, 'invalidDates')
    sim.no({ type: 'checkIn', runId: 'nope', date: day(1) }, 'unknownRun')
  })

  it.each([
    ['19:59', undefined, 'tooEarlyInDay'],
    ['20:00', undefined, undefined],
    ['08:00', '07:00', undefined],
    ['20:00', '21:00', 'tooEarlyInDay'],
  ] as const)('opens a go-without card at the evening time: %s with %s', (time, evening, reason) => {
    const sim = new Sim()
    const meat = sim.take('meat')
    if (evening) sim.ok({ type: 'updateSettings', patch: { eveningTime: evening } })
    sim.day(1, time)
    expect(sim.card(meat)).toMatchObject(
      reason ? { canCheckIn: false, opensAt: evening ?? '20:00' } : { canCheckIn: true, opensAt: undefined },
    )
    if (reason) sim.no(DONE(meat, 1), reason)
    else sim.ok(DONE(meat, 1))
  })

  it('applies the evening rule to today only', () => {
    const sim = new Sim()
    const meat = sim.take('meat')
    sim.day(3, '08:00')
    expect(sim.card(meat).pastDays.map((d) => d.can)).toEqual([['checkIn', 'cover'], ['checkIn', 'cover']])
    sim.ok(DONE(meat, 1))
    sim.no(DONE(meat, 3), 'tooEarlyInDay')
  })

  it.each([
    ['meditate', 12, false],
    ['meditate', 13, true],
    ['spend', 10, true],
    ['spend', 11, false],
    ['spend', -1, false],
    ['spend', Number.NaN, false],
  ])('checks the number reached: %s %s', (id, value, accepted) => {
    const sim = new Sim()
    const runId = sim.take(id)
    const command = { type: 'checkIn' as const, runId, date: day(1), value }
    if (accepted) sim.ok(command)
    else sim.no(command, 'invalidInput')
  })

  it('keeps the journal text and the person, and takes a tap without a number', () => {
    const sim = new Sim()
    const runId = sim.take('meditate')
    sim.ok({ type: 'checkIn', runId, date: day(1), text: 'quiet', person: 'Sam' })
    expect(sim.state.checkIns[0]).toMatchObject({ id: `${runId}:${day(1)}`, text: 'quiet', person: 'Sam' })
  })
})

describe('rest days (D50)', () => {
  const setUp = (id = 'gym') => {
    const sim = new Sim()
    return { sim, run: sim.take(id) }
  }

  it('fills a day with a rest day, which is a check-in too', () => {
    const { sim, run } = setUp()
    sim.rest(run, 1)
    expect(sim.state.checkIns[0]).toMatchObject({ date: day(1), rest: true })
    expect(sim.card(run)).toMatchObject({
      count: 0, needed: 4, restLeft: 2, doneToday: true, canCheckIn: false, canRest: false, canUndo: true,
      pips: ['rest', 'open', 'open', 'open', 'open', 'open', 'open'],
    })
    expect(sim.card(run).label).toContain('Monday rest day')
    sim.no(DONE(run, 1), 'alreadyDone')
    sim.ok(UNDO(run, 1))
    expect(sim.card(run)).toMatchObject({ restLeft: 3, doneToday: false })
  })

  it('allows no more rest days than seven minus the active days', () => {
    const { sim, run } = setUp()
    sim.rest(run, 1, 2, 3)
    expect(sim.day(4).card(run)).toMatchObject({ restLeft: 0, canRest: false, canCheckIn: true })
    sim.no(REST(run, 4), 'noRestDays')
    const daily = setUp('walk')
    expect(daily.sim.card(daily.run)).toMatchObject({ restLeft: 0, canRest: false })
    daily.sim.no(REST(daily.run, 1), 'noRestDays')
  })

  it('takes a rest day at any time of the day, also on an evening card', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol', { level: 'light' })
    sim.day(1, '07:00')
    expect(sim.card(alcohol)).toMatchObject({ canCheckIn: false, canRest: true, opensAt: '20:00' })
    sim.ok(REST(alcohol, 1))
  })

  it('proposes the weekend for five active days, and every other day between workouts (D60)', () => {
    const proposed = (id: string, more: object = {}) => {
      const sim = new Sim()
      const run = sim.take(id, more)
      return [1, 2, 3, 4, 5, 6, 7].filter((n) => sim.day(n).card(run).restProposed)
    }
    expect(proposed('make')).toEqual([6, 7])
    expect(proposed('gym')).toEqual([2, 4, 6])
    expect(proposed('walk')).toEqual([])
    expect(proposed('alcohol', { level: 'light' })).toEqual([])
    // Not once the days off are used up.
    const sim = new Sim()
    const make = sim.take('make')
    sim.rest(make, 1, 2)
    expect(sim.day(6).card(make).restProposed).toBe(false)
  })

  it('stores no number, text or name with a rest day', () => {
    const { sim, run } = setUp()
    sim.ok({ ...REST(run, 1), value: 3, text: 'x', person: 'Sam' })
    expect(Object.keys(sim.state.checkIns[0]).sort()).toEqual(['date', 'id', 'rest', 'runId', 'updatedAt'])
  })

  it('makes a full week of seven check-ins with enough active days', () => {
    const { sim, run } = setUp()
    sim.check(run, 1, 2, 3, 4)
    sim.rest(run, 5, 6)
    expect(sim.view().review).toBeUndefined()
    expect(sim.day(8).view().review!.items[0].weeks[0].result).toBe('short') // Sunday is empty.
    sim.ok(REST(run, 7))
    expect(sim.view().review!.items[0].weeks[0]).toMatchObject({ result: 'full', count: 4, needed: 4, earnsBoon: true })
  })

  it('lets a fifth workout fill its day, but it earns nothing extra', () => {
    const { sim, run } = setUp()
    sim.check(run, 1, 2, 3, 4, 5)
    expect(sim.card(run)).toMatchObject({ count: 4, needed: 4, pips: ['done', 'done', 'done', 'done', 'done', 'open', 'open'] })
    sim.rest(run, 6, 7)
    expect(sim.view().review!.items[0].weeks).toMatchObject([{ result: 'full', count: 4 }])
    sim.review()
    expect(sim.boons).toBe(2)
  })

  it('calls a week of rest days only short, and a week without any check-in empty', () => {
    const sim = new Sim()
    const outing = sim.take('outing')
    sim.rest(outing, 1, 2, 3, 4, 5, 6)
    sim.day(15)
    expect(sim.view().review!.items[0].weeks.map((w) => w.result)).toEqual(['short', 'empty'])
  })

  it('shows seven shapes on every card, Monday to Sunday', () => {
    const { sim, run } = setUp()
    sim.check(run, 1)
    sim.rest(run, 2)
    sim.day(5)
    expect(sim.card(run).pips).toEqual(['done', 'rest', 'missed', 'missed', 'today', 'open', 'open'])
  })
})

describe('the review (D27, D48)', () => {
  it('opens on Sunday only once all seven days of every running card are filled', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.check(gym, 1, 2, 3, 4)
    sim.rest(gym, 5, 6)
    expect(sim.day(7).view().review).toBeUndefined()
    sim.no({ type: 'reviewWeek', weeks: [day(1)], decisions: [keepGoing(gym)] }, 'weekNotOver')
    sim.rest(gym, 7)
    expect(sim.view()).toMatchObject({ mode: 'running', review: { weeks: [day(1)] } })
    sim.review()
    expect(sim.view()).toMatchObject({ mode: 'running', review: undefined })
    expect(sim.card(gym)).toMatchObject({ canUndo: false, canCheckIn: false })
    expect(sim.day(8).view()).toMatchObject({ weekIndex: 2, review: undefined })
  })

  it('never blocks the current week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(10)
    expect(sim.view()).toMatchObject({ mode: 'running', dayOfWeek: 3, review: { weeks: [day(1)] } })
    sim.ok(DONE(walk, 10))
    sim.ok({ type: 'startPause', kind: 'health', from: day(11) })
    expect(sim.day(11).view()).toMatchObject({ mode: 'paused', review: { weeks: [day(1)] } })
  })

  it('covers every week that is over, with one item and one decision for each card', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.live(walk)
    sim.check(walk, 8)
    sim.day(24)
    const { weeks, items } = sim.view().review!
    expect(weeks).toEqual([day(1), day(8), day(15)])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      decide: true,
      goodWeeksAfter: 1,
      weeks: [
        { weekId: day(1), result: 'full', count: 7, needed: 7, earnsBoon: true },
        { weekId: day(8), result: 'short', count: 1, earnsBoon: false },
        { weekId: day(15), result: 'empty', count: 0, earnsBoon: false },
      ],
    })
    expect(items[0].card.pastDays.map((d) => d.date)).not.toContain(day(22))
    sim.review()
    expect(sim.view().review).toBeUndefined()
    expect([1, 8, 15].map((n) => sim.result(walk, n))).toEqual(['full', 'short', 'empty'])
    expect(sim.boons).toBe(2)
  })

  it('refuses an answer for other weeks than the person saw', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(14).no({ type: 'reviewWeek', weeks: [day(1), day(8)], decisions: [keepGoing(walk)] }, 'reviewChanged')
    sim.day(15).no({ type: 'reviewWeek', weeks: [day(1)], decisions: [keepGoing(walk)] }, 'reviewChanged')
    sim.no({ type: 'reviewWeek', weeks: undefined as never, decisions: [] }, 'invalidInput')
  })

  it('takes one decision for each card that needs one', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(8)
    const answer = (...decisions: { runId: string; next: 'finish' }[]) => ({ type: 'reviewWeek' as const, weeks: [day(1)], decisions })
    const finish = { runId: walk, next: 'finish' as const }
    sim.no(answer(), 'missingDecision')
    sim.no(answer({ runId: 'x', next: 'finish' }), 'unknownRun')
    sim.no(answer(finish, finish), 'invalidInput')
    sim.no(answer({ runId: walk, next: 'later' as 'finish' }), 'invalidInput')
  })

  it('gives boons, good weeks, stages and badges only with the answer', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 3, 4, 5, 6, 7)
    sim.ok(DONE(walk, 2))
    sim.day(9)
    expect(sim.view().review!.newBadges).toEqual(['firstFullWeek'])
    expect(sim).toMatchObject({ boons: 1, badges: [] })
    expect(sim.card(walk)).toMatchObject({ goodWeeks: 0, stage: 'new', corner: 1 })
    expect(sim.year().cells.slice(0, 3).map((c) => c.state)).toEqual(['review', 'now', 'open'])
    sim.review()
    expect(sim).toMatchObject({ boons: 2, badges: ['firstFullWeek'] })
    expect(sim.card(walk)).toMatchObject({ goodWeeks: 1, stage: 'tried', corner: 2 })
  })

  it('holds the limit of four boons when several weeks are answered together', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (const week of [0, 1, 2, 3, 4]) {
      sim.day(1 + week * 7)
      sim.live(walk)
    }
    sim.day(36)
    const [{ weeks, becomesSteady, goodWeeksAfter }] = sim.view().review!.items
    expect(weeks.map((w) => [w.earnsBoon, w.boonsFull])).toEqual([
      [true, false], [true, false], [true, false], [false, true], [false, true],
    ])
    expect({ becomesSteady, goodWeeksAfter }).toEqual({ becomesSteady: true, goodWeeksAfter: 5 })
    sim.review()
    expect(sim.boons).toBe(4)
  })

  it('asks the habit question when the good weeks after the review reach it', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let week = 0; week < 10; week++) {
      sim.day(1 + week * 7)
      sim.live(walk)
    }
    sim.day(71)
    expect(sim.view().review!.items[0]).toMatchObject({ goodWeeksAfter: 10, askHabit: true })
    sim.review({ [walk]: { next: 'keep', habitScore: 3 } })
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [] })
    expect(sim.badges).toContain('kept')
  })

  it.each([
    ['short', [1], true],
    ['empty', [], false],
  ])('suggests light after a %s week: %s', (_result, days, suggested) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, ...days)
    expect(sim.day(8).view().review!.items[0].suggestLight).toBe(suggested)
  })
})

describe('a late answer (D52)', () => {
  const setUp = (...used: number[]) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.live(walk)
    sim.check(walk, ...used)
    sim.day(10)
    return { sim, walk }
  }

  it('lets a finished card leave at once if the running week has no check-in yet', () => {
    const { sim, walk } = setUp()
    sim.review({ [walk]: { next: 'finish' } })
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [], newCardStartsOn: day(15) })
    expect(sim.state.runs[0]).toMatchObject({ state: 'finished', endedOn: day(10) })
    expect(sim.year().details[1].cards).toEqual([])
    expect(sim.day(20).view().review).toBeUndefined()
  })

  it('lets a used week go on unchanged, and the card leaves on the next Monday', () => {
    const { sim, walk } = setUp(8)
    sim.review({ [walk]: { next: 'finish' } })
    expect(sim.card(walk)).toMatchObject({ leaving: 'finished', count: 1, canCheckIn: true })
    sim.check(walk, 10, 11)
    sim.day(14).ok(DONE(walk, 9))
    sim.day(15)
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [] })
    const [item] = sim.view().review!.items
    expect(item).toMatchObject({ decide: false, weeks: [{ weekId: day(8), result: 'short', count: 4 }] })
    sim.review()
    expect(sim.result(walk, 8)).toBe('short')
  })

  it('still rewards the last week of a card that leaves', () => {
    const { sim, walk } = setUp(8)
    sim.review({ [walk]: { next: 'finish' } })
    sim.day(9).ok(DONE(walk, 9))
    sim.check(walk, 10, 11, 12, 13, 14)
    expect(sim.boons).toBe(2)
    sim.review()
    expect(sim.boons).toBe(3)
    expect(sim.year().challenges[0]).toMatchObject({ goodWeeks: 2 })
  })

  it('counts a new amount from this Monday if the week has no check-in yet', () => {
    const { sim, walk } = setUp()
    sim.review({ [walk]: { level: 'light' } })
    expect(sim.card(walk)).toMatchObject({ level: 'light', amount: { text: '10 minutes' } })
    // It starts light, so it earns a boon as usual (D4).
    for (const n of [8, 9]) sim.ok(DONE(walk, n))
    sim.check(walk, 10, 11, 12, 13, 14)
    expect(sim.view().review!.items[0].weeks[0]).toMatchObject({ result: 'full', earnsBoon: true })
  })

  it('counts a new amount from the next Monday if the week has a check-in', () => {
    const { sim, walk } = setUp(9)
    sim.review({ [walk]: { level: 'light' } })
    expect(sim.card(walk)).toMatchObject({ level: 'standard', nextLevel: 'light', count: 1 })
    expect(sim.day(15).card(walk).level).toBe('light')
    expect(sim.view().review!.items[0].card.level).toBe('standard')
  })

  it('counts a rest day as a check-in', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.rest(gym, 8)
    sim.review({ [gym]: { next: 'finish' } })
    expect(sim.card(gym)).toMatchObject({ leaving: 'finished', restLeft: 2 })
  })

  it('leaves a stop on the running week to the person', () => {
    const { sim, walk } = setUp(8)
    sim.review({ [walk]: { next: 'finish' } })
    sim.ok({ type: 'stopRun', runId: walk })
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [] })
    expect(sim.day(15).view().review!.items[0].weeks[0].result).toBe('short')
  })
})

describe('changing the level (D4)', () => {
  const light = (runId: string) => ({ type: 'changeLevel' as const, runId, level: 'light' as const })

  it('applies light at once, keeps the days done and earns no boon', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    sim.check(alcohol, 1, 2)
    expect(sim.card(alcohol)).toMatchObject({ restLeft: 0, lightNow: true })
    sim.ok(light(alcohol))
    // The light version has fewer active days, so there are more days off (D50).
    expect(sim.card(alcohol)).toMatchObject({ level: 'light', needed: 4, count: 2, restLeft: 3, lightNow: false })
    sim.check(alcohol, 3, 4)
    sim.rest(alcohol, 5, 6, 7)
    sim.day(8)
    expect(sim.view().review!.items[0]).toMatchObject({
      goodWeeksAfter: 1, weeks: [{ result: 'full', earnsBoon: false, boonsFull: false }],
    })
    sim.review()
    expect(sim.boons).toBe(1)
    expect(sim.card(alcohol).goodWeeks).toBe(1)
  })

  it('earns a boon in the next week, which starts light', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.ok(light(walk))
    sim.day(8)
    sim.review()
    sim.fullWeek(walk)
    expect(sim.boons).toBe(2)
  })

  it('earns a boon when light is chosen before the week starts', () => {
    const sim = new Sim({ today: day(2) })
    const walk = sim.take('walk')
    sim.ok({ type: 'planCard', week: day(8), challengeId: 'lib:walk', level: 'light' })
    expect(sim.card(walk).level).toBe('light')
    sim.day(8).fullWeek(walk)
    expect(sim.boons).toBe(2)
  })

  it('applies any other change from the next week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    const ownAmount = { text: '5 minutes' }
    sim.ok({ type: 'changeLevel', runId: walk, level: 'own', ownAmount })
    expect(sim.card(walk)).toMatchObject({ level: 'standard', needed: 7 })
    sim.day(8)
    sim.review()
    expect(sim.card(walk)).toMatchObject({ level: 'own', needed: 7, amount: ownAmount })
  })

  it('applies to the current week only, not to one that is already over', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    sim.check(alcohol, 1, 2, 3, 4)
    sim.day(8).ok(light(alcohol))
    expect(sim.view().review!.items[0]).toMatchObject({ card: { level: 'standard' }, weeks: [{ result: 'short', needed: 7 }] })
    expect(sim.card(alcohol)).toMatchObject({ level: 'light', needed: 4 })
  })

  it('can change at the review, for the next week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(8)
    sim.review({ [walk]: { level: 'light' } })
    expect(sim.card(walk)).toMatchObject({ level: 'light', needed: 7 })
    expect(sim.state.runWeeks.some((rw) => rw.switchedToLight)).toBe(false)
  })

  it.each([
    [{ level: 'own' as const }, 'invalidInput'],
    [{ level: 'own' as const, ownAmount: { text: '' } }, 'invalidInput'],
    [{ level: 'own' as const, ownAmount: { text: 'x', target: -1 } }, 'invalidInput'],
    [{ level: 'hard' as 'own' }, 'invalidInput'],
    [{ level: 'own' as const, ownAmount: { text: '500 calories' } }, 'notAllowed'],
    [{ level: 'own' as const, ownAmount: { text: 'a beer less' } }, 'needsSafetyCheck'],
  ])('refuses %j', (change, reason) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.no({ type: 'changeLevel', runId: walk, ...change }, reason as 'invalidInput')
  })

  it.each([
    { text: '16 hours', activeDays: 7 as const },
    { text: 'longer', activeDays: 7 as const, target: 14, unit: 'hours' },
  ])('never allows a fast over 12 hours (D8): $text', (ownAmount) => {
    const sim = new Sim()
    sim.no({ type: 'planCard', week: day(8), challengeId: 'lib:fast', level: 'own', ownAmount }, 'fastTooLong')
  })

  it('changes the cue', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.ok({ type: 'changeCue', runId: walk, cue: { text: 'After lunch', time: '13:00' } })
    expect(sim.card(walk).cue).toEqual({ text: 'After lunch', time: '13:00' })
    sim.no({ type: 'changeCue', runId: walk, cue: { text: 'x', time: '25:00' } }, 'invalidInput')
    sim.ok({ type: 'changeCue', runId: walk })
    expect(sim.card(walk).cue).toBeUndefined()
  })
})

describe('keeping the clock out', () => {
  it('uses only the time passed in', () => {
    const sim = new Sim()
    sim.take('walk')
    expect(engine.todayView(sim.state, at('2030-05-01')).date).toBe('2030-05-01')
  })
})
