import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { day, engine, Sim } from './fixtures'

/** A walk with `weeks` good weeks behind it. */
const walking = (weeks: number) => {
  const sim = new Sim()
  const walk = sim.take('walk')
  for (let i = 0; i < weeks; i++) sim.fullWeek(walk)
  return { sim, walk }
}

/** Lives the open week fully but stops before the review. */
const live = (sim: Sim, ...runIds: string[]) => {
  const from = sim.week!.startedOn
  for (let i = 0; i < 7; i++) {
    sim.on(addDays(from, i))
    for (const runId of runIds) sim.ok({ type: 'checkIn', runId, date: addDays(from, i) })
  }
  sim.on(addDays(from, 7))
  return sim.view().review!.items
}

describe('the stack', () => {
  it('opens a slot after four good weeks', () => {
    const { sim, walk } = walking(3)
    sim.refuse('read', 'newestNotSteady')
    expect(sim.view()).toMatchObject({ canAddCard: false, goodWeeksToAdd: 1 })
    const [item] = live(sim, walk)
    expect(item).toMatchObject({ becomesSteady: true, goodWeeksAfter: 4 })
    sim.review()
    expect(sim.badges).toContain('steady')
    expect(sim.card(walk).stage).toBe('steady')
    expect(sim.view()).toMatchObject({ canAddCard: true, goodWeeksToAdd: undefined })
    sim.take('read')
    expect(sim.view().cards.map((c) => c.challenge.id)).toEqual(['lib:read', 'lib:walk'])
    sim.refuse('stretch', 'newestNotSteady')
  })

  it('holds three active challenges at most; kept ones do not count', () => {
    const { sim, walk } = walking(4)
    const read = sim.take('read')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk, read)
    const stretch = sim.take('stretch')
    sim.fullWeek(walk, read, stretch)
    sim.refuse('friend', 'stackFull')
    expect(sim.view()).toMatchObject({ canAddCard: false, goodWeeksToAdd: undefined })
    // The review of this week is walk's tenth good week.
    live(sim, walk, read, stretch)
    sim.review({ [walk]: { next: 'keep', habitScore: 4 } })
    for (let i = 0; i < 2; i++) sim.fullWeek(read, stretch)
    expect(sim.card(stretch).goodWeeks).toBe(4)
    sim.take('friend')
    expect(sim.view().cards).toHaveLength(3)
  })

  it('does not take a running or a hidden challenge', () => {
    const { sim } = walking(4)
    sim.refuse('walk', 'alreadyRunning')
    sim.ok({ type: 'hideChallenge', challengeId: 'lib:read' })
    sim.refuse('read', 'notAllowed')
    expect(engine.blocked(sim.state, 'lib:read', sim.now)).toBe('notAllowed')
    sim.ok({ type: 'unhideChallenge', challengeId: 'lib:read' })
    expect(engine.blocked(sim.state, 'lib:read', sim.now)).toBeUndefined()
    sim.refuse('nothing', 'unknownChallenge')
    sim.no({ type: 'hideChallenge', challengeId: 'lib:nothing' }, 'unknownChallenge')
  })

  it.each([
    ['one food challenge at a time (D17)', 'veg', 'meat', 'oneFoodAtATime'],
    ['no workout beside the fast', 'fast', 'gym', 'fastAndWorkout'],
    ['no fast beside a workout', 'gym', 'fast', 'fastAndWorkout'],
  ] as const)('%s', (_name, first, second, reason) => {
    const sim = new Sim()
    const runId = sim.take(first)
    for (let i = 0; i < 4; i++) sim.fullWeek(runId)
    sim.refuse(second, reason)
    expect(engine.blocked(sim.state, `lib:${second}`, sim.now)).toBe(reason)
  })

  it.each(['alcohol', 'smoke', 'fast', 'gym'])('needs the safety check for %s', (id) => {
    const sim = new Sim()
    sim.no({ type: 'takeCard', challengeId: `lib:${id}`, level: 'standard' }, 'needsSafetyCheck')
    sim.no({ type: 'takeCard', challengeId: `lib:${id}`, level: 'standard', safetyPassed: false }, 'needsSafetyCheck')
  })

  it.each([
    [1, true],
    [2, false],
    [7, false],
  ])('joins the open week when taken on day %i: %s', (n, joins) => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const from = sim.week!.startedOn
    sim.on(addDays(from, n - 1))
    const read = sim.take('read')
    expect(sim.state.runWeeks.some((rw) => rw.runId === read)).toBe(joins)
    expect(sim.state.runs.at(-1)!.startedOn).toBe(joins ? from : addDays(from, 7))
    expect(sim.card(read).canCheckIn).toBe(joins)
    if (!joins) {
      expect(sim.card(read).label).toContain('Starts next week.')
      sim.no({ type: 'checkIn', runId: read, date: addDays(from, n - 1) }, 'dayNotOpen')
    }
  })

  it('corrects the start date of a waiting card when its week starts', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    for (let i = 0; i < 4; i++) sim.fullWeek(walk)
    const from = sim.week!.startedOn
    sim.on(addDays(from, 2))
    const read = sim.take('read')
    sim.on(addDays(from, 9))
    expect(sim.view().review!.items.map((i) => i.card.runId)).toEqual([walk])
    sim.review({ [walk]: { next: 'finish' } })
    expect(sim.state.runs.find((r) => r.id === read)!.startedOn).toBe(addDays(from, 9))
    expect(sim.week!.startedOn).toBe(addDays(from, 9))
    expect(sim.card(read).canCheckIn).toBe(true)
  })

  it('stops a run; an emptied week is gone and can start again', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.check(walk, 1)
    sim.day(2).ok({ type: 'stopRun', runId: walk })
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [] })
    expect(sim.week).toBeUndefined()
    sim.no({ type: 'stopRun', runId: walk }, 'unknownRun')
    const again = sim.take('walk')
    expect(sim.week).toMatchObject({ index: 1, startedOn: day(2) })
    expect(sim.card(again).count).toBe(0)
  })

  it('keeps the week when another card is still in it, and starts waiting cards when none is', () => {
    const { sim, walk } = walking(4)
    const read = sim.take('read')
    const from = sim.week!.startedOn
    sim.ok({ type: 'stopRun', runId: read })
    expect(sim.week!.startedOn).toBe(from)
    sim.on(addDays(from, 2))
    const stretch = sim.take('stretch')
    sim.ok({ type: 'stopRun', runId: walk })
    expect(sim.week).toMatchObject({ startedOn: addDays(from, 2) })
    expect(sim.card(stretch).canCheckIn).toBe(true)
  })

  it('asks for the review before stopping a card whose week is over', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(8).no({ type: 'stopRun', runId: walk }, 'reviewFirst')
  })
})

