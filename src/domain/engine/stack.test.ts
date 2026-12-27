import { describe, expect, it } from 'vitest'
import { addDays, localDate } from './dates'
import { day, engine, Sim } from './fixtures'

/** A walk with `weeks` good weeks behind it. */
const walking = (weeks: number) => {
  const sim = new Sim()
  const walk = sim.take('walk')
  for (let i = 0; i < weeks; i++) sim.fullWeek(walk)
  return { sim, walk }
}

/** Lives the current week fully but stops before the review. */
const live = (sim: Sim, ...runIds: string[]) => {
  sim.live(...runIds)
  sim.on(addDays(localDate(sim.now), 1))
  return sim.view().review!.items
}
/** The first day of the fifth week. */
const FIFTH = 4 * 7 + 1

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
    [1, FIFTH],
    [2, FIFTH + 7],
    [7, FIFTH + 7],
  ])('starts a card on a Monday only: taken on day %i of a week (D22)', (n, startedOn) => {
    const { sim } = walking(4)
    sim.day(FIFTH + n - 1)
    expect(sim.view().newCardStartsOn).toBe(day(startedOn))
    const read = sim.take('read')
    expect(sim.state.runs.at(-1)!.startedOn).toBe(day(startedOn))
    const joins = n === 1
    expect(sim.card(read)).toMatchObject({ joined: joins, canCheckIn: joins })
    if (!joins) {
      expect(sim.card(read).label).toContain('Starts next week.')
      sim.no({ type: 'checkIn', runId: read, date: localDate(sim.now) }, 'dayNotOpen')
      expect(sim.day(startedOn).card(read)).toMatchObject({ joined: true, canCheckIn: true })
    }
  })

  it('leaves a waiting card out of the week that runs before it', () => {
    const { sim, walk } = walking(4)
    sim.day(FIFTH + 2).take('read')
    sim.day(FIFTH + 9)
    expect(sim.view().review!.items.map((i) => i.card.runId)).toEqual([walk])
  })
})

describe('stopping (D29)', () => {
  const stop = (runId: string) => ({ type: 'stopRun' as const, runId })

  it('works on any day; the week stays as short and the next card starts next Monday', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.fullWeek(walk)
    sim.check(walk, 8)
    sim.day(9).ok(stop(walk))
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [], newCardStartsOn: day(15) })
    sim.no(stop(walk), 'unknownRun')
    const read = sim.take('read')
    expect(sim.view()).toMatchObject({ mode: 'waiting', startsOn: day(15) })
    expect(sim.day(15).view().review!.items.map((i) => [i.card.runId, i.decide, i.weeks[0].result])).toEqual([[walk, false, 'short']])
    sim.review()
    expect(sim.result(walk, 8)).toBe('short')
    // The good week before it stays.
    expect(sim.year().challenges).toMatchObject([{ runId: read }, { runId: walk, goodWeeks: 1, state: 'finished' }])
  })

  it('keeps the result of a week that has its goal already', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.live(walk)
    sim.ok(stop(walk))
    expect(sim.view().review!.items[0]).toMatchObject({ decide: false, weeks: [{ result: 'full', earnsBoon: true }] })
    sim.review()
    expect(sim.boons).toBe(2)
  })

  it('counts a card that was stopped before its first check-in as short, also on a Monday', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.ok(stop(walk))
    expect(sim.view().newCardStartsOn).toBe(day(8))
    sim.day(8).review()
    expect(sim.result(walk, 1)).toBe('short')
  })

  it('leaves no week behind for a card that had not started', () => {
    const sim = new Sim({ today: day(3) })
    sim.ok(stop(sim.take('walk')))
    expect(sim.view()).toMatchObject({ mode: 'choose', newCardStartsOn: day(8) })
    const again = sim.take('walk')
    expect(sim.day(8).view().cards.map((c) => c.runId)).toEqual([again])
    expect(sim.day(16).view().review!.weeks).toEqual([day(8)])
  })

  it('leaves the days up to the stop open until the review', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.day(4).ok(stop(walk))
    sim.no({ type: 'checkIn', runId: walk, date: day(4) }, 'dayNotOpen')
    sim.day(9).ok({ type: 'checkIn', runId: walk, date: day(3) })
    sim.no({ type: 'checkIn', runId: walk, date: day(5) }, 'dayNotOpen')
    expect(sim.view().review!.items[0].card).toMatchObject({
      pips: ['missed', 'missed', 'done', 'missed', 'open', 'open', 'open'],
      pastDays: [1, 2, 3, 4].map((n) => ({ date: day(n), can: [n === 3 ? 'undo' : 'checkIn'] })),
    })
  })

  it('leaves the other cards alone', () => {
    const { sim, walk } = walking(4)
    const read = sim.take('read')
    sim.ok(stop(read))
    expect(sim.view()).toMatchObject({ mode: 'running', cards: [{ runId: walk }] })
    sim.live(walk)
    expect(sim.view().review!.items.map((i) => i.card.runId)).toEqual([read, walk])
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
    sim.no({ type: 'reviewWeek', weeks: sim.view().review!.weeks, decisions: [{ runId: walk, next: 'keep', habitScore: 5 }] }, 'habitNotReady')
    sim.review()
    expect(live(sim, walk)[0]).toMatchObject({ askHabit: true, goodWeeksAfter: 10 })
    sim.no({ type: 'reviewWeek', weeks: sim.view().review!.weeks, decisions: [{ runId: walk, next: 'keepGoing' }] }, 'habitScoreNeeded')
    sim.no({ type: 'reviewWeek', weeks: sim.view().review!.weeks, decisions: [{ runId: walk, next: 'keep' }] }, 'habitScoreNeeded')
    sim.no({ type: 'reviewWeek', weeks: sim.view().review!.weeks, decisions: [{ runId: walk, next: 'keep', habitScore: 2 }] }, 'habitNotReady')
    sim.no({ type: 'reviewWeek', weeks: sim.view().review!.weeks, decisions: [{ runId: walk, next: 'keep', habitScore: 9 as 5 }] }, 'invalidInput')
    sim.review({ [walk]: { habitScore: 5 } }) // Give it more time.
    expect(live(sim, walk)[0].askHabit).toBe(false)
    sim.review()
    expect(live(sim, walk)[0]).toMatchObject({ askHabit: true, goodWeeksAfter: 12 })
    sim.review({ [walk]: { next: 'keep', habitScore: 3 } })
    expect(sim.badges).toContain('kept')
    expect(sim.state.runs[0]).toMatchObject({ state: 'kept' })
    expect(sim.view()).toMatchObject({ mode: 'choose', cards: [] })
    expect(sim.year().challenges[0]).toMatchObject({ corner: 'K', stage: 'kept', goodWeeks: 12 })
  })

  it('can finish without answering the habit question', () => {
    const { sim, walk } = walking(9)
    live(sim, walk)
    sim.ok({ type: 'reviewWeek', weeks: sim.view().review!.weeks, decisions: [{ runId: walk, next: 'finish' }] })
  })

})

