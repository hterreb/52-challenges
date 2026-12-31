/** The year plan: D22 to D26, D28, D34, D37, D49, D52, D54, D55, D73 and D93. */
import { describe, expect, it } from 'vitest'
import { library } from '../library'
import { screenOwn } from '../safety'
import type { AppState, CardSetup, Challenge, Command } from '../types'
import { addDays, localDate, mondayOf } from './dates'
import { at, bigEngine, day, Sim } from './fixtures'
import { createEngine } from './index'

/** The Monday of week `n`. */
const week = (n: number) => day((n - 1) * 7 + 1)
const lib = (id: string) => `lib:${id}`

const planned = (sim: Sim) => new Map(sim.year().coming.map((c) => [c.week, c]))
const cardOf = (sim: Sim, n: number) => planned(sim).get(week(n))?.challenge.id
const savedIds = (sim: Sim) => sim.year().saved.map((s) => s.challenge.id)
const running = (sim: Sim) => sim.view().cards.filter((c) => c.joined).map((c) => c.challenge.id)
const plan = (sim: Sim, n: number, id: string, card: Partial<CardSetup> = {}) =>
  sim.ok({ type: 'planCard', week: week(n), challengeId: lib(id), ...card })
/** Goes to the Monday of week `n` and lets every card go on in the review. */
const on = (sim: Sim, n: number, id?: string, next: 'keepGoing' | 'finish' = 'keepGoing') => {
  sim.on(week(n))
  if (sim.view().review) sim.review(id ? { [id]: { next } } : {})
  return sim
}
/** A random year, set up on the Sunday before. Only the first card is chosen. It is now the first Monday. */
const started = (first = 'walk') => {
  const sim = new Sim({ random: true, today: day(0) })
  plan(sim, 1, first)
  const [ask] = sim.view().askSafety
  if (ask) sim.ok({ type: 'answerSafety', runId: ask.runId, suitable: true })
  return { sim: sim.day(1), walk: `run:${week(1)}:${lib(first)}` }
}
/** The real library, with its real words. */
const real = createEngine({ library, screenOwn })
const suitsOf = (cards: { challenge: Challenge }[]) => cards.map((c) => c.challenge.suit)