describe('stages and kept habits', () => {
  it('shows the good week being worked on, from 1 to 10 (D5)', () => {
    const { sim, walk } = walking(0)
    expect(sim.card(walk)).toMatchObject({ corner: 1, stage: 'new' })
    sim.fullWeek(walk)
    expect(sim.card(walk)).toMatchObject({ corner: 2, stage: 'tried' })
    for (let i = 0; i < 10; i++) sim.fullWeek(walk)
    expect(sim.card(walk)).toMatchObject({ corner: 10, goodWeeks: 11 })
  })

  it('asks after ten good weeks, keeps only from 3, and asks again two good weeks later (D6)', () => {
    const { sim, walk } = walking(8)
    expect(live(sim, walk)[0].askHabit).toBe(false)
    sim.no({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'keep', habitScore: 5 }] }, 'habitNotReady')
    sim.review()
    expect(live(sim, walk)[0]).toMatchObject({ askHabit: true, goodWeeksAfter: 10 })
    sim.no({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'keepGoing' }] }, 'habitScoreNeeded')
    sim.no({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'keep' }] }, 'habitScoreNeeded')
    sim.no({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'keep', habitScore: 2 }] }, 'habitNotReady')
    sim.no({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'keep', habitScore: 9 as 5 }] }, 'invalidInput')
    sim.review({ [walk]: { habitScore: 5 } }) // Give it more time.
    expect(live(sim, walk)[0].askHabit).toBe(false)
    sim.review()
    expect(live(sim, walk)[0]).toMatchObject({ askHabit: true, goodWeeksAfter: 12 })
    sim.review({ [walk]: { next: 'keep', habitScore: 3 } })
    expect(sim.badges).toContain('kept')
    expect(sim.state.runs[0]).toMatchObject({ state: 'kept' })
    expect(sim.week).toBeUndefined()
    expect(sim.view().cards).toEqual([])
    expect(sim.year().challenges[0]).toMatchObject({ corner: 'K', stage: 'kept', goodWeeks: 12 })
  })

  it('can finish without answering the habit question', () => {
    const { sim, walk } = walking(9)
    live(sim, walk)
    sim.ok({ type: 'reviewWeek', decisions: [{ runId: walk, next: 'finish' }] })
  })

  it('checks a kept habit once a week while a week runs', () => {
    const { sim, walk } = walking(9)
    const check = { type: 'keptCheck' as const, runId: walk, stillDoing: false }
    sim.no(check, 'unknownRun')
    live(sim, walk)
    sim.review({ [walk]: { next: 'keep', habitScore: 4 } })
    sim.no(check, 'dayNotOpen')
    sim.take('read')
    expect(sim.view().keptDue).toEqual([{ runId: walk, title: 'Walk' }])
    sim.ok(check)
    expect(sim.view().keptDue).toEqual([])
    expect(sim.state.keptChecks[0]).toMatchObject({ stillDoing: false })
    expect(sim.state.runs[0].state).toBe('kept')
    sim.no(check, 'alreadyDone')
    sim.fullWeek(sim.runId('read'))
    expect(sim.view().keptDue).toHaveLength(1)
  })
})

