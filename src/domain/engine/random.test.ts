/**
 * Fourteen simulated months of random commands, with gaps of days and weeks.
 * The rules that must always hold are checked after each step.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AppState, Challenge, Command, ReviewDecision } from '../types'
import { addDays, daysBetween, firstMonday, localDate, mondayOf, yearOf } from './dates'
import { at, bigEngine, bigLibrary, engine as smallEngine, fixtureLibrary, fixtureScreen, START } from './fixtures'
import { live, read } from './model'

/** mulberry32: the same seed gives the same run. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

/** With the small library, the cards run out during the year (D93). With the big one, they do not. */
function simulate(seed: number, library: Challenge[]) {
  const engine = library === bigLibrary ? bigEngine : smallEngine
  const roll = random(seed)
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)]
  const chance = (p: number) => roll() < p
  /** The store hands arrays over sorted by ID, so no order can be relied on. */
  const shuffle = (s: AppState) =>
    Object.fromEntries(
      Object.entries(s).map(([key, value]) => {
        if (!Array.isArray(value)) return [key, value]
        const list = [...value]
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(roll() * (i + 1))
          ;[list[i], list[j]] = [list[j], list[i]]
        }
        return [key, list]
      }),
    ) as unknown as AppState

  let date = START
  let hour = 9
  let state: AppState = freeze(engine.initialState(at(date)))
  let rewards: ReturnType<typeof invariants> = { earned: [], badges: [], good: new Map() }
  const done: Record<string, number> = {}

  const command = (now: Date): Command => {
    const view = engine.todayView(state, now)
    const today = localDate(now)
    const runId = chance(0.97) ? (pick(live(state.runs))?.id ?? 'none') : 'none'
    const active = view.cards.map((c) => c.runId)
    const someRun = active.length && chance(0.9) ? pick(active) : runId
    const day = () => addDays(today, pick([0, 0, 0, -1, -2, -5, -9, 1]))
    const amount = { text: 'some', activeDays: pick([1, 2, 3, 4, 7] as const) }
    if (view.mode === 'setup') return { type: 'completeSetup', hiddenTopics: [], country: 'GB', seed }
    const { coming } = engine.yearView(state, now)
    const nextYear = () => [...coming, ...engine.yearView(state, now, yearOf(mondayOf(today)) + 1).coming]
    const monday = () => (chance(0.1) ? mondayOf(today) : pick(chance(0.7) ? coming.slice(0, 5) : nextYear())?.week ?? START)
    if (view.review && chance(0.15)) {
      const decisions: ReviewDecision[] = view.review.items.filter((i) => i.decide).map((i) => ({
        runId: i.card.runId,
        next: i.askHabit && chance(0.6) ? 'keep' : chance(0.6) ? 'keepGoing' : 'finish',
        habitScore: i.askHabit ? pick([1, 3, 4, 5] as const) : undefined,
        level: chance(0.15) ? pick(['light', 'standard'] as const) : undefined,
      }))
      const { what, card } = engine.nextWeek(state, now, decisions)!
      return {
        type: 'reviewWeek', weeks: chance(0.95) ? view.review.weeks : view.review.weeks.slice(1), decisions,
        add: what === 'offer' && chance(0.6) ? card!.challenge.id : undefined,
      }
    }
    if (view.askSafety.length && chance(0.3)) {
      return { type: 'answerSafety', runId: pick(view.askSafety).runId, suitable: chance(0.7) }
    }
    const unclear = view.cards.find((c) => c.amount.asks && !c.detail)
    if (unclear && chance(0.3)) return { type: 'changeDetail', runId: unclear.runId, detail: 'mine' }
    const back = view.bringBack[0]
    if (back && chance(0.5)) return { type: 'bringBack', runId: back.runId }
    const open = view.cards.filter((c) => c.canCheckIn || c.canRest)
    if (open.length && chance(0.75)) {
      const card = pick(open)
      return { type: 'checkIn', runId: card.runId, date: today, rest: !card.canCheckIn || (card.canRest && card.count >= card.needed) }
    }
    const past = view.cards.flatMap((c) => c.pastDays.map((d) => ({ runId: c.runId, date: d.date, can: d.can[0] }))).filter((d) => d.can !== 'undo')
    if (past.length && chance(0.4)) {
      const { runId, date, can } = pick(past)
      const cover = pick(engine.boonsView(state, now).coverable)
      if (cover && chance(0.9)) return { type: 'coverDay', runId: cover.runId, date: cover.date }
      return { type: 'checkIn', runId, date, rest: can === 'rest' }
    }
    const from = addDays(today, pick([-1, 0, 0, 1, 3, 9]))
    const others: (() => Command)[] = [
      () => ({ type: 'checkIn', runId: someRun, date: day(), rest: chance(0.4) }),
      () => ({ type: 'undoCheckIn', runId: someRun, date: day() }),
      () => ({ type: 'coverDay', runId: someRun, date: day() }),
      () => {
        const cover = pick(engine.boonsView(state, now).coverable)
        return { type: 'coverDay', runId: cover?.runId ?? someRun, date: cover?.date ?? day() }
      },
      () => ({ type: 'changeLevel', runId: someRun, level: pick(['light', 'standard', 'own']), ownAmount: amount }),
      () => ({ type: 'changeDetail', runId: someRun, detail: pick(['mine', '', undefined]) }),
      () => ({ type: 'startPause', kind: 'holiday', from, backOn: addDays(from, pick([0, 1, 3, 7, 8, 14, 15])) }),
      () => ({
        type: 'startPause', kind: 'health', from,
        backOn: chance(0.5) ? addDays(from, pick([2, 9, 30])) : undefined,
      }),
      () => ({ type: 'endPause' }),
      () => ({ type: 'endPause' }),
      () => ({ type: 'answerSafety', runId: someRun, suitable: chance(0.5) }),
      () => ({ type: 'keptCheck', runId: view.keptDue[0]?.runId ?? runId, stillDoing: chance(0.5) }),
      () => ({ type: 'keptCheck', runId: view.keptDue[0]?.runId ?? runId, stillDoing: chance(0.5) }),
      () => (chance(0.3) ? { type: 'stopRun', runId: someRun } : { type: 'changeCue', runId: someRun }),
      () => ({ type: 'hideChallenge', challengeId: pick(library).id }),
      () => ({ type: 'unhideChallenge', challengeId: pick([...state.settings.hiddenChallenges]) ?? 'lib:walk' }),
      () => ({
        type: 'saveOwn',
        id: chance(0.3) ? pick(live(state.own))?.id : undefined,
        challenge: {
          suit: pick(['body', 'without', 'mind', 'people']), name: 'own', title: pick(['own', 'own fast', 'own beer']),
          standard: amount, light: amount, checkType: 'tap', topics: [], food: false, workout: chance(0.2),
          evening: chance(0.2), boonCover: true,
        },
      }),
      () => ({ type: 'deleteOwn', id: pick(live(state.own))?.id ?? 'own:none' }),
      () => ({
        type: 'updateSettings',
        patch: { hiddenTopics: chance(0.7) ? [] : [pick(['food', 'money', 'smoking'] as const)] },
      }),
      () => ({
        type: 'planCard', week: monday(), challengeId: pick(engine.allChallenges(state)).id,
        level: pick([undefined, 'light', 'standard', 'own']), ownAmount: amount,
      }),
      () => ({ type: 'planCard', week: monday(), challengeId: pick(live(state.saved))?.challengeId ?? 'lib:fast' }),
      () => ({ type: 'swapWeek', week: monday(), ...(chance(0.5) && { remove: true }) }),
      () => ({ type: 'swapWeek', week: mondayOf(today) }),
      () => ({ type: 'exchangeWeeks', weeks: [monday(), monday()] }),
      () => ({
        type: 'swapCard', runId: pick(engine.boonsView(state, now).swappable)?.runId ?? someRun,
        challengeId: pick(engine.allChallenges(state)).id, level: pick([undefined, 'light', 'standard']), cleared: chance(0.9),
      }),
    ]
    return pick(others)()
  }

  const views = (s: AppState, now: Date) => ({
    today: engine.todayView(s, now), year: engine.yearView(s, now), boons: engine.boonsView(s, now),
  })

  /** Checks one moment and returns every reward held in it. */
  function invariants(now: Date) {
    const view = views(state, now)
    const { today, year, boons } = view
    expect(boons.balance).toBe(live(state.boons).reduce((s, b) => s + b.amount, 0))
    expect(boons.balance).toBeGreaterThanOrEqual(0)
    expect(boons.balance).toBeLessThanOrEqual(4)

    // Never more than three cards on one day. A card in its last week can overlap with one that only waits (D52).
    for (const stack of [today.cards.filter((c) => c.joined), today.cards.filter((c) => !c.leaving)]) {
      expect(stack.length).toBeLessThanOrEqual(3)
      const challenges = stack.map((c) => c.challenge)
      expect(new Set(challenges.map((c) => c.id)).size).toBe(challenges.length)
      expect(challenges.filter((c) => c.food).length).toBeLessThanOrEqual(1)
      expect(challenges.some((c) => c.safety === 'fasting' && challenges.some((o) => o !== c && o.workout))).toBe(false)
    }

    // One reward at most for a card in a week, and only once its review is answered.
    const closed = new Set(live(state.weeks).map((w) => w.id))
    const earned = live(state.boons).filter((b) => b.kind === 'earned')
    for (const { id } of earned) expect(closed.has(id.split(':')[1]), id).toBe(true)
    expect(new Set(earned.map((b) => b.id)).size).toBe(earned.length)
    if (!closed.size) expect(live(state.badges)).toEqual([])

    // The same facts give the same view, in any order and after the missing records are written.
    const same = (other: typeof view) => {
      // Comparing the text first is much faster than toEqual, which then shows the difference.
      if (JSON.stringify(other) !== JSON.stringify(view)) expect(other).toEqual(view)
    }
    same(views(shuffle(state), now))
    const m = read(state, library, fixtureScreen, now)
    const missing = m.runs.flatMap((r) => m.missingRows(r.id)).map((record) => ({ table: 'runWeeks' as const, record }))
    if (missing.length) same(views(engine.apply(state, missing), now))
    // No check-in is ever left out. After a swap, the new card has the days of the old one (D62).
    for (const c of m.checkIns) {
      const next = m.runs.find((r) => r.takesOver === c.runId && r.startedOn === mondayOf(c.date))
      const row = m.rowOn(next?.id ?? c.runId, c.date)
      expect(row && m.progress(row).days[daysBetween(row.weekId, c.date)], c.id).toBeDefined()
    }

    // What time did to the plan is worked out once, and then nothing is left to do.
    const settled = engine.catchUp(state, now)
    expect(engine.catchUp(settled, now)).toBe(settled)
    expect(today.mode === 'setup' || live(settled.plan).length > 0).toBe(true)
    planIsWhole(settled, now)

    expect([52, 53]).toContain(year.cells.length)
    const good = new Map(year.challenges.filter((c) => c.goodWeeks).map((c) => [c.challenge.id, c.goodWeeks]))
    for (const card of today.cards) {
      expect(card.pips).toHaveLength(7)
      expect(card.count).toBeLessThanOrEqual(card.needed)
      expect(card.restLeft).toBeGreaterThanOrEqual(0)
      // A card that waits for the safety answer offers nothing today, and it is asked about unless paused (D32).
      if (card.waitsForSafety) {
        expect([card.canCheckIn, card.canRest, card.canUndo]).toEqual([false, false, false])
        if (today.mode !== 'paused') expect(today.askSafety.map((a) => a.runId)).toContain(card.runId)
      }
    }

    // The card offers exactly what the commands accept.
    const card = pick(today.cards)
    const past = pick(card?.pastDays ?? [])
    const offers = [
      card && { date: today.date, checkIn: card.canCheckIn, rest: card.canRest, cover: false, undo: card.canUndo },
      ...(past ? [{ date: past.date, ...Object.fromEntries(past.can.map((c) => [c, true])) }] : []),
    ].filter(Boolean) as { date: string; checkIn?: boolean; rest?: boolean; cover?: boolean; undo?: boolean }[]
    for (let { date, checkIn = false, rest = false, cover = false, undo = false } of offers) {
      const to = { runId: card.runId, date }
      const accepts = (c: Command) => engine.reduce(state, c, now).ok
      // A card that asks for a detail takes no check-in until it has one (D40).
      const noDetail = card.amount.asks !== undefined && !card.detail
      if (noDetail) checkIn = false
      expect({
        date, checkIn: accepts({ type: 'checkIn', ...to }), rest: accepts({ type: 'checkIn', ...to, rest: true }),
        cover: accepts({ type: 'coverDay', ...to }), undo: accepts({ type: 'undoCheckIn', ...to }),
      }).toEqual({ date, checkIn, rest, cover, undo })
    }
    return { earned: earned.map((b) => b.id).sort(), badges: live(state.badges).map((b) => b.id).sort(), good }
  }

  /**
   * A week to come is empty only if no other card is left for its year, and chance brings none twice in a year (D93),
   * none that is hidden, and none on a hidden topic (D24).
   */
  function planIsWhole(s: AppState, now: Date) {
    const { hiddenTopics, hiddenChallenges, startOn } = s.settings
    if (!startOn) return
    const thisWeek = mondayOf(localDate(now))
    const m = read(s, library, fixtureScreen, now)
    const open = live(s.plan).filter((w) => !w.outcome).sort((a, b) => a.id.localeCompare(b.id))
    const weeks = new Set(live(s.plan).map((w) => w.id))
    const all = live(s.plan)
    const used = (year: number) => [
      ...new Set([
        ...m.rows.filter((rw) => yearOf(rw.weekId) === year).map((rw) => m.runOf(rw).id),
        ...m.runs.filter((r) => r.takesOver && yearOf(r.startedOn) === year).map((r) => r.takesOver!),
        ...all.filter((w) => yearOf(w.id) === year && w.outcome === 'started').map((w) => `run:${w.id}:${w.challengeId}`),
      ]),
    ].map((id) => m.runs.find((r) => r.id === id)?.challengeId ?? id.slice(id.indexOf(':', 4) + 1))
    const isHabit = (c: Challenge) => m.runs.some((r) => r.state === 'kept' && r.challengeId === c.id && !m.replaced(r))
    /** What chance could still bring in this year. A saved card with a check waits for the person (D73). */
    const left = (year: number) => {
      const gone = new Set([...used(year), ...open.filter((w) => yearOf(w.id) === year).map((w) => w.challengeId)])
      return m.all.filter((c) =>
        !gone.has(c.id) && !hiddenChallenges.includes(c.id) && !c.topics.some((t) => hiddenTopics.includes(t)) && !isHabit(c) && m.fits(c, []) &&
        !live(s.saved).some((x) => x.challengeId === c.id && m.safetyKinds(x).length)).map((c) => c.id)
    }
    if (weeks.size) {
      // To the end of the year that next week belongs to. In the year after it, only what the person changed (D63).
      const first = addDays(thisWeek, 7)
      const next = firstMonday(yearOf(first) + 1)
      for (let id = first < startOn ? startOn : first; id < next; id = addDays(id, 7)) {
        if (weeks.has(id)) continue
        expect(left(yearOf(id)), id).toEqual([])
        // The empty weeks are the last ones, but for the cards the person put there.
        expect(open.filter((w) => w.id > id && yearOf(w.id) === yearOf(id) && !w.chosen && !w.joins && !w.again).map((w) => w.id), id).toEqual([])
      }
      expect(open.every((w) => w.id < firstMonday(yearOf(thisWeek) + 2))).toBe(true)
    }
    for (const w of open) {
      const c = m.challengeOf(w.challengeId)!
      expect(hiddenChallenges, w.id).not.toContain(c.id)
      if (w.chosen) continue
      expect(c.topics.some((t) => hiddenTopics.includes(t)), w.id).toBe(false)
      // One that comes a second time does so because the person asked for it.
      if (w.joins || w.again) continue
      const [year, others] = [yearOf(w.id), open.filter((x) => x !== w && !x.again && yearOf(x.id) === yearOf(w.id)).map((x) => x.challengeId)]
      expect([...used(year), ...others], `${w.id} twice`).not.toContain(c.id)
    }
    // Chance starts no card with a safety check that had no answer (D73). An own card that is over can be made into another one.
    const runs = new Set(m.runs.filter((r) => m.stateOf(r) !== 'finished').map((r) => r.id))
    for (const w of live(s.plan)) {
      if (runs.has(`run:${w.id}:${w.challengeId}`) && w.outcome === 'started' && !w.chosen && !w.cleared) expect(m.safetyKinds(w), w.id).toEqual([])
    }
    for (const { id } of live(s.saved)) expect(open.map((w) => w.challengeId), 'saved and planned').not.toContain(id)
  }

  /** A card leaves the plan and the list only if it ran, was hidden, or the person put something else in its place. */
  function nothingLost(before: AppState, after: AppState, command: Command) {
    const { hiddenChallenges, hiddenTopics } = after.settings
    const waits = (s: AppState) => [...live(s.plan).filter((w) => !w.outcome), ...live(s.saved)]
    const waiting = new Set(waits(after).map((w) => w.challengeId))
    const replaced = 'week' in command ? before.plan.find((w) => w.id === command.week)?.challengeId : undefined
    const old = new Set(before.runs.map((r) => r.id))
    const all = engine.allChallenges(after)
    for (const w of waits(before)) {
      const { challengeId: id } = w
      const c = all.find((x) => x.id === id)
      if (waiting.has(id) || id === replaced || !c || hiddenChallenges.includes(id)) continue
      if (c.topics.some((t) => hiddenTopics.includes(t))) continue
      const chosen = 'chosen' in w && w.chosen
      const ran = after.runs.some((r) => r.challengeId === id && (r.state !== 'finished' || !old.has(r.id) || !chosen))
      expect(ran, `${command.type} loses ${id}`).toBe(true)
    }
  }

  let steps = 0
  function step() {
    hour += pick([1, 2, 3, 5, 9])
    if (hour >= 24) {
      date = addDays(date, chance(0.95) ? 1 : pick([3, 10, 24]))
      hour = pick([0, 1, 8, 11, 13, 19])
    }
    const now = at(date, `${hour}:30`)
    const next = command(now)
    const before = { closed: live(state.weeks), rewards, review: next.type === 'reviewWeek' && engine.todayView(state, now).review }
    const said = next.type === 'reviewWeek' ? engine.nextWeek(state, now, next.decisions) : undefined
    const result = engine.reduce(state, next, now) // state is frozen: a write to it would throw
    if (result.ok) {
      // Time comes first: it can drop a card that runs already, and then the command finishes that one.
      const caughtUp = engine.catchUp(state, now)
      nothingLost(state, caughtUp, next)
      nothingLost(caughtUp, engine.apply(state, result.changes), next)
      state = freeze(shuffle(engine.apply(state, result.changes)))
      done[next.type] = (done[next.type] ?? 0) + 1
    }
    rewards = invariants(now)
    steps++
    // What the review says about Monday is what happens.
    if (result.ok && said && next.type === 'reviewWeek') {
      const runs = engine.todayView(state, now).cards.filter((c) => c.joined).map((c) => c.challenge.id)
      const now_ = said.week <= date
      if (now_ && said.what === 'starts' && !said.card!.needsCheck) expect(runs).toEqual([said.card!.challenge.id])
      if (now_ && next.add) expect(runs).toContain(next.add)
      if (!now_ && (said.what === 'starts' || next.add)) {
        expect(engine.todayView(state, now).next).toMatchObject({ week: said.week, card: { challenge: { id: said.card!.challenge.id } } })
      }
    }
    if (result.ok && before.review) {
      // The review gives what it showed, for weeks that were still open.
      const { weeks, items, newBadges } = before.review
      for (const id of weeks) expect(before.closed.some((w) => w.id === id)).toBe(false)
      const boons = items.flatMap((i) => i.weeks.filter((w) => w.earnsBoon).map((w) => `earned:${w.weekId}:${i.card.runId}`))
      expect(rewards.earned).toEqual([...before.rewards.earned, ...boons].sort())
      expect(rewards.badges).toEqual(expect.arrayContaining([...before.rewards.badges, ...newBadges]))
      for (const i of items) {
        // A card that was taken again and stopped before it ran has no line of its own.
        expect(rewards.good.get(i.card.challenge.id) ?? 0).toBe(i.goodWeeksAfter)
      }
    } else expect(rewards, next.type).toEqual(before.rewards) // Neither time nor any other command gives one.
  }

  while (daysBetween(START, date) < 420) step()
  return { steps, done }
}

describe('random use over fourteen months', () => {
  // A zone with clock changes. The months hold both of them, and a New Year.
  const zone = process.env.TZ
  beforeAll(() => {
    process.env.TZ = 'Europe/London'
  })
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  const total: Record<string, number> = {}
  it.each([[1, fixtureLibrary], [2, bigLibrary], [3, fixtureLibrary]])('keeps every rule true, seed %i', (seed, library) => {
    const { steps, done } = simulate(seed, library)
    expect(steps).toBeGreaterThan(400)
    for (const [type, count] of Object.entries(done)) total[type] = (total[type] ?? 0) + count
  }, 120_000)

  // Needs the runs above. They are only worth something if the commands really happen.
  it('used every command often enough', () => {
    for (const type of [
      'checkIn', 'undoCheckIn', 'reviewWeek', 'coverDay', 'startPause', 'endPause', 'changeLevel', 'changeDetail', 'stopRun', 'answerSafety',
      'planCard', 'swapWeek', 'swapCard', 'exchangeWeeks',
    ]) {
      expect(total[type] ?? 0, type).toBeGreaterThan(3)
    }
  })
})