describe('planning the year (D23, D24)', () => {
  const setUp = (seed: number, hiddenTopics: Challenge['topics'] = []) => {
    const now = at(day(3))
    const start = real.initialState(now)
    const result = real.reduce(start, { type: 'completeSetup', hiddenTopics, country: 'GB', seed }, now)
    if (!result.ok) throw new Error(result.reason)
    const state = real.apply(start, result.changes)
    return { state, now, coming: real.yearView(state, now).coming }
  }

  it('fills every week to the end of the calendar year, without a hidden topic, and asks about each card with a safety check (D73)', () => {
    for (const seed of [1, 2, 3]) {
      const { coming } = setUp(seed, ['prayer', 'money'])
      expect(coming.map((c) => c.week)).toEqual(Array.from({ length: 51 }, (_, i) => week(i + 2)))
      for (const { challenge, needsCheck, canChange } of coming) {
        expect(challenge.topics.some((t) => t === 'prayer' || t === 'money'), challenge.id).toBe(false)
        expect([needsCheck, canChange], challenge.id).toEqual([!!challenge.safety, true])
      }
      expect(coming.some((c) => c.needsCheck), `seed ${seed}`).toBe(true)
    }
  })

  const ALL: Challenge['topics'] = ['alcohol', 'smoking', 'fasting', 'food', 'workouts', 'prayer', 'money', 'phones', 'social']
  const step = (state: AppState, command: Command, now: Date) => {
    const result = real.reduce(state, command, now)
    if (!result.ok) throw new Error(result.reason)
    return real.apply(state, result.changes)
  }

  it('brings no card twice in a year, leaves the last weeks empty instead, and fills them when a topic comes back (D93)', () => {
    const left = library.filter((c) => !c.topics.length).length
    expect(left).toBeLessThan(51)
    for (let seed = 1; seed <= 20; seed++) {
      const { state, now, coming } = setUp(seed, ALL)
      expect(coming.map((c) => c.week), `seed ${seed}`).toEqual(Array.from({ length: left }, (_, i) => week(i + 2)))
      expect(new Set(coming.map((c) => c.challenge.id)).size, `seed ${seed}`).toBe(left)
      expect(coming.some((c) => c.chosen || c.challenge.topics.length), `seed ${seed}`).toBe(false)
      expect(real.yearView(state, now).emptyWeeks).toBe(51 - left)

      const more = real.yearView(step(state, { type: 'updateSettings', patch: { hiddenTopics: ['food'] } }, now), now)
      expect(more.emptyWeeks).toBe(0)
      expect(more.coming.slice(0, left).map((c) => c.challenge.id)).toEqual(coming.map((c) => c.challenge.id))
    }
  })

  it('swaps with the last recommended week when no other card is left (D93)', () => {
    const { state, now, coming } = setUp(1, ALL)
    const [mine, last] = [coming[3]!, coming.at(-1)!]
    const after = real.yearView(step(state, { type: 'swapWeek', week: mine.week }, now), now).coming
    expect(after).toHaveLength(coming.length)
    const cardIn = (monday: string) => after.find((c) => c.week === monday)!.challenge.id
    expect([cardIn(mine.week), cardIn(last.week)]).toEqual([last.challenge.id, mine.challenge.id])
  })

  it('brings a card a second time if the person asks for a random one and none is left, and takes no other week its card (D93)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { state: start, now, coming } = setUp(seed, ALL)
      const cards = (s: AppState) => real.yearView(s, now).coming.map((c) => [c.week, c.challenge.id])
      const last = coming.at(-1)!.week
      const empty = Array.from({ length: real.yearView(start, now).emptyWeeks }, (_, i) => addDays(last, 7 * (i + 1)))
      const ask = (s: AppState, week: string) => step(s, { type: 'swapWeek', week, remove: true }, now)

      const full = empty.reduce(ask, start)
      const view = real.yearView(full, now)
      expect(view.emptyWeeks, `seed ${seed}`).toBe(0)
      expect(cards(full).slice(0, coming.length)).toEqual(cards(start))
      const second = view.coming.slice(coming.length)
      expect(second.some((c) => c.chosen || c.challenge.topics.length), `seed ${seed}`).toBe(false)
      // None comes a third time while others came only once, and none twice within four weeks.
      expect(new Set(second.map((c) => c.challenge.id)).size, `seed ${seed}`).toBe(second.length)
      view.coming.forEach((c, i) => expect(view.coming.slice(i + 1, i + 4).map((x) => x.challenge.id), c.week).not.toContain(c.challenge.id))

      // Another one for the same week, a kept one and a moved one leave the other weeks alone as well.
      const [a, b] = [empty[0]!, empty[2]!]
      const other = ask(full, a)
      expect(cards(other).filter(([week]) => week !== a)).toEqual(cards(full).filter(([week]) => week !== a))
      expect(cards(other)).not.toEqual(cards(full))
      expect(cards(step(full, { type: 'keepWeek', week: a }, now))).toEqual(cards(full))
      const first = coming.find((c) => c.challenge.id === second[0]!.challenge.id)!.week
      expect(cards(step(full, { type: 'keepWeek', week: first }, now))).toEqual(cards(full))
      expect(cards(step(full, { type: 'exchangeWeeks', weeks: [a, b] }, now)).slice(0, coming.length)).toEqual(cards(start))
      expect(real.yearView(step(full, { type: 'exchangeWeeks', weeks: [a, b] }, now), now).emptyWeeks).toBe(0)
    }
  })

  it('gives a week whose safety check had no answer the card of the last week, not an empty week (D93)', () => {
    // Cards with a safety check stay in, but there are fewer cards than weeks.
    const { state, coming } = setUp(1, ['food', 'phones', 'social', 'prayer', 'money'])
    expect(coming.length).toBeLessThan(51)
    const asked = coming.find((c) => c.needsCheck)!
    const other = coming.filter((c) => !c.needsCheck).at(-1)!
    let s = state
    // Every card before it runs for its week and goes.
    for (let monday = week(3); monday <= asked.week; monday = addDays(monday, 7)) {
      const review = real.todayView(s, at(monday)).review!
      const decisions = review.items.map((i) => ({ runId: i.card.runId, next: 'finish' as const }))
      s = step(s, { type: 'reviewWeek', weeks: review.weeks, decisions }, at(monday))
    }
    expect(real.todayView(s, at(asked.week)).cards.map((c) => c.challenge.id)).toEqual([other.challenge.id])
    expect(real.yearView(s, at(asked.week)).coming.map((c) => c.challenge.id)).not.toContain(other.challenge.id)
  })

  it('keeps the suits even over any four weeks, as far as the cards allow', () => {
    // With two big topics left out, one suit has few cards. It must not run out in the middle of the year (D71).
    for (const [hidden, fewest, all] of [[[], 4, 48], [['food'], 4, 48], [['food', 'phones'], 3, 30]] as [Challenge['topics'], number, number][]) {
      for (const seed of [1, 2, 3]) {
        const suits = suitsOf(setUp(seed, hidden).coming)
        const windows = Array.from({ length: suits.length - 3 }, (_, i) => new Set(suits.slice(i, i + 4)).size)
        const name = `seed ${seed}, without ${hidden.join() || 'nothing'}`
        expect(Math.min(...windows), name).toBeGreaterThanOrEqual(fewest)
        expect(windows.filter((n) => n === 4).length, name).toBeGreaterThanOrEqual(all)
      }
    }
  })

  it('has a different card for every week, even without two of the big topics (D71)', () => {
    for (const hidden of [[], ['food', 'phones'], ['food', 'social'], ['phones', 'social']] as Challenge['topics'][]) {
      const ids = setUp(1, hidden).coming.map((c) => c.challenge.id)
      expect(new Set(ids).size, hidden.join()).toBe(ids.length)
    }
  })

  it('leaves a card that the person chose or moved out of the random weeks, and changes no week without a reason', () => {
    for (const hidden of [[], ['food', 'money', 'phones']] as Challenge['topics'][]) {
      for (let seed = 1; seed <= 30; seed++) {
        const first = setUp(seed, hidden)
        const { now } = first
        let { state } = first
        const weeks = first.coming.map((c) => c.week)
        const pool = [...new Set(first.coming.map((c) => c.challenge.id))]
        const cardsNow = () => real.yearView(state, now).coming.map((c) => c.challenge.id)
        for (let step = 0; step < 4; step++) {
          const name = `seed ${seed}, step ${step}, without ${hidden.join() || 'nothing'}`
          const before = cardsNow()
          // Fixed, but spread over all weeks and cards.
          const [a, b] = [(seed * 7919 + step * 17) % weeks.length, (seed * 104729 + step * 31 + 1) % weeks.length]
          const move = step % 2 === 1 && a !== b
          const [mine, to] = move ? [before[a], b] : [pool[(seed * 31 + step * 13) % pool.length], a]
          const result = real.reduce(
            state,
            move ? { type: 'exchangeWeeks', weeks: [weeks[a], weeks[b]] } : { type: 'planCard', week: weeks[a], challengeId: mine },
            now,
          )
          if (!result.ok) throw new Error(result.reason)
          state = real.apply(state, result.changes)

          const cards = cardsNow()
          const chosen = new Set(state.plan.filter((w) => !w.deleted && w.chosen).map((w) => w.id))
          const isRandom = (n: number) => !chosen.has(weeks[n])
          const isTwice = (list: string[], id: string) => list.indexOf(id) !== list.lastIndexOf(id)
          expect([cards[to], isRandom(to)], name).toEqual([mine, false])
          // While a card is left over, chance uses no card twice.
          if (pool.some((id) => !cards.includes(id))) {
            expect(cards.filter((id, n) => isRandom(n) && isTwice(cards, id)), name).toEqual([])
          }
          // Only a random card that is there twice may leave its week.
          const expected = [...before]
          expected[to] = mine
          if (move) expected[a] = before[b]
          for (const [n, id] of expected.entries()) {
            if (cards[n] !== id) expect([isRandom(n), isTwice(expected, id)], name).toEqual([true, true])
          }
        }
      }
    }
  })

  it('is the same for the same seed and another one for another', () => {
    const ids = (seed: number) => setUp(seed).coming.map((c) => c.challenge.id)
    expect(ids(1)).toEqual(ids(1))
    expect(ids(1)).not.toEqual(ids(2))
  })

  it('takes the seed from the time of set-up and stores it', () => {
    const sim = new Sim(false)
    sim.no({ type: 'completeSetup', hiddenTopics: [], country: 'GB', seed: 0.5 }, 'invalidInput')
    sim.ok({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
    expect(sim.state.settings.planSeed).toBe(sim.now.getTime())
  })

  it('starts at once on a Monday, and waits for the Monday on any other day', () => {
    const monday = new Sim({ random: true })
    expect(monday.view()).toMatchObject({ mode: 'running', cards: [{ joined: true, canCheckIn: expect.any(Boolean) }] })
    const sunday = new Sim({ random: true, today: day(7) })
    const [first] = sunday.year().coming
    expect(sunday.view()).toMatchObject({
      mode: 'waiting', startsOn: week(2), next: { week: week(2), what: 'starts' }, cards: [{ joined: false, challenge: { id: first.challenge.id } }],
    })
    expect(running(sunday.on(week(2)))).toEqual([first.challenge.id])
  })

  it('names an own amount in the label of a card that waits', () => {
    const sunday = new Sim({ random: true, today: day(7) })
    plan(sunday, 2, 'walk', { level: 'own', ownAmount: { text: '45 minutes' } })
    expect(sunday.view().cards[0]).toMatchObject({ amount: { text: '45 minutes' }, label: expect.stringContaining('45 minutes') })
  })

  it('says so when no card is left', () => {
    const sim = new Sim()
    expect(sim.view()).toMatchObject({ mode: 'choose', next: { what: 'nothing' }, cards: [] })
    sim.no({ type: 'swapWeek', week: week(2) }, 'noOtherCard')
    plan(sim, 2, 'walk')
    sim.no({ type: 'swapWeek', week: week(2) }, 'noOtherCard')
  })
})

