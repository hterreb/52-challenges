import { describe, expect, it } from 'vitest'
import { at, day, engine, START, Sim } from './fixtures'

const DONE = (runId: string, n: number) => ({ type: 'checkIn' as const, runId, date: day(n) })

describe('set-up', () => {
  it('starts empty and asks for set-up', () => {
    const sim = new Sim(false)
    expect(sim.view().mode).toBe('setup')
    expect(sim.view().canAddCard).toBe(false)
    expect(sim.state.settings).toMatchObject({ adult: false, eveningTime: '18:00', updatedAt: 0 })
    sim.no({ type: 'takeCard', challengeId: 'lib:walk', level: 'standard' }, 'notSetUp')
  })

  it('gives one boon on day one, once', () => {
    const sim = new Sim()
    expect(sim.boons).toBe(1)
    expect(sim.view().mode).toBe('choose')
    sim.no({ type: 'completeSetup', hiddenTopics: [], startOn: START, country: 'GB' }, 'notAllowed')
  })

  it.each([
    ['a start day in the past', { startOn: day(0), country: 'GB', hiddenTopics: [] }, 'invalidDates'],
    ['a day that does not exist', { startOn: '2027-02-30', country: 'GB', hiddenTopics: [] }, 'invalidDates'],
    ['no country', { startOn: START, country: ' ', hiddenTopics: [] }, 'invalidInput'],
    ['an unknown topic', { startOn: START, country: 'GB', hiddenTopics: ['weight' as 'food'] }, 'invalidInput'],
  ] as const)('refuses %s', (_name, input, reason) => {
    const sim = new Sim(false)
    sim.no({ type: 'completeSetup', ...input, hiddenTopics: [...input.hiddenTopics] }, reason)
  })

  it('refuses commands it does not know and a clock that is not a time', () => {
    const sim = new Sim()
    sim.no({ type: 'nonsense' } as never, 'invalidInput')
    expect(engine.reduce(sim.state, { type: 'endPause' }, new Date('nope'))).toEqual({ ok: false, reason: 'invalidInput' })
  })

  it('waits for a later start day (D1)', () => {
    const sim = new Sim({ startOn: day(4) })
    const walk = sim.take('walk')
    expect(sim.view()).toMatchObject({ mode: 'waiting', startsOn: day(4), dayOfWeek: undefined })
    expect(sim.card(walk).canCheckIn).toBe(false)
    sim.no(DONE(walk, 1), 'dayNotOpen')
    expect(sim.day(4).view()).toMatchObject({ mode: 'running', dayOfWeek: 1 })
  })
})

describe('the shared week (D1)', () => {
  it.each([
    ['a month and a year end', '2027-12-29', ['2027-12-29', '2028-01-04'], '2028-01-05'],
    ['a leap day', '2028-02-25', ['2028-02-25', '2028-03-02'], '2028-03-03'],
    ['the spring clock change', '2027-03-26', ['2027-03-26', '2027-04-01'], '2027-04-02'],
    ['the autumn clock change', '2027-10-29', ['2027-10-29', '2027-11-04'], '2027-11-05'],
  ])('counts calendar days across %s', (_name, start, [first, seventh], after) => {
    const sim = new Sim({ today: start })
    const walk = sim.take('walk')
    expect(sim.on(first, '00:05').view().dayOfWeek).toBe(1)
    expect(sim.on(seventh, '23:55').view().dayOfWeek).toBe(7)
    expect(sim.view().mode).toBe('running')
    expect(sim.on(after, '00:05').view().mode).toBe('review')
    expect(sim.card(walk).count).toBe(0)
  })

  it('says when a card taken now would start', () => {
    const sim = new Sim({ startOn: day(3) })
    expect(sim.view().newCardStartsOn).toBe(day(3))
    sim.day(3).take('walk')
    expect(sim.view().newCardStartsOn).toBe(day(3)) // Day 1 joins the open week.
    expect(sim.day(5).view().newCardStartsOn).toBe(day(10))
  })

  it('opens the review on day 7 only when every card has its goal', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6)
    expect(sim.day(7).view().mode).toBe('running')
    sim.no({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'keepGoing' }] }, 'weekNotOver')
    sim.check(walk, 7)
    expect(sim.view().mode).toBe('review')
  })

  it('starts the next week the day after day 7 at the earliest', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6, 7)
    sim.review()
    expect(sim.week).toMatchObject({ index: 2, startedOn: day(8) })
    expect(sim.view()).toMatchObject({ mode: 'waiting', startsOn: day(8) })
  })

  it('starts the next week on the day of a late answer, and days between count for nothing', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(11)
    expect(sim.view()).toMatchObject({ mode: 'review', dayOfWeek: 7 })
    sim.no(DONE(walk, 11), 'dayNotOpen')
    sim.review()
    expect(sim.week).toMatchObject({ index: 2, startedOn: day(11) })
    expect(sim.view().dayOfWeek).toBe(1)
  })

  it('writes the result on the week and starts no week when everything finishes', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(8)
    sim.review({ [walk]: { next: 'finish' } })
    expect(sim.state.runWeeks[0].result).toBe('short')
    expect(sim.state.weeks).toMatchObject([{ reviewedOn: day(8) }])
    expect(sim.week).toBeUndefined()
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [], weekIndex: 2 })
    expect(sim.state.runs[0]).toMatchObject({ state: 'finished', endedOn: day(8) })
  })

  it('starts a new week tomorrow when a card is taken after finishing on day 7', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1, 2, 3, 4, 5, 6, 7)
    sim.review({ [walk]: { next: 'finish' } })
    sim.take('read')
    expect(sim.week).toMatchObject({ index: 2, startedOn: day(8) })
  })

  it('takes one decision for each card in the week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(8)
    sim.no({ type: 'reviewWeek', decisions: [] }, 'missingDecision')
    sim.no({ type: 'reviewWeek', decisions: [{ runId: 'x', next: 'finish' }] }, 'unknownRun')
    const twice = { runId: walk, next: 'finish' as const }
    sim.no({ type: 'reviewWeek', decisions: [twice, twice] }, 'invalidInput')
    sim.no({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'later' as 'finish' }] }, 'invalidInput')
  })
})