describe('your own challenges (D8)', () => {
  const challenge = {
    suit: 'mind' as const, name: 'Guitar', title: 'Practise guitar', checkType: 'tap' as const, topics: [],
    standard: { text: '15 minutes', days: 5 as const }, light: { text: '5 minutes', days: 3 as const },
    food: false, workout: false, evening: false, boonCover: true,
  }
  const save = (patch: object = {}, id?: string) => ({ type: 'saveOwn' as const, challenge: { ...challenge, ...patch }, id })

  it('saves, awards the badge, and works like any other card', () => {
    const sim = new Sim()
    sim.ok(save())
    const own = sim.state.own[0]
    expect(own).toMatchObject({ source: 'own', safety: undefined })
    expect(own.id).toMatch(/^own:/)
    expect(sim.badges).toEqual(['firstOwn'])
    expect(engine.allChallenges(sim.state).at(-1)!.id).toBe(own.id)
    sim.ok({ type: 'takeCard', challengeId: own.id, level: 'light' })
    expect(sim.view().cards[0]).toMatchObject({ needed: 3 })
  })

  it.each([
    [{ title: 'Count calories' }, 'notAllowed'],
    [{ title: 'Eat within 16 hours' }, 'fastTooLong'],
    [{ title: ' ' }, 'invalidInput'],
    [{ name: '' }, 'invalidInput'],
    [{ suit: 'spades' }, 'invalidInput'],
    [{ checkType: 'photo' }, 'invalidInput'],
    [{ standard: { text: 'x', days: 0 } }, 'invalidInput'],
    [{ topics: ['weight'] }, 'invalidInput'],
  ])('refuses %j', (patch, reason) => {
    new Sim().no(save(patch), reason as 'invalidInput')
  })

  it('stores the safety kind, so that taking the card needs the check', () => {
    const sim = new Sim()
    sim.ok(save({ title: 'No cigar' }))
    const own = sim.state.own[0]
    expect(own).toMatchObject({ safety: 'smoking', boonCover: false, topics: ['smoking'] })
    sim.no({ type: 'takeCard', challengeId: own.id, level: 'standard' }, 'needsSafetyCheck')
    sim.ok({ type: 'takeCard', challengeId: own.id, level: 'standard', safetyPassed: true })
  })

  it('does not change the running week, and cannot add a safety check to a running card', () => {
    const sim = new Sim()
    sim.ok(save())
    const id = sim.state.own[0].id
    sim.ok({ type: 'takeCard', challengeId: id, level: 'standard' })
    sim.ok(save({ standard: { text: '1 hour', days: 2 } }, id))
    expect(sim.view().cards[0]).toMatchObject({ needed: 5, amount: { text: '15 minutes' } })
    sim.no(save({ title: 'No beer' }, id), 'needsSafetyCheck')
    sim.no(save({}, 'own:nope'), 'unknownChallenge')
    sim.day(8)
    sim.review()
    expect(sim.view().cards[0]).toMatchObject({ needed: 2, amount: { text: '1 hour' } })
  })

  it('updates a week that has not started', () => {
    const sim = new Sim({ startOn: day(3) })
    sim.ok(save())
    const id = sim.state.own[0].id
    sim.ok({ type: 'takeCard', challengeId: id, level: 'standard' })
    sim.ok(save({ standard: { text: '1 hour', days: 2 } }, id))
    expect(sim.view().cards[0].needed).toBe(2)
  })

  it('deletes only when not running, and finished runs keep their name', () => {
    const sim = new Sim()
    sim.ok(save())
    const id = sim.state.own[0].id
    sim.ok({ type: 'takeCard', challengeId: id, level: 'standard' })
    sim.no({ type: 'deleteOwn', id }, 'alreadyRunning')
    sim.ok({ type: 'stopRun', runId: sim.state.runs[0].id })
    sim.ok({ type: 'deleteOwn', id })
    expect(sim.state.own[0].deleted).toBe(true)
    expect(engine.allChallenges(sim.state).some((c) => c.id === id)).toBe(false)
    expect(sim.year().challenges[0].challenge.title).toBe('Practise guitar')
    sim.no({ type: 'deleteOwn', id }, 'unknownChallenge')
  })
})

describe('smaller rules', () => {
  it('lets a kept challenge be taken again, and holds its check back while paused or before a review', () => {
    const { sim, walk } = walking(9)
    live(sim, walk)
    sim.review({ [walk]: { next: 'keep', habitScore: 4 } })
    const again = sim.take('walk')
    expect(again).not.toBe(walk)
    const check = { type: 'keptCheck' as const, runId: walk, stillDoing: true }
    const from = sim.week!.startedOn
    sim.on(addDays(from, 7)).no(check, 'reviewFirst')
    sim.on(from)
    sim.ok({ type: 'startPause', kind: 'health', from })
    sim.no(check, 'paused')
  })

  it('does not cover a paused day', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.ok({ type: 'startPause', kind: 'health', from: day(1), backOn: day(3) })
    sim.day(4).no(sim.cover(walk, 2), 'paused')
  })
})