describe('changing the plan (D23)', () => {
  it('takes a chosen card with its level, amount, cue and detail, and starts it so', () => {
    const { sim, walk } = started()
    const cue = { text: 'After dinner', time: '19:00' }
    plan(sim, 2, 'pray', { level: 'own', ownAmount: { text: 'Two minutes' }, cue, detail: ' Compline ' })
    expect(planned(sim).get(week(2))).toMatchObject({ amount: { text: 'Two minutes', activeDays: 7 }, cue, detail: 'Compline' })
    on(sim, 2, walk, 'finish')
    expect(sim.view().cards).toMatchObject([{ challenge: { id: lib('pray') }, level: 'own', amount: { text: 'Two minutes' }, cue, detail: 'Compline' }])
  })

  it('shows no difference between a random and a chosen card', () => {
    const { sim } = started()
    plan(sim, 3, 'read')
    const { coming } = sim.year()
    expect(new Set(coming.map((c) => Object.keys(c).sort().join())).size).toBe(1)
  })

  it('checks the words and the number of an own amount', () => {
    const { sim } = started()
    const own = (id: string, ownAmount: CardSetup['ownAmount']) =>
      ({ type: 'planCard', week: week(3), challengeId: lib(id), level: 'own', ownAmount }) as const
    sim.no(own('fast', { text: 'longer', target: 14, unit: 'hours' }), 'fastTooLong')
    sim.no(own('veg', { text: '500 calories' }), 'notAllowed')
    sim.no(own('veg', undefined), 'invalidInput')
    sim.no({ ...own('veg', { text: 'x' }), cue: { text: 'x', time: '25:00' } }, 'invalidInput')
    // An own amount can bring in a check of its own (D8).
    sim.ok(own('read', { text: 'no beer' }))
    expect(planned(sim).get(week(3))!.needsCheck).toBe(true)
  })

  it('puts another random card in a week, and never one that was swapped away there', () => {
    const { sim } = started()
    const seen = [cardOf(sim, 5)]
    for (let i = 0; i < 6; i++) {
      sim.ok({ type: 'swapWeek', week: week(5) })
      const next = cardOf(sim, 5)
      expect(seen).not.toContain(next)
      seen.push(next)
    }
    // The other weeks keep their cards, unless one of them came twice.
    expect(sim.year().coming).toHaveLength(51)
  })

  it('puts a recommendation in the place of a card that the person takes out of a week (D90)', () => {
    const { sim } = started()
    sim.ok({ type: 'keepWeek', week: week(5) })
    const before = cardOf(sim, 5)
    sim.ok({ type: 'swapWeek', week: week(5), remove: true })
    expect(cardOf(sim, 5)).not.toBe(before)
    expect(planned(sim).get(week(5))!.chosen).toBe(false)
  })

  it('counts a recommended card as chosen once the person keeps it or swaps it (D74)', () => {
    const { sim } = started()
    const before = planned(sim).get(week(5))!
    expect(before.chosen).toBe(false)
    sim.ok({ type: 'keepWeek', week: week(5) })
    // Nothing else about the week changes.
    expect(planned(sim).get(week(5))).toEqual({ ...before, chosen: true })
    sim.ok({ type: 'swapWeek', week: week(6) })
    expect(planned(sim).get(week(6))!.chosen).toBe(true)
    expect(planned(sim).get(week(7))!.chosen).toBe(false)
    // Chance picked it, so a card with a safety check is not chosen until the person keeps it (D73).
    let swapped = planned(sim).get(week(6))!
    for (let i = 0; i < 160 && !swapped.needsCheck; i++) {
      sim.ok({ type: 'swapWeek', week: week(6) })
      swapped = planned(sim).get(week(6))!
    }
    expect(swapped).toMatchObject({ needsCheck: true, chosen: false })
    sim.ok({ type: 'keepWeek', week: week(6) })
    expect(planned(sim).get(week(6))).toMatchObject({ needsCheck: true, chosen: true })
    sim.no({ type: 'keepWeek', week: week(1) }, 'weekStarted')
    sim.no({ type: 'keepWeek', week: week(105) }, 'invalidDates')
  })

  it('comes round again once every card was swapped away', () => {
    const { sim } = started()
    for (let i = 0; i < 160; i++) sim.ok({ type: 'swapWeek', week: week(5) })
  })

  it('exchanges two weeks with everything that belongs to the cards', () => {
    const { sim } = started()
    plan(sim, 3, 'make', { level: 'light', cue: { text: 'After work' } })
    const other = cardOf(sim, 9)
    sim.ok({ type: 'exchangeWeeks', weeks: [week(3), week(9)] })
    expect(cardOf(sim, 3)).toBe(other)
    expect(planned(sim).get(week(9))).toMatchObject({ challenge: { id: lib('make') }, level: 'light', cue: { text: 'After work' } })
    sim.no({ type: 'exchangeWeeks', weeks: [week(3), week(3)] }, 'invalidDates')
  })

  it('changes no week after its first check-in, moves no card of the running week, and changes none outside the year', () => {
    const { sim, walk } = started()
    sim.no({ type: 'exchangeWeeks', weeks: [week(1), week(3)] }, 'weekStarted')
    sim.check(walk, 1)
    for (const [date, reason] of [
      [week(1), 'weekStarted'], [week(0), 'weekStarted'], [week(105), 'invalidDates'], [day(9), 'invalidDates'], ['soon', 'invalidDates'],
    ] as const) {
      sim.no({ type: 'planCard', week: date, challengeId: lib('read') }, reason)
      sim.no({ type: 'exchangeWeeks', weeks: [date, week(3)] }, reason)
    }
    sim.no({ type: 'swapWeek', week: week(105) }, 'invalidDates')
    sim.no({ type: 'planCard', week: week(3), challengeId: lib('none') }, 'unknownChallenge')
    sim.no({ type: 'planCard', week: week(3), challengeId: lib('walk') }, 'alreadyRunning')
  })

  it('swaps the card of the running week until its first check-in', () => {
    const { sim, walk } = started()
    sim.day(2)
    expect(sim.card(walk).canSwap).toBe(true)
    sim.ok({ type: 'swapWeek', week: week(1) })
    const [card] = sim.view().cards
    expect(card).toMatchObject({ joined: true, canSwap: true })
    expect(card.challenge.id).not.toBe(lib('walk'))
    // The first card never ran, and the first day of the new one is still open.
    expect(sim.year().challenges.map((c) => c.runId)).toEqual([card.runId])
    expect(card.pastDays.map((d) => d.date)).toEqual([day(1)])
    if (card.amount.asks) sim.ok({ type: 'changeDetail', runId: card.runId, detail: 'x' })
    sim.ok({ type: 'checkIn', runId: card.runId, date: day(1) })
    expect(sim.view().cards[0].canSwap).toBe(false)
    sim.no({ type: 'swapWeek', week: week(1) }, 'weekStarted')
    // Taken back, it can be swapped again.
    sim.ok({ type: 'undoCheckIn', runId: card.runId, date: day(1) })
    sim.ok({ type: 'swapWeek', week: week(1) })
  })

  it('takes a chosen card in the running week until its first check-in, set as for a week to come', () => {
    const { sim } = started()
    const cue = { text: 'After lunch' }
    sim.day(2)
    plan(sim, 1, 'pray', { level: 'light', cue, detail: 'Compline' })
    const [card] = sim.view().cards
    expect(sim.view().cards).toHaveLength(1)
    expect(card).toMatchObject({ challenge: { id: lib('pray') }, joined: true, level: 'light', cue, detail: 'Compline', canCheckIn: true, canSwap: true })
    // The first card never ran, and Monday is still open.
    expect(sim.year().challenges.map((c) => c.runId)).toEqual([card.runId])
    expect(sim.view().askSafety).toEqual([])
    expect(sim.year().coming.map((c) => c.challenge.id)).not.toContain(lib('pray'))
    sim.no({ type: 'planCard', week: week(1), challengeId: lib('pray') }, 'alreadyRunning')
    sim.ok({ type: 'checkIn', runId: card.runId, date: day(1) })
    sim.no({ type: 'planCard', week: week(1), challengeId: lib('read') }, 'weekStarted')
    // It started light, so the week earns its boon (D4).
    for (let n = 2; n <= 7; n++) sim.check(card.runId, n)
    const before = sim.boons
    sim.review()
    expect(sim.boons).toBe(before + 1)
  })

  it('can go back to the first card of the running week', () => {
    const { sim, walk } = started()
    plan(sim, 1, 'read')
    plan(sim, 1, 'walk')
    expect(sim.view().cards.map((c) => c.runId)).toEqual([walk])
    sim.check(walk, 1)
  })

  it('cannot swap or replace a card in its second week', () => {
    const { sim, walk } = started()
    on(sim, 2)
    expect(sim.card(walk).canSwap).toBe(false)
    sim.no({ type: 'swapWeek', week: week(2) }, 'weekStarted')
    sim.no({ type: 'planCard', week: week(2), challengeId: lib('read') }, 'weekStarted')
  })

  it('replaces a hidden card in every coming week, and in no other', () => {
    const { sim } = started()
    plan(sim, 3, 'read')
    plan(sim, 7, 'read')
    const before = planned(sim)
    sim.ok({ type: 'hideChallenge', challengeId: lib('read') })
    const after = planned(sim)
    expect(after.size).toBe(51)
    for (const [monday, card] of after) {
      expect(card.challenge.id).not.toBe(lib('read'))
      if (before.get(monday)!.challenge.id !== lib('read')) expect(card).toEqual(before.get(monday))
    }
  })

  it('puts every week back after “Undo”, and random cards stay random', () => {
    const { sim } = started()
    plan(sim, 3, 'read')
    plan(sim, 7, 'read')
    const random = [...planned(sim).values()].find((c) => c.week > week(3) && c.challenge.id !== lib('read'))!.challenge.id
    for (const id of [lib('read'), random]) {
      const before = sim.state
      sim.ok({ type: 'hideChallenge', challengeId: id })
      sim.ok({ type: 'unhideChallenge', challengeId: id, restore: { plan: before.plan, saved: before.saved } })
      const cards = (plan: typeof before.plan) =>
        plan.filter((w) => !w.deleted).map(({ updatedAt: _, ...w }) => w).sort((a, b) => a.id.localeCompare(b.id))
      expect(cards(sim.state.plan)).toEqual(cards(before.plan))
      expect(sim.state.saved.filter((s) => !s.deleted)).toEqual(before.saved.filter((s) => !s.deleted))
      expect(sim.state.settings.hiddenChallenges).toEqual([])
    }
  })

  it('replaces a hidden topic too, but lets the person plan such a card afterwards', () => {
    const { sim } = started()
    plan(sim, 3, 'veg')
    sim.ok({ type: 'updateSettings', patch: { hiddenTopics: ['food', 'money'] } })
    expect(sim.year().coming).toHaveLength(51)
    for (const { challenge } of sim.year().coming) expect(challenge.topics).not.toContain('food')
    plan(sim, 3, 'veg')
    sim.ok({ type: 'updateSettings', patch: { hiddenTopics: ['food'], country: 'IE' } })
    expect(cardOf(sim, 3)).toBe(lib('veg'))
  })

  const own = {
    suit: 'mind' as const, name: 'Guitar', title: 'Guitar', checkType: 'tap' as const, topics: [], food: false, workout: false,
    evening: false, boonCover: true, standard: { text: 'x', activeDays: 7 as const }, light: { text: 'y', activeDays: 7 as const },
  }
  it('plans an own card, and fills its week again when it is deleted', () => {
    const { sim } = started()
    sim.ok({ type: 'saveOwn', challenge: own })
    const { id } = sim.state.own[0]
    sim.ok({ type: 'planCard', week: week(3), challengeId: id })
    expect(cardOf(sim, 3)).toBe(id)
    sim.ok({ type: 'deleteOwn', id })
    expect(sim.year().coming).toHaveLength(51)
    expect(sim.year().coming.map((c) => c.challenge.id)).not.toContain(id)
  })

  it('asks again when an own card that was cleared gets another check', () => {
    const { sim } = started()
    sim.ok({ type: 'saveOwn', challenge: { ...own, title: 'No beer' } })
    const { id } = sim.state.own[0]
    sim.ok({ type: 'planCard', week: week(2), challengeId: id })
    sim.ok({ type: 'answerSafety', runId: sim.view().askSafety[0].runId, suitable: true })
    expect(sim.view().askSafety).toEqual([])
    sim.ok({ type: 'saveOwn', id, challenge: { ...own, title: 'No cigar' } })
    expect(sim.view().askSafety).toMatchObject([{ kinds: ['smoking'] }])
  })
})