/** `id` kept today after ten good weeks, with nothing else running. */
const keeping = (id: string) => {
  const sim = new Sim()
  const runId = sim.take(id)
  for (let i = 0; i < 9; i++) sim.fullWeek(runId)
  live(sim, runId)
  sim.review({ [runId]: { next: 'keep', habitScore: 4 } })
  const keptOn = sim.state.runs[0].endedOn!
  return { sim, runId, after: (days: number) => sim.on(addDays(keptOn, days)) }
}

const answer = (runId: string, stillDoing = true) => ({ type: 'keptCheck' as const, runId, stillDoing })

describe('the weekly check on a kept habit (D21)', () => {
  it('comes once a week to someone who only has kept habits', () => {
    const { sim, runId, after } = keeping('walk')
    expect(after(6).view().keptDue).toEqual([])
    sim.no(answer(runId), 'alreadyDone')
    expect(after(7).view()).toMatchObject({ mode: 'choose', keptDue: [{ runId, title: 'Walk' }] })
    sim.ok(answer(runId, false))
    expect(sim.view().keptDue).toEqual([])
    expect(sim.state.runs[0].state).toBe('kept')
    sim.no(answer(runId), 'alreadyDone')
    expect(after(13).view().keptDue).toEqual([])
    expect(after(14).view().keptDue).toHaveLength(1)
    sim.ok(answer(runId))
    // Each answer is filed under the Monday of its week.
    expect(sim.state.keptChecks.map((k) => [k.id, k.stillDoing])).toEqual([
      [`${runId}:${day(78)}`, false], [`${runId}:${day(85)}`, true],
    ])
  })

  it('also comes while a week runs, a card waits, or a review is open', () => {
    const { sim, runId, after } = keeping('walk')
    after(8)
    const read = sim.take('read')
    expect(sim.view()).toMatchObject({ mode: 'waiting', keptDue: [{ runId }] })
    expect(after(14).view()).toMatchObject({ mode: 'running', keptDue: [{ runId }] })
    sim.check(read, 86)
    sim.day(93)
    expect(sim.view()).toMatchObject({ review: { weeks: [day(85)] }, keptDue: [{ runId }] })
    sim.ok(answer(runId))
  })

  it('waits while paused', () => {
    const { sim, runId, after } = keeping('walk')
    after(7).ok({ type: 'startPause', kind: 'health', from: localDate(sim.now) })
    expect(sim.view()).toMatchObject({ mode: 'paused', keptDue: [] })
    sim.no(answer(runId), 'paused')
  })

  it('waits until the last week of the card is over (D52)', () => {
    const { sim, walk } = walking(9)
    live(sim, walk)
    sim.check(walk, 71)
    sim.review({ [walk]: { next: 'keep', habitScore: 4 } })
    expect(sim.card(walk)).toMatchObject({ leaving: 'kept', corner: 10, stage: 'steady' })
    expect(sim.badges).toContain('kept')
    expect(sim.day(84).view()).toMatchObject({ mode: 'choose', cards: [], keptDue: [] })
    expect(sim.day(85).view().keptDue).toMatchObject([{ runId: walk }])
  })

  it('lets a kept challenge be taken again: other limits ignore kept runs', () => {
    const { sim, runId } = keeping('walk')
    expect(sim.take('walk')).not.toBe(runId)
  })
})