describe('check-in', () => {
  const setUp = () => {
    const sim = new Sim()
    return { sim, walk: sim.take('walk') }
  }

  it.each([
    ['today', 3, '23:59', 3, undefined],
    ['yesterday before noon (D10)', 3, '11:59', 2, undefined],
    ['yesterday at noon', 3, '12:00', 2, 'tooLateForYesterday'],
    ['the day before yesterday', 3, '09:00', 1, 'dayNotOpen'],
    ['tomorrow', 3, '09:00', 4, 'dayNotOpen'],
    ['day 7 on the morning after', 8, '09:00', 7, undefined],
    ['day 8, after the week', 8, '09:00', 8, 'dayNotOpen'],
  ] as const)('%s', (_name, today, time, date, reason) => {
    const { sim, walk } = setUp()
    sim.day(today, time)
    if (reason) sim.no(DONE(walk, date), reason)
    else sim.ok(DONE(walk, date))
  })

  it('counts once a day', () => {
    const { sim, walk } = setUp()
    sim.check(walk, 1)
    sim.no(DONE(walk, 1), 'alreadyDone')
    expect(sim.card(walk)).toMatchObject({ count: 1, doneToday: true, canCheckIn: false })
    expect(sim.card(walk).todayCheckIn?.date).toBe(day(1))
  })

  it('refuses a day that is not a date, and an unknown run', () => {
    const { sim, walk } = setUp()
    sim.no({ type: 'checkIn', runId: walk, date: 'today' }, 'invalidDates')
    sim.no({ type: 'checkIn', runId: 'nope', date: day(1) }, 'unknownRun')
  })

  it('earns nothing after the goal is reached', () => {
    const sim = new Sim()
    const gym = sim.take('gym')
    sim.check(gym, 1, 2, 3, 4)
    sim.day(5)
    sim.no(DONE(gym, 5), 'alreadyDone')
    expect(sim.card(gym)).toMatchObject({ count: 4, needed: 4, canCheckIn: false, pips: ['done', 'done', 'done', 'done'] })
  })

  it.each([
    ['17:59', undefined, 'tooEarlyInDay'],
    ['18:00', undefined, undefined],
    ['08:00', '07:00', undefined],
    ['20:00', '21:00', 'tooEarlyInDay'],
  ] as const)('opens a go-without card at the evening time: %s with %s', (time, evening, reason) => {
    const sim = new Sim()
    const meat = sim.take('meat')
    if (evening) sim.ok({ type: 'updateSettings', patch: { eveningTime: evening } })
    sim.day(1, time)
    expect(sim.card(meat)).toMatchObject(
      reason ? { canCheckIn: false, opensAt: evening ?? '18:00' } : { canCheckIn: true, opensAt: undefined },
    )
    if (reason) sim.no(DONE(meat, 1), reason)
    else sim.ok(DONE(meat, 1))
  })

  it('lets yesterday be checked in on a go-without card in the morning', () => {
    const sim = new Sim()
    const meat = sim.take('meat')
    sim.day(2, '08:00')
    expect(sim.card(meat).yesterday).toEqual({ date: day(1), canCheckIn: true, canCover: true })
    sim.ok(DONE(meat, 1))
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

  it('undoes today, or yesterday before noon, and allows the day again', () => {
    const { sim, walk } = setUp()
    const undo = (n: number) => ({ type: 'undoCheckIn' as const, runId: walk, date: day(n) })
    sim.no(undo(1), 'invalidInput')
    sim.check(walk, 1, 2)
    sim.day(2)
    sim.ok(undo(2))
    expect(sim.card(walk).count).toBe(1)
    sim.ok(DONE(walk, 2))
    expect(sim.card(walk).count).toBe(2)
    sim.day(3, '13:00').no(undo(2), 'tooLateForYesterday')
    sim.day(3, '11:00').ok(undo(2))
    sim.day(5).no(undo(1), 'dayNotOpen')
  })
})

describe('changing the level (D4)', () => {
  const light = (runId: string) => ({ type: 'changeLevel' as const, runId, level: 'light' as const })

  it('applies light at once, keeps the days done and earns no boon', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    sim.check(alcohol, 1, 2)
    sim.ok(light(alcohol))
    expect(sim.card(alcohol)).toMatchObject({ level: 'light', needed: 4, count: 2 })
    sim.check(alcohol, 3, 4)
    sim.day(8)
    expect(sim.view().review!.items[0]).toMatchObject({ result: 'full', earnsBoon: false, boonsFull: false, goodWeeksAfter: 1 })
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
    const sim = new Sim({ startOn: day(2) })
    const walk = sim.take('walk')
    sim.ok(light(walk))
    expect(sim.card(walk).level).toBe('light')
    sim.fullWeek(walk)
    expect(sim.boons).toBe(2)
  })

  it('applies any other change from the next week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    const ownAmount = { text: '5 minutes', days: 3 as const }
    sim.ok({ type: 'changeLevel', runId: walk, level: 'own', ownAmount })
    expect(sim.card(walk)).toMatchObject({ level: 'standard', needed: 7 })
    sim.day(8)
    sim.review()
    expect(sim.card(walk)).toMatchObject({ level: 'own', needed: 3, amount: ownAmount })
  })

  it('does not rescue a week that is already over', () => {
    const sim = new Sim()
    const alcohol = sim.take('alcohol')
    sim.check(alcohol, 1, 2, 3, 4)
    sim.day(8).ok(light(alcohol))
    expect(sim.view().review!.items[0].result).toBe('short')
    sim.review()
    expect(sim.card(alcohol)).toMatchObject({ level: 'light', needed: 4 })
  })

  it('can change at the review, for the next week', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(8)
    sim.review({ [walk]: { level: 'light' } })
    expect(sim.card(walk)).toMatchObject({ level: 'light', needed: 7 })
    expect(sim.state.runWeeks.at(-1)!.switchedToLight).toBeUndefined()
  })

  it.each([
    [{ level: 'own' as const }, 'invalidInput'],
    [{ level: 'own' as const, ownAmount: { text: '', days: 3 as const } }, 'invalidInput'],
    [{ level: 'own' as const, ownAmount: { text: 'x', days: 8 as 7 } }, 'invalidInput'],
    [{ level: 'hard' as 'own' }, 'invalidInput'],
    [{ level: 'own' as const, ownAmount: { text: '500 calories', days: 7 as const } }, 'notAllowed'],
    [{ level: 'own' as const, ownAmount: { text: 'a beer less', days: 7 as const } }, 'needsSafetyCheck'],
  ])('refuses %j', (change, reason) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.no({ type: 'changeLevel', runId: walk, ...change }, reason as 'invalidInput')
  })

  it.each([
    { text: '16 hours', days: 7 as const },
    { text: 'longer', days: 7 as const, target: 14, unit: 'hours' },
  ])('never allows a fast over 12 hours (D8): $text', (ownAmount) => {
    const sim = new Sim()
    sim.no({ type: 'takeCard', challengeId: 'lib:fast', level: 'own', ownAmount, safetyPassed: true }, 'fastTooLong')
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