describe('Monday (D25)', () => {
  it('starts the planned card by itself when no other card runs, without a write', () => {
    const { sim, walk } = started()
    const next = cardOf(sim, 2)
    sim.day(3).ok({ type: 'stopRun', runId: walk })
    expect(sim.view()).toMatchObject({ mode: 'waiting', next: { what: 'starts', card: { challenge: { id: next } } } })
    const stored = JSON.stringify(sim.state)
    sim.on(week(2))
    expect(running(sim)).toEqual([next])
    expect(JSON.stringify(sim.state)).toBe(stored)
  })

  it('saves a random card for later when a card goes on, and says so before and after', () => {
    const { sim, walk } = started()
    const next = cardOf(sim, 2)
    sim.live(walk)
    expect(sim.view().next).toMatchObject({ week: week(2), what: 'makesRoom', makesRoom: { challenge: { id: next }, to: 'saved' } })
    on(sim, 2)
    expect(running(sim)).toEqual([lib('walk')])
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: next }, to: 'saved', told: true })
    expect(savedIds(sim)).toEqual([next])
    // Said in this week only.
    expect(on(sim, 3).view().madeRoom?.challenge.id).not.toBe(next)
  })

  it('knows that no review has said it yet when a check-in took the week', () => {
    const { sim, walk } = started()
    sim.live(walk)
    sim.on(week(2)).check(walk, 8)
    expect(sim.view().madeRoom).toBeDefined()
    expect(sim.view().madeRoom?.told).toBeUndefined()
    sim.review()
    expect(sim.view().madeRoom?.told).toBe(true)
  })

  it('answers what Monday brings for each answer to the review, and changes nothing', () => {
    const { sim, walk } = started()
    const next = cardOf(sim, 2)
    sim.live(walk)
    const ask = (answer: 'keepGoing' | 'finish') => bigEngine.nextWeek(sim.state, sim.now, [{ runId: walk, next: answer }])
    expect(ask('keepGoing')).toMatchObject({ week: week(2), what: 'makesRoom' })
    expect(ask('finish')).toMatchObject({ week: week(2), what: 'starts', card: { challenge: { id: next } } })
    expect(bigEngine.nextWeek(sim.state, sim.now)).toMatchObject({ what: 'makesRoom' })
    expect(bigEngine.nextWeek(new Sim(false).state, sim.now)).toBeUndefined()
    // On the Monday itself the answer counts for the week that has begun (D52).
    sim.on(week(2))
    expect(ask('finish')).toMatchObject({ week: week(2), what: 'starts', card: { canChange: false } })
    sim.check(walk, 8)
    expect(ask('finish')).toMatchObject({ week: week(3), what: 'starts' })
  })

  it('puts a saved card back first, as it was set', () => {
    const { sim } = started()
    const next = cardOf(sim, 2)!
    on(sim, 2)
    expect(savedIds(sim)).toEqual([next])
    // The next open week takes it.
    sim.ok({ type: 'swapWeek', week: week(8) })
    expect(cardOf(sim, 8)).toBe(next)
    expect(savedIds(sim)).toEqual([])
  })

  it('takes a card out of “saved for later” into a week, with its level and cue', () => {
    const { sim } = started()
    const next = cardOf(sim, 2)!
    on(sim, 2)
    sim.ok({ type: 'planCard', week: week(5), challengeId: next })
    expect(cardOf(sim, 5)).toBe(next)
    expect(savedIds(sim)).toEqual([])
  })

  it('does not count a stopped card’s week as free (D29)', () => {
    const { sim, walk } = started()
    sim.day(1).ok({ type: 'stopRun', runId: walk })
    expect(running(sim)).toEqual([])
    expect(sim.view()).toMatchObject({ mode: 'waiting', startsOn: week(2) })
  })

  it('does not depend on when or how often the app was opened', () => {
    const daily = started().sim
    const once = started().sim
    for (const sim of [daily, once]) {
      plan(sim, 2, 'read')
      plan(sim, 4, 'fast')
      sim.ok({ type: 'startPause', kind: 'health', from: day(15), backOn: day(30) })
    }
    for (let n = 1; n <= 70; n++) {
      // Every day the result is written down.
      daily.state = bigEngine.catchUp(daily.state, daily.day(n).now)
    }
    once.day(70)
    expect(once.year()).toEqual(daily.year())
    expect(once.view()).toEqual(daily.view())
    expect(bigEngine.catchUp(once.state, once.now).plan.map((w) => [w.id, w.challengeId, w.outcome]).sort()).toEqual(
      daily.state.plan.map((w) => [w.id, w.challengeId, w.outcome]).sort(),
    )
  })

  it('is the same on two phones with the same data, down to the records', () => {
    const { sim } = started()
    const phone = () => Object.assign(new Sim(false), { state: structuredClone(sim.state) })
    const [a, b] = [phone(), phone()]
    a.state = bigEngine.catchUp(a.state, a.day(15).now)
    b.state = bigEngine.catchUp(b.state, b.day(21).now)
    expect(a.state).toEqual(b.state)
    expect(a.state.plan).toHaveLength(52)
  })
})