describe('a kept fast or workout (D20)', () => {
  it.each([
    ['fast', 'gym'],
    ['gym', 'fast'],
  ])('a kept %s blocks %s until a check says it is no longer done', (kept, other) => {
    const { sim, runId, after } = keeping(kept)
    sim.refuse(other, 'fastAndWorkout')
    after(7).ok(answer(runId, true))
    sim.refuse(other, 'fastAndWorkout')
    after(14).ok(answer(runId, false))
    sim.take(other)
  })

  it('goes by the latest check, and a stopped habit blocks nothing', () => {
    const { sim, runId, after } = keeping('fast')
    after(7).ok(answer(runId, false))
    after(14).ok(answer(runId, true))
    sim.refuse('gym', 'fastAndWorkout')
    sim.ok({ type: 'stopRun', runId })
    sim.take('gym')
  })

  const own = (title: string, workout = false) => ({
    suit: 'body' as const, name: 'own', title, checkType: 'tap' as const, topics: [], food: false, workout,
    evening: false, boonCover: true, standard: { text: 'x', activeDays: 7 as const }, light: { text: 'x', activeDays: 7 as const },
  })

  it.each([
    ['own workout beside a kept fast', 'fast', own('Lift', true)],
    ['own fast beside a kept workout', 'gym', own('Night fast')],
  ])('holds for an %s', (_name, kept, challenge) => {
    const { sim } = keeping(kept)
    sim.ok({ type: 'saveOwn', challenge })
    sim.no(
      { type: 'takeCard', challengeId: sim.state.own[0].id, level: 'standard', safetyPassed: true },
      'fastAndWorkout',
    )
  })

  it('does not let an edit turn a running card into a workout beside a kept fast', () => {
    const { sim } = keeping('fast')
    sim.ok({ type: 'saveOwn', challenge: own('Lift') })
    const id = sim.state.own[0].id
    sim.ok({ type: 'takeCard', challengeId: id, level: 'standard' })
    sim.no({ type: 'saveOwn', id, challenge: own('Lift', true) }, 'fastAndWorkout')
  })
})

describe('your own challenges (D8)', () => {
  const challenge = {
    suit: 'mind' as const, name: 'Guitar', title: 'Practise guitar', checkType: 'tap' as const, topics: [],
    standard: { text: '15 minutes', activeDays: 5 as const }, light: { text: '5 minutes', activeDays: 3 as const },
    food: false, workout: false, evening: false, boonCover: true,
  }
  const save = (patch: object = {}, id?: string) => ({ type: 'saveOwn' as const, challenge: { ...challenge, ...patch }, id })

  it('saves, earns the badge, and works like any other card', () => {
    const sim = new Sim()
    sim.ok(save())
    const own = sim.state.own[0]
    expect(own).toMatchObject({ source: 'own', safety: undefined })
    expect(own.id).toMatch(/^own:/)
    expect(sim.badges).toEqual([])
    expect(engine.allChallenges(sim.state).at(-1)!.id).toBe(own.id)
    sim.ok({ type: 'takeCard', challengeId: own.id, level: 'light' })
    expect(sim.view().cards[0]).toMatchObject({ needed: 3 })
    // The badge comes with the next review (D48).
    expect(sim.day(8).view().review!.newBadges).toEqual(['firstOwn'])
    sim.review()
    expect(sim.badges).toEqual(['firstOwn'])
  })

  it.each([
    [{ title: 'Count calories' }, 'notAllowed'],
    [{ title: 'Eat within 16 hours' }, 'fastTooLong'],
    [{ title: ' ' }, 'invalidInput'],
    [{ name: '' }, 'invalidInput'],
    [{ suit: 'spades' }, 'invalidInput'],
    [{ checkType: 'photo' }, 'invalidInput'],
    [{ standard: { text: 'x', activeDays: 0 } }, 'invalidInput'],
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
    sim.ok(save({ standard: { text: '1 hour', activeDays: 2 } }, id))
    expect(sim.view().cards[0]).toMatchObject({ needed: 5, amount: { text: '15 minutes' } })
    sim.no(save({ title: 'No beer' }, id), 'needsSafetyCheck')
    sim.no(save({}, 'own:nope'), 'unknownChallenge')
    sim.day(8)
    expect(sim.view().cards[0]).toMatchObject({ needed: 2, amount: { text: '1 hour' } })
    expect(sim.view().review!.items[0].weeks[0].needed).toBe(5)
  })

  it('updates a week that has not started', () => {
    const sim = new Sim({ today: day(3) })
    sim.ok(save())
    const id = sim.state.own[0].id
    sim.ok({ type: 'takeCard', challengeId: id, level: 'standard' })
    sim.ok(save({ standard: { text: '1 hour', activeDays: 2 } }, id))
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
  it('does not cover a paused day', () => {
    const sim = new Sim()
    const walk = sim.take('walk')
    sim.ok({ type: 'startPause', kind: 'health', from: day(1), backOn: day(3) })
    sim.day(4).no(sim.cover(walk, 2), 'paused')
  })
})