describe('a late answer (D52)', () => {
  const late = () => {
    const { sim, walk } = started()
    plan(sim, 2, 'read')
    sim.live(walk)
    return { sim: sim.day(10), walk }
  }

  it('leaves the planned card waiting until the review is answered', () => {
    const { sim, walk } = late()
    expect(running(sim)).toEqual([lib('walk')])
    expect(sim.view()).toMatchObject({ madeRoom: undefined, next: { week: week(2) } })
    sim.review({ [walk]: { next: 'finish' } })
    // It starts for this week at once, and its past days are open.
    const [card] = sim.view().cards
    expect(card).toMatchObject({ challenge: { id: lib('read') }, joined: true, pastDays: [{ date: day(8) }, { date: day(9) }] })
    sim.ok({ type: 'checkIn', runId: card.runId, date: day(8) })
    expect(sim.result(card.runId, 8)).toBeUndefined()
  })

  it('makes room when the card goes on', () => {
    const { sim } = late()
    sim.review()
    expect(running(sim)).toEqual([lib('walk')])
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: lib('read') }, to: week(3) })
  })

  it('makes room with the first check-in, and the answer then counts from the next Monday', () => {
    const { sim, walk } = late()
    sim.ok({ type: 'checkIn', runId: walk, date: day(10) })
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: lib('read') }, to: week(3) })
    sim.review({ [walk]: { next: 'finish' } })
    expect(running(sim)).toEqual([lib('walk')])
    expect(running(sim.on(week(3)))).toEqual([lib('read')])
  })

  it('gives the week back when that check-in is undone', () => {
    const { sim, walk } = late()
    sim.ok({ type: 'checkIn', runId: walk, date: day(10) })
    sim.ok({ type: 'undoCheckIn', runId: walk, date: day(10) })
    sim.review({ [walk]: { next: 'finish' } })
    expect(running(sim)).toEqual([lib('read')])
    // It has had its turn, so it does not come again next week.
    expect(cardOf(sim, 3)).not.toBe(lib('read'))
  })

  it('starts the planned card when the running one turns out not to be suitable before its first check-in', () => {
    const { sim, walk: fast } = started('fast')
    plan(sim, 2, 'read')
    sim.live(fast)
    sim.ok({ type: 'startPause', kind: 'health', from: day(8), backOn: day(9) })
    sim.day(9)
    if (sim.view().review) sim.review()
    sim.ok({ type: 'answerSafety', runId: fast, suitable: false })
    if (sim.view().review) sim.review()
    expect(running(sim)).toEqual([lib('read')])
    expect(sim.result(fast, 1)).toBe('full')
    expect(sim.year().details[1].cards.map((c) => c.runId)).toEqual([sim.view().cards[0].runId])
  })

  it('ends the week when that card had a check-in in it', () => {
    const { sim, walk: fast } = started('fast')
    sim.check(fast, 1)
    sim.day(2).ok({ type: 'startPause', kind: 'health', from: day(2), backOn: day(3) })
    sim.day(3).ok({ type: 'answerSafety', runId: fast, suitable: false })
    expect(sim.view()).toMatchObject({ mode: 'waiting', startsOn: week(2) })
  })
})

describe('an open slot (D26)', () => {
  /** Four good weeks of walking, now the Sunday before week 5, with `id` planned for it. */
  const steady = (id: string, first = 'walk') => {
    const { sim, walk: run } = started(first)
    for (let i = 0; i < 3; i++) sim.fullWeek(run)
    sim.live(run)
    plan(sim, 5, id)
    const decisions = [{ runId: run, next: 'keepGoing' as const }]
    const review = (add?: string) => ({ type: 'reviewWeek' as const, weeks: sim.view().review!.weeks, decisions, add })
    return { sim, run, review, offer: () => bigEngine.nextWeek(sim.state, sim.now, decisions) }
  }

  it('offers the card of the next week, which joins if the person adds it', () => {
    const { sim, offer, review } = steady('read')
    expect(offer()).toMatchObject({ week: week(5), what: 'offer', card: { challenge: { id: lib('read') } }, makesRoom: { to: week(6) } })
    sim.ok(review(lib('read')))
    expect(sim.view().next).toMatchObject({ what: 'joins' })
    expect(running(sim.on(week(5)))).toEqual([lib('read'), lib('walk')])
  })

  it('makes room after “Not yet”, and offers nothing before four good weeks', () => {
    const { sim, review } = steady('read')
    sim.ok(review())
    expect(sim.view().next).toMatchObject({ what: 'makesRoom' })
    expect(running(sim.on(week(5)))).toEqual([lib('walk')])
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: lib('read') }, to: week(6) })
    const early = started()
    early.sim.live(early.walk)
    expect(early.sim.view().next!.what).toBe('makesRoom')
  })

  it('offers another random card when the planned one would clash or already runs', () => {
    for (const [first, second] of [['veg', 'meat'], ['veg', 'veg']]) {
      const { sim, offer, review } = steady('read', first)
      if (first === second) {
        // Planned while it did not run yet.
        sim.state = { ...sim.state, plan: sim.state.plan.map((w) => (w.id === week(5) ? { ...w, challengeId: lib('veg') } : w)) }
      } else plan(sim, 5, second)
      const { what, card } = offer()!
      expect(what).toBe('offer')
      expect(card!.challenge.food || card!.challenge.safety).toBeFalsy()
      sim.no(review(lib(second)), 'reviewChanged')
      sim.ok(review(card!.challenge.id))
      expect(running(sim.on(week(5)))).toEqual([card!.challenge.id, lib(first)])
      if (first !== second) expect(cardOf(sim, 6)).toBe(lib(second))
    }
  })

  it('adds no card whose safety check has no answer yet', () => {
    const { sim, review } = steady('alcohol')
    sim.no(review(lib('alcohol')), 'needsSafetyCheck')
    sim.ok({ type: 'answerSafety', runId: `run:${week(5)}:${lib('alcohol')}`, suitable: true })
    sim.ok(review(lib('alcohol')))
    expect(running(sim.on(week(5)))).toEqual([lib('alcohol'), lib('walk')])
  })

  it('joins the running week when the review is answered late', () => {
    const { sim, review } = steady('read')
    sim.on(week(5))
    sim.day(4 * 7 + 3).ok(review(lib('read')))
    expect(running(sim)).toEqual([lib('read'), lib('walk')])
  })

  it('swaps a card that was added for one that fits beside the others', () => {
    const { sim, review } = steady('read', 'veg')
    sim.ok(review(lib('read')))
    sim.on(week(5))
    for (let i = 0; i < 12; i++) {
      sim.ok({ type: 'swapWeek', week: week(5) })
      const [added, first] = sim.view().cards
      expect(first.challenge.id).toBe(lib('veg'))
      expect(added.challenge.food).toBe(false)
    }
  })

  it('takes a chosen card in place of one that was added, if it fits beside the others (D17, D20)', () => {
    for (const [first, clashes, reason] of [['veg', 'meat', 'oneFoodCard'], ['gym', 'fast', 'fastAndWorkout']] as const) {
      const { sim, run, review } = steady('read', first)
      sim.ok(review(lib('read')))
      sim.on(week(5))
      sim.no({ type: 'planCard', week: week(5), challengeId: lib(clashes) }, reason)
      plan(sim, 5, 'make')
      expect(running(sim)).toEqual([lib('make'), lib(first)])
      expect(sim.card(run).goodWeeks).toBe(4)
    }
  })

  it('brings a kept habit back next Monday, and the planned card makes room (D34)', () => {
    const { sim, walk } = started()
    for (let i = 0; i < 9; i++) sim.fullWeek(walk)
    sim.live(walk)
    sim.review({ [walk]: { next: 'keep', habitScore: 5 } })
    const no = () => sim.ok({ type: 'keptCheck', runId: walk, stillDoing: false })
    sim.day(77 + 7)
    no()
    sim.day(77 + 14)
    no()
    const back = sim.view().bringBack
    // The card of these weeks is not steady yet, so there is no slot. Without it there is.
    expect(back).toEqual([])
    sim.ok({ type: 'stopRun', runId: sim.view().cards[0].runId })
    expect(sim.view().bringBack).toMatchObject([{ challengeId: lib('walk') }])
    sim.ok({ type: 'bringBack', runId: walk })
    expect(sim.view().next).toMatchObject({ what: 'starts', card: { challenge: { id: lib('walk') } } })
    sim.on(addDays(mondayOf(localDate(sim.now)), 7))
    expect(running(sim)).toEqual([lib('walk')])
  })
})

describe('a safety check before the start (D24)', () => {
  const asked = (sim: Sim) => sim.view().askSafety.map((a) => [a.challenge.id, a.startsOn])
  const withFast = () => {
    const { sim, walk } = started()
    plan(sim, 3, 'fast')
    const run = `run:${week(3)}:${lib('fast')}`
    return { sim, walk, run }
  }

  it('is asked from the Monday before on, and not earlier', () => {
    const { sim } = withFast()
    expect(asked(sim.day(7))).toEqual([])
    expect(planned(sim).get(week(3))!.needsCheck).toBe(true)
    expect(sim.day(8).view().askSafety).toMatchObject([{ runId: `run:${week(3)}:${lib('fast')}`, startsOn: week(3), kinds: ['fasting'] }])
  })

  it('keeps only that this start is cleared', () => {
    const { sim, walk, run } = withFast()
    on(sim, 2).ok({ type: 'answerSafety', runId: run, suitable: true })
    expect(asked(sim)).toEqual([])
    const stored = sim.state.plan.find((w) => w.id === week(3))!
    expect(Object.keys(stored).filter((k) => stored[k as keyof typeof stored] !== undefined).sort()).toEqual([
      'challengeId', 'chosen', 'cleared', 'id', 'level', 'updatedAt',
    ])
    expect(sim.state.clearances).toEqual([])
    expect(running(on(sim, 3, walk, 'finish'))).toEqual([lib('fast')])
  })

  it('hides a card that is not suitable, and a random one takes the week', () => {
    const { sim, run } = withFast()
    sim.day(8).ok({ type: 'answerSafety', runId: run, suitable: false })
    expect(sim.state.settings.hiddenChallenges).toEqual([lib('fast')])
    expect(cardOf(sim, 3)).not.toBe(lib('fast'))
    expect(asked(sim)).toEqual([])
    expect(savedIds(sim)).toEqual([])
  })

  it('starts a random card without an answer, asks once more, then saves the card and stops asking (D55)', () => {
    const { sim, walk } = withFast()
    on(sim, 3, walk, 'finish')
    const [random] = sim.view().cards
    expect(random.challenge.safety).toBeUndefined()
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: lib('fast') }, to: week(4) })
    // Once more, for the next week.
    expect(asked(sim)).toEqual([[lib('fast'), week(4)]])
    sim.on(week(4))
    if (sim.view().review) sim.review({ [random.runId]: { next: 'finish' } })
    expect(savedIds(sim)).toContain(lib('fast'))
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: lib('fast') }, to: 'saved' })
    for (let n = 4; n < 10; n++) expect(asked(sim.on(week(n)))).toEqual([])
    // Planned again, it is asked again.
    plan(sim, 10, 'fast')
    expect(asked(sim)).toEqual([[lib('fast'), week(10)]])
  })

  describe('of a card that was chosen in its own week (D23, D32)', () => {
    const chosen = (id: string) => {
      const { sim } = started()
      sim.day(2)
      plan(sim, 1, id)
      return { sim, run: `run:${week(1)}:${lib(id)}` }
    }

    it('blocks every check-in until it is answered, and then the days since Monday are open', () => {
      const { sim, run } = chosen('fast')
      expect(asked(sim)).toEqual([[lib('fast'), week(1)]])
      expect(sim.card(run)).toMatchObject({ joined: true, waitsForSafety: true, canCheckIn: false, canRest: false, pastDays: [] })
      for (const date of [day(1), day(2)]) sim.no({ type: 'checkIn', runId: run, date }, 'needsSafetyCheck')
      sim.ok({ type: 'answerSafety', runId: run, suitable: true })
      expect(asked(sim)).toEqual([])
      for (const date of [day(1), day(2)]) sim.ok({ type: 'checkIn', runId: run, date })
      // What was answered is stored nowhere (D24).
      expect(sim.state.clearances).toEqual([])
      expect(sim.state.runs.find((r) => r.id === run)!.asksFirst).toBeUndefined()
    })

    it('gives the week to another card if it is not suitable', () => {
      const { sim, run } = chosen('fast')
      sim.ok({ type: 'answerSafety', runId: run, suitable: false })
      expect(sim.state.settings.hiddenChallenges).toEqual([lib('fast')])
      const [card] = sim.view().cards
      expect(card).toMatchObject({ joined: true, canSwap: true })
      expect(card.challenge.safety).toBeUndefined()
      expect(card.runId).toContain(week(1))
      expect(asked(sim)).toEqual([])
    })

    it('stays open over the Monday, and the review waits for it', () => {
      const { sim, run } = chosen('fast')
      sim.on(week(2))
      expect(sim.view().review).toBeUndefined()
      expect(asked(sim)).toEqual([[lib('fast'), week(1)]])
      sim.ok({ type: 'answerSafety', runId: run, suitable: true })
      expect(sim.view().review?.weeks).toEqual([week(1)])
    })

    it('is asked once when a pause came in between', () => {
      const { sim, run } = chosen('fast')
      sim.ok({ type: 'startPause', kind: 'health', from: day(2), backOn: day(4) })
      expect(asked(sim)).toEqual([])
      expect(asked(sim.day(4))).toEqual([[lib('fast'), week(1)]])
      sim.ok({ type: 'answerSafety', runId: run, suitable: true })
      expect(asked(sim)).toEqual([])
      sim.ok({ type: 'checkIn', runId: run, date: day(4) })
    })

    it('only advises for a workout', () => {
      const { sim, run } = chosen('gym')
      expect(asked(sim)).toEqual([[lib('gym'), week(1)]])
      sim.ok({ type: 'checkIn', runId: run, date: day(2) })
    })
  })

  describe('of a card that chance picked (D73)', () => {
    /** The first card with a check that chance planned, and the Monday before it. */
    const byChance = (kind: string) => {
      for (let seed = 1; seed < 60; seed++) {
        const now = at(day(1))
        const start = real.initialState(now)
        const result = real.reduce(start, { type: 'completeSetup', hiddenTopics: [], country: 'GB', seed }, now)
        if (!result.ok) throw new Error(result.reason)
        const state = real.apply(start, result.changes)
        const card = real.yearView(state, now).coming.find((c) => c.challenge.safety === kind)
        if (card) return { state, card, id: card.challenge.id, run: `run:${card.week}:${card.challenge.id}`, before: at(addDays(card.week, -7)) }
      }
      throw new Error(`no ${kind} by chance`)
    }
    const step = (state: AppState, command: Command, now: Date) => {
      const result = real.reduce(state, command, now)
      if (!result.ok) throw new Error(result.reason)
      return real.apply(state, result.changes)
    }
    /** Closes every open week, and no card goes on. */
    const finish = (state: AppState, now: Date) => {
      const { review } = real.todayView(state, now)
      if (!review) return state
      const decisions = review.items.map((i) => ({ runId: i.card.runId, next: 'finish' as const }))
      return step(state, { type: 'reviewWeek', weeks: review.weeks, decisions }, now)
    }

    it.each(['alcohol', 'smoking', 'fasting', 'workout'])('%s: starts only after a yes, also if the check only advises', (kind) => {
      const { state, card, id, run, before } = byChance(kind)
      expect(real.todayView(state, before).askSafety).toMatchObject([{ runId: run, startsOn: card.week, waits: true }])
      const said = step(state, { type: 'answerSafety', runId: run, suitable: true }, before)
      for (const [from, starts] of [[said, true], [state, false]] as const) {
        const monday = finish(from, at(card.week))
        const cards = real.todayView(monday, at(card.week)).cards.map((c) => c.challenge)
        expect(cards).toHaveLength(1)
        expect(cards[0]!.id === id).toBe(starts)
        if (!starts) expect(cards[0]!.safety).toBeUndefined()
      }
    })

    it('is asked once: without an answer the card waits in the list, and chance leaves it there', () => {
      const { state, card, id } = byChance('alcohol')
      let s = finish(state, at(card.week))
      expect(real.yearView(s, at(card.week)).saved.map((c) => c.challenge.id)).toContain(id)
      for (let n = 1; n < 20; n++) {
        const now = at(addDays(card.week, 7 * n))
        s = finish(s, now)
        expect(real.yearView(s, now).coming.map((c) => c.challenge.id)).not.toContain(id)
        expect(real.todayView(s, now).askSafety.map((a) => a.challenge.id)).not.toContain(id)
      }
    })
  })

  it('only advises for a workout: the card starts without an answer', () => {
    const { sim, walk } = started()
    plan(sim, 2, 'gym')
    expect(asked(sim)).toEqual([[lib('gym'), week(2)]])
    expect(sim.view().askSafety[0]!.waits).toBe(false)
    expect(running(on(sim, 2, walk, 'finish'))).toEqual([lib('gym')])
    expect(asked(sim)).toEqual([])
  })

  it('never starts a fast or a workout beside the other one, also not beside a kept habit (D20)', () => {
    const { sim, walk: gym } = started('gym')
    plan(sim, 12, 'fast')
    for (let i = 0; i < 9; i++) sim.fullWeek(gym)
    sim.live(gym)
    sim.review({ [gym]: { next: 'keep', habitScore: 5 } })
    sim.on(week(11)).ok({ type: 'answerSafety', runId: `run:${week(12)}:${lib('fast')}`, suitable: true })
    sim.on(week(12))
    if (sim.view().review) sim.review({ [sim.view().cards[0].runId]: { next: 'finish' } })
    expect(running(sim)).not.toContain(lib('fast'))
    // It could not run in any other week either, so it does not move on.
    expect(savedIds(sim)).toContain(lib('fast'))
  })
})

describe('cards the person chose make room (D54, D55)', () => {
  it('ten weeks with one card: one notice for each chosen card, in their order, and then the first one starts', () => {
    const { sim, walk } = started()
    plan(sim, 2, 'read')
    plan(sim, 3, 'make')
    const told: string[] = []
    for (let n = 2; n <= 11; n++) {
      // The week before says it as well, or that it was said before.
      const { makesRoom, toldBefore } = sim.view().next!
      on(sim, n, walk)
      const { madeRoom } = sim.view()
      const chosen = madeRoom && ['read', 'make'].map(lib).includes(madeRoom.challenge.id)
      if (chosen) told.push(madeRoom.challenge.id)
      if (['read', 'make'].map(lib).includes(makesRoom!.challenge.id)) expect(!chosen).toBe(toldBefore === true)
      // Both stay visible. In week 2 the second one still has its own week, and then they wait in their order.
      const places = ['read', 'make'].map((id) => sim.year().coming.find((c) => c.challenge.id === lib(id))!.week)
      expect(places, `week ${n}`).toEqual(n === 2 ? [week(4), week(3)] : [week(n + 1), week(n + 2)])
    }
    expect(told).toEqual([lib('read'), lib('make')])
    on(sim, 12, walk, 'finish')
    expect(running(sim)).toEqual([lib('read')])
    expect(cardOf(sim, 13)).toBe(lib('make'))
  })

  it('leaves other chosen weeks alone and saves the random card it replaces', () => {
    const { sim } = started()
    for (const [n, id] of [[2, 'read'], [3, 'stretch'], [4, 'friend']] as const) plan(sim, n, id)
    const random = cardOf(sim, 5)!
    on(sim, 2)
    expect([3, 4, 5].map((n) => cardOf(sim, n))).toEqual([lib('stretch'), lib('friend'), lib('read')])
    expect(savedIds(sim)).toEqual([random])
  })

  it('saves it when no random week is left', () => {
    const { sim } = started()
    const cards = ['read', 'make', 'friend', 'visit', 'invite']
    for (let n = 2; n <= 52; n++) plan(sim, n, cards[n % 5])
    const next = cardOf(sim, 2)!
    // The other weeks hold it too, so take it out of them.
    for (let n = 3; n <= 52; n++) if (cardOf(sim, n) === next) plan(sim, n, 'stretch')
    on(sim, 2)
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: next }, to: 'saved' })
    expect(savedIds(sim)).toContain(next)
  })

  it('says it again after the person planned the card again', () => {
    const { sim } = started()
    plan(sim, 2, 'read')
    on(sim, 2)
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: lib('read') } })
    sim.ok({ type: 'exchangeWeeks', weeks: [week(3), week(4)] })
    on(sim, 4)
    expect(sim.view().madeRoom).toMatchObject({ challenge: { id: lib('read') } })
  })
})

describe('a pause over a whole week (D28)', () => {
  it('saves a random card, moves a chosen one, and says which before the pause is saved', () => {
    const { sim } = started()
    plan(sim, 3, 'read')
    const random = cardOf(sim, 2)!
    const away = bigEngine.pausedCards(sim.state, sim.now, day(6), day(22))
    expect(away.map((c) => [c.week, c.challenge.id])).toEqual([[week(2), random], [week(3), lib('read')]])
    expect(bigEngine.pausedCards(sim.state, sim.now, day(9), day(14))).toEqual([])
    expect(bigEngine.pausedCards(sim.state, sim.now, day(9))).toHaveLength(50)
    sim.ok({ type: 'startPause', kind: 'health', from: day(6), backOn: day(22) })
    expect(planned(sim).get(week(2))!.paused).toBe(true)
    sim.day(22)
    expect(savedIds(sim)).toContain(random)
    expect(sim.year().coming.map((c) => c.challenge.id)).toContain(lib('read'))
    expect(sim.view().mode).toBe('running')
  })

  it('starts the card after all if the pause ends within the week', () => {
    const { sim, walk } = started()
    const next = cardOf(sim, 2)
    sim.day(2).ok({ type: 'stopRun', runId: walk })
    sim.ok({ type: 'startPause', kind: 'health', from: day(3) })
    expect(sim.day(9).view()).toMatchObject({ mode: 'paused', next: { week: week(2), what: 'paused' } })
    sim.day(11).ok({ type: 'endPause' })
    expect(running(sim)).toEqual([next])
    expect(sim.view().cards[0].pips.slice(0, 3)).toEqual(['paused', 'paused', 'paused'])
  })

  it('asks no safety question for such a week, and does not count it as unanswered', () => {
    const { sim } = started()
    plan(sim, 2, 'fast')
    sim.ok({ type: 'startPause', kind: 'health', from: day(8), backOn: day(15) })
    expect(sim.view().askSafety).toEqual([])
    sim.day(15)
    const moved = sim.year().coming.find((c) => c.challenge.id === lib('fast'))!
    expect(moved.week).toBe(week(3))
    expect(sim.state.plan.every((w) => !w.unanswered)).toBe(true)
  })
})

describe('the next calendar year (D63)', () => {
  /** Another card every week, with nothing checked in. */
  const live = (sim: Sim, from: number, to: number) => {
    const ran: string[] = []
    for (let n = from; n <= to; n++) {
      sim.on(week(n))
      const { review } = sim.view()
      if (review) sim.review(Object.fromEntries(review.items.map((i) => [i.card.runId, { next: 'finish' as const }])))
      ran.push(...running(sim))
    }
    return ran
  }

  it('is planned once the last week runs, and everything carries on', () => {
    const sim = new Sim({ random: true })
    const ran = live(sim, 1, 51)
    expect(sim.view().next).toMatchObject({ week: week(52) })
    ran.push(...live(sim, 52, 52))
    expect(ran).toHaveLength(52)
    // No week of 2027 is left to plan, so 2028 comes first. The year after it is there, and empty (D93).
    expect(sim.year()).toMatchObject({ year: 2028, years: [2027, 2028, 2029], position: undefined, weeksLeft: 52, emptyWeeks: 0 })
    expect(sim.year(2029)).toMatchObject({ coming: [], emptyWeeks: 0, readyOn: week(97) })
    expect(sim.year().coming.map((c) => c.week)).toEqual(Array.from({ length: 52 }, (_, i) => week(53 + i)))
    expect(sim.view().next).toMatchObject({ week: week(53), what: 'makesRoom' })
    // In each year, no card comes twice.
    for (const cards of [ran, sim.year().coming.map((c) => c.challenge.id)]) expect(new Set(cards).size).toBe(52)
    expect(live(sim, 53, 60)).toHaveLength(8)
    expect(sim.year()).toMatchObject({ year: 2028, years: [2027, 2028, 2029], position: 8, weeksLeft: 44 })
  })

  it('is empty until eight weeks before it starts, but the person can plan it (D93)', () => {
    const { sim } = started()
    expect(sim.year(2028)).toMatchObject({ coming: [], emptyWeeks: 0, readyOn: week(45) })
    expect(sim.year(2028).cells.every((c) => c.state === 'open' && !c.challenge)).toBe(true)
    sim.no({ type: 'keepWeek', week: week(60) }, 'invalidDates')
    // On request, a week of it gets a recommendation at once.
    sim.ok({ type: 'swapWeek', week: week(60), remove: true })
    expect(sim.year(2028).coming.map((c) => [c.week, c.chosen])).toEqual([[week(60), false]])
    plan(sim, 60, 'make')
    live(sim, 2, 44)
    expect(sim.year(2028).coming.map((c) => [c.week, c.challenge.id, c.chosen])).toEqual([[week(60), lib('make'), true]])

    live(sim, 45, 45)
    const { coming, readyOn } = sim.year(2028)
    expect(readyOn).toBeUndefined()
    expect(coming.map((c) => c.week)).toEqual(Array.from({ length: 52 }, (_, i) => week(53 + i)))
    expect(coming.filter((c) => c.chosen).map((c) => c.week)).toEqual([week(60)])
    const other = coming.find((c) => c.week === week(70))!.challenge.id

    sim.ok({ type: 'keepWeek', week: week(55) })
    sim.ok({ type: 'swapWeek', week: week(70) })
    sim.ok({ type: 'exchangeWeeks', weeks: [week(60), week(61)] })
    const cards = new Map(sim.year(2028).coming.map((c) => [c.week, c]))
    expect(cards.size).toBe(52)
    expect(cards.get(week(61))).toMatchObject({ challenge: { id: lib('make') }, chosen: true })
    expect(cards.get(week(70))!.challenge.id).not.toBe(other)
    // Only these weeks are written down, so the plan of this year stays free to change (D63).
    const written = sim.state.plan.filter((w) => w.id >= week(53) && !w.deleted)
    expect(written.map((w) => w.id).sort()).toEqual([week(55), week(60), week(61), week(70)])
  })

  it('builds on the weeks before: first new cards, then those that went well, and last those not finished or taken out (D93)', () => {
    const sim = new Sim({ random: true })
    const [well, badly] = [new Set<string>(), new Set<string>()]
    for (let n = 1; n <= 45; n++) {
      sim.on(week(n))
      const { review } = sim.view()
      if (review) sim.review(Object.fromEntries(review.items.map((i) => [i.card.runId, { next: 'finish' as const }])))
      if (n % 10 === 0) {
        badly.add(running(sim)[0]!)
        sim.ok({ type: 'swapWeek', week: week(n) })
      }
      const [card] = sim.view().cards
      if (card!.amount.asks) sim.ok({ type: 'changeDetail', runId: card!.runId, detail: 'mine' })
      if (n % 2) sim.live(card!.runId)
      if (n < 45) (n % 2 ? well : badly).add(card!.challenge.id)
    }
    const last = new Set(sim.year(2027).coming.map((c) => c.challenge.id))
    const classOf = (id: string) => (well.has(id) || last.has(id) || running(sim).includes(id) ? 1 : badly.has(id) ? 2 : 0)
    const { coming } = sim.year(2028)
    expect(coming).toHaveLength(52)
    const saved = savedIds(sim)
    for (const suit of ['body', 'without', 'mind', 'people']) {
      const classes = coming.filter((c) => c.challenge.suit === suit && !saved.includes(c.challenge.id)).map((c) => classOf(c.challenge.id))
      expect(classes, suit).toEqual([...classes].sort())
      expect(classes, suit).toContain(0)
      expect(classes, suit).toContain(1)
    }
  })

  it('starts in the week in which the app is opened, if no card was left for the end of the year before (D93)', () => {
    const sim = new Sim({ random: true })
    sim.ok({ type: 'updateSettings', patch: { hiddenTopics: ['social'] } })
    sim.ok({ type: 'saveOwn', challenge: { suit: 'mind', name: 'Guitar', title: 'Guitar', checkType: 'tap', topics: [], food: false, workout: false, evening: false, boonCover: true, standard: { text: 'x', activeDays: 7 }, light: { text: 'y', activeDays: 7 } } })
    const guitar = sim.state.own[0]!.id
    expect(live(sim, 2, 3)).toEqual([guitar])
    expect(sim.year(2027)).toMatchObject({ coming: [], emptyWeeks: 49 })
    sim.on(week(55))
    if (sim.view().review) sim.review()
    expect(running(sim)).toEqual([guitar])
    expect(sim.view().cards[0]!.runId).toBe(`run:${week(55)}:${guitar}`)
  })
})

describe('odd data', () => {
  it('leaves out plan records that point at nothing and fills their weeks', () => {
    const { sim } = started()
    const ghost = { level: 'standard' as const, updatedAt: 1, challengeId: 'own:gone' }
    const state: AppState = {
      ...sim.state,
      plan: [...sim.state.plan.filter((w) => w.id !== week(4)), { ...ghost, id: week(4), chosen: true }],
      saved: [{ ...ghost, id: 'own:gone' }],
    }
    const view = bigEngine.yearView(state, sim.now)
    expect(view.coming).toHaveLength(51)
    expect(view.saved).toEqual([])
    expect(bigEngine.reduce(state, { type: 'updateSettings', patch: { hiddenTopics: ['food'] } }, sim.now).ok).toBe(true)
  })
})
