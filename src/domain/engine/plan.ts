/**
 * The year plan: one card for each week, as far as the cards go (D23 to D26, D54, D55, D63, D93).
 * `settle` works out what time did to the plan since the last command. Reading uses its result without writing it, and
 * the next command writes it down. It never depends on when or how often the app was opened, with one exception: if no
 * card was left for the end of a year, the new year starts in the week in which the app is opened.
 */
import type {
  CardSetup, Challenge, Change, LocalDate, MakesRoom, NextWeek, PlannedCard, PlanWeek, Restore, Run, SavedCard, Synced,
} from '../types'
import { addDays, dayStart, firstMonday, later, once, weekDays, yearOf } from './dates'
import { WEEK_DAYS, inStack, isGood, live, type Model } from './model'

/** How long before its first Monday a year gets its recommendations: eight weeks (D93). */
const AHEAD = 8 * WEEK_DAYS

export const runIdOf = (monday: LocalDate, challengeId: string) => `run:${monday}:${challengeId}`

/** FNV-1a: a fixed shuffle without Math.random. */
function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export const setupOf = ({ challengeId, level, ownAmount, cue, detail }: CardSetup): CardSetup => ({
  challengeId, level, ownAmount, cue, detail,
})

/** A copy of the plan to work on. `at` is the time its changes get, unless a record is newer. */
export function openPlan(m: Model, at = 0) {
  const { thisWeek, settings } = m
  let weeks = new Map(live(m.state.plan).map((w) => [w.id, w]))
  let saved = new Map(live(m.state.saved).map((s) => [s.id, s]))
  /** Cards that started and are not written down yet. */
  const started: Run[] = []

  const put = (id: LocalDate, week: Omit<PlanWeek, 'id' | 'updatedAt'>) => weeks.set(id, { ...week, id, updatedAt: at })
  const clear = (id: LocalDate) => weeks.delete(id)
  /** Weeks that are not decided yet, in date order. */
  const coming = (among = weeks) => [...among.values()].filter((w) => !w.outcome).sort((a, b) => a.id.localeCompare(b.id))

  /* ---------- Which cards ---------- */

  const byId = new Map(m.all.filter((c) => !settings.hiddenChallenges.includes(c.id)).map((c) => [c.id, c]))
  const isRunning = (id: string) => [...m.runs, ...started].some((r) => r.challengeId === id && r.state === 'active')
  /** The card as it was saved for later, or else its standard version. */
  const savedSetup = (challengeId: string): CardSetup => setupOf(saved.get(challengeId) ?? { challengeId, level: 'standard' })

  /** Not hidden, not on a hidden topic, and no habit already. */
  const habits = new Set(m.runs.filter((r) => r.state === 'kept' && !m.replaced(r)).map((r) => r.challengeId))
  const wanted = [...byId.values()].filter((c) => !c.topics.some((t) => settings.hiddenTopics.includes(t)) && !habits.has(c.id))
  /** What chance may pick (D24): it does not clash with a habit either. */
  const lucky = new Set(wanted.filter((c) => m.fits(c, [])))
  const isLucky = (card: CardSetup) => lucky.has(byId.get(card.challengeId)!)

  /** False for a card that is hidden, gone, or, if chance picked it, not allowed any more. Its week is filled again. */
  const usable = (w: PlanWeek) =>
    // A card that had to make room and then started after all has no second turn.
    byId.has(w.challengeId) && !(w.moved && isRunning(w.challengeId)) && (w.chosen || isLucky(w))
  const isUnanswered = (w: PlanWeek) => !w.cleared && m.safetyKinds(w).length > 0
  /** The workout check only advises, so it keeps no card from starting that the person chose (D24). Chance needs a yes (D73). */
  const mustAnswer = (w: PlanWeek) => !w.cleared && m.safetyKinds(w).some((kind) => !w.chosen || kind !== 'workout')
  const ready = (w: PlanWeek, others: Run[]) => m.fits(byId.get(w.challengeId)!, others) && !mustAnswer(w)

  /** Each run once in every year it had a week in, also one that was swapped for a boon (D62). */
  const ranIn = new Map(
    [
      ...m.rows.map((rw) => ({ run: m.runOf(rw), year: yearOf(rw.weekId) })),
      ...m.runs
        .filter((r) => r.takesOver)
        .map((r) => ({ run: m.runs.find((old) => old.id === r.takesOver), year: yearOf(r.startedOn) })),
    ].map(({ run, year }) => [`${year}:${run?.id}`, { challengeId: run?.challengeId, year }]),
  )
  /**
   * How often each card has run or is planned in this calendar year (D63). One the person chose counts twice, so that
   * chance leaves it to them (D24). One that comes again on request counts only with `all`, so the other week keeps its card (D93).
   */
  const uses = (year: number, all = false) => {
    const count = new Map<string | undefined, number>()
    const planned = [...weeks.values()].filter((w) => yearOf(w.id) === year && (all || !w.again))
    for (const { challengeId } of [
      ...[...ranIn.values()].filter((r) => r.year === year),
      ...started.filter((r) => yearOf(r.startedOn) === year),
      ...planned.filter((w) => !w.outcome),
      ...planned.filter((w) => w.chosen && w.outcome !== 'madeRoom'),
    ]) {
      count.set(challengeId, (count.get(challengeId) ?? 0) + 1)
    }
    return (id: string) => count.get(id) ?? 0
  }

  /** The cards of the three weeks before and after this one. One that had to make room was not there. */
  const around = (week: LocalDate) =>
    [-3, -2, -1, 1, 2, 3]
      .map((n) => weeks.get(addDays(week, n * WEEK_DAYS)))
      .map((w) => (w?.outcome === 'madeRoom' ? undefined : w?.challengeId))

  /**
   * What the year before says about a card (D93), from its weeks before the last eight. 0: it was not there. 1: it went
   * well, or it is one of the last eight weeks. 2: it was not finished, or the person took it out of a week.
   */
  const yearBefore = once((year: number) => {
    const isPast = (id: LocalDate) => yearOf(id) === year - 1 && id < addDays(firstMonday(year), -AHEAD)
    const rows = m.rows.filter((rw) => isPast(rw.weekId))
    const out = new Set(live(m.state.plan).filter((w) => isPast(w.id)).flatMap((w) => w.skipped ?? []))
    const had = uses(year - 1)
    return once((id: string) => {
      const results = rows.filter((rw) => m.runOf(rw).challengeId === id).map((rw) => rw.result ?? m.resultOf(rw))
      if (results.some((r) => isGood(r) || r === 'paused')) return 1
      return results.length || out.has(id) ? 2 : Math.min(1, had(id))
    })
  })

  /**
   * A random card for a week (D24): suits even over any four weeks, saved cards first, and none that had or has a week in
   * this calendar year (D93). `holes`: how many weeks of that year are being filled, this one included. `after`: if no
   * card is left, the last recommended week of the year after this day gives its card away, and is empty then. `again`: a
   * card may come a second time, first one that has the fewest weeks.
   */
  const pick = (
    week: LocalDate,
    { not = [], beside = [], holes = 1, after, again }: { not?: string[]; beside?: Run[]; holes?: number; after?: LocalDate; again?: boolean } = {},
  ) => {
    const [count, times, past] = [uses(yearOf(week)), uses(yearOf(week), true), yearBefore(yearOf(week))]
    // A card with a safety check needs time for its question, and the app asks only once: from the list, the person takes it (D73).
    const canAsk = (c: Challenge) => week > thisWeek && !beside.length && !saved.has(c.id)
    const can = (c: Challenge) => !not.includes(c.id) && m.fits(c, beside) && (canAsk(c) || !m.safetyKinds(savedSetup(c.id)).length)
    const pool = [...lucky].filter((c) => (again || !count(c.id)) && can(c))
    if (!pool.length && after) {
      const last = coming().reverse().find((w) => w.id > after && w.id !== week && yearOf(w.id) === yearOf(week) && !w.chosen && !w.joins && !w.again && isLucky(w) && can(byId.get(w.challengeId)!))
      if (last) clear(last.id)
      return last && setupOf(last)
    }
    const near = around(week)
    const waiting = pool.filter((c) => saved.has(c.id))
    const first = waiting.length ? waiting : pool
    // Another card may only come before a saved one, to keep the suits even, while there is room for all the saved ones too.
    const all = holes > first.length || first.every((c) => near.includes(c.id))
    const suits = near.map((id) => id && m.challengeOf(id)?.suit)
    const crowd = (c: Challenge) => suits.filter((suit) => suit === c.suit).length
    // The suits have different numbers of cards (D71). One with few cards left waits a little longer, to last the whole year.
    const left = (c: Challenge) => first.filter((x) => x.suit === c.suit).length || 0.5
    const turn = new Map(pool.map((c) => [c.suit, (crowd(c) + 0.2) / left(c)]))
    const order = (c: Challenge) => hash(`${settings.planSeed}:${week}:${c.id}`)
    const [best] = (all ? pool : first)
      .sort((a, b) =>
        +near.includes(a.id) - +near.includes(b.id) || times(a.id) - times(b.id) || turn.get(a.suit)! - turn.get(b.suit)! || +saved.has(b.id) - +saved.has(a.id) ||
        past(a.id) - past(b.id) || order(a) - order(b))
    return best && savedSetup(best.id)
  }

  /* ---------- Filling the year ---------- */

  /** The Monday after the last planned week: the end of the calendar year that next week belongs to (D63). */
  const endFrom = (monday: LocalDate) => firstMonday(yearOf(addDays(monday, WEEK_DAYS)) + 1)

  const save = (w: PlanWeek) => {
    if (isRunning(w.challengeId) || coming().some((x) => x.id !== w.id && x.challengeId === w.challengeId)) return
    saved.set(w.challengeId, { ...setupOf(w), id: w.challengeId, updatedAt: at })
  }

  /**
   * Fills the open weeks from this Monday on. If the cards run out, the last weeks stay empty (D93). The plan of a week
   * that has nothing wrong stays as it is.
   */
  const tidy = (from: LocalDate, end = endFrom(from)) => {
    const skipped = new Map(coming().map((w) => [w.id, w.skipped]))
    for (const w of coming().filter((x) => !usable(x))) {
      clear(w.id)
      // Chance may not pick it any more, but the person did not remove it.
      if (wanted.some((c) => c.id === w.challengeId)) save(w)
    }
    // No card comes twice in a year, also after the person moved cards around. The latest week loses it.
    for (const w of coming().reverse()) {
      if (w.id >= from && !w.chosen && !w.joins && !w.again && uses(yearOf(w.id))(w.challengeId) > 1) clear(w.id)
    }
    const holes: LocalDate[] = []
    for (let id = from; id < end; id = addDays(id, WEEK_DAYS)) if (!weeks.has(id)) holes.push(id)
    holes.forEach((id, i) => {
      const not = skipped.get(id)
      const left = holes.slice(i).filter((other) => yearOf(other) === yearOf(id)).length
      const card = pick(id, { not, holes: left, after: id }) ?? pick(id, { holes: left, after: id })
      if (card) put(id, { ...card, skipped: not })
      if (card) saved.delete(card.challengeId)
    })

    // A card that waits in the plan or runs does not wait in the list too.
    for (const id of saved.keys()) {
      if (isRunning(id) || coming().some((w) => w.challengeId === id) || !m.all.some((c) => c.id === id)) saved.delete(id)
    }
  }

  /** The first Monday of the year after the one that is planned now. */
  const nextYear = endFrom(later(settings.startOn ?? thisWeek, thisWeek))
  /**
   * This plan and next year as it would be filled today (D63). Next year is a preview: only the weeks the person changes
   * are written down. If all of them were, a card of this year could never be saved for later. It is empty until eight
   * weeks before it starts (D93).
   */
  const withNextYear = () => {
    const before = [weeks, saved] as const
    ;[weeks, saved] = [new Map(weeks), new Map(saved)]
    if (thisWeek >= addDays(nextYear, -AHEAD)) tidy(nextYear)
    const all = weeks
    ;[weeks, saved] = before
    return all
  }

  /* ---------- Monday ---------- */

  /** Where a card waits that had to make room in this week. */
  const placeOf = (id: string, monday: LocalDate): MakesRoom['to'] | undefined =>
    coming().find((w) => w.id > monday && w.challengeId === id)?.id ?? (saved.has(id) ? 'saved' : undefined)

  /**
   * The card of this week cannot start. One the person chose goes to the next random week (D54). If that happens again,
   * it stays ahead of the cards that wait behind it. A card that never had to make room keeps its own week.
   * Any other card is saved for later (D25). So is one whose check had no answer twice (D55).
   */
  const makeRoom = (w: PlanWeek, asked = true) => {
    const silent = asked && mustAnswer(w)
    // Beside a habit it can never run (D20), and one that runs already has its turn. There is no point in moving those.
    const canMove = m.fits(byId.get(w.challengeId)!, []) && !isRunning(w.challengeId) && !(silent && w.unanswered)
    const after = coming().filter((x) => x.id > w.id)
    const target = w.chosen && canMove ? after.find((x) => !x.chosen) : undefined
    if (!target) return save(w)
    const waiting = w.moved ? after.filter((x) => x.moved && x.id < target.id) : []
    const mondays = [...waiting, target].map((x) => x.id)
    for (const [i, x] of [{ ...w, unanswered: silent || w.unanswered || undefined }, ...waiting].entries()) {
      put(mondays[i], { ...setupOf(x), chosen: true, moved: true, unanswered: x.unanswered })
    }
    save(target)
  }

  /** The runs that take up this week. A card that left before the week was used does not. */
  const runsIn = (monday: LocalDate) => [
    ...m.runs.filter((r) => r.startedOn <= monday && m.rowOn(r.id, monday)),
    ...started.filter((r) => r.startedOn <= monday),
  ]
  const isPaused = (monday: LocalDate) => weekDays(monday).every(m.pauseOn)

  /** The review of the week before can still end every running card, because none is checked in this week (D52). */
  const isWaiting = (monday: LocalDate, others: Run[]) =>
    !m.closed.has(addDays(monday, -WEEK_DAYS)) &&
    others.some((r) => r.state === 'active' && r.startedOn < monday) &&
    !others.some((r) => m.isUsed(m.rowOn(r.id, monday)))

  const start = (card: CardSetup, monday: LocalDate, first: Pick<Run, 'asksFirst' | 'takesOver'> = {}) => {
    const { challengeId } = card
    // Taken again: what the person set before, and when the habit question is due, carry on (D37).
    const before = m.runs.filter((r) => r.challengeId === challengeId && !m.replaced(r)).at(-1)
    const askHabitAt = !before ? 10 : before.state === 'kept' ? Math.max(10, m.goodWeeks(before) + 2) : before.askHabitAt
    started.push({
      id: runIdOf(monday, challengeId), ...setupOf(card), detail: card.detail ?? before?.detail,
      startedOn: monday, state: 'active', askHabitAt, ...first, updatedAt: at,
    })
    saved.delete(challengeId)
  }

  /** The person chose this card in its own week, so it runs at once. Its question comes before the first check-in (D23). */
  const take = (w: PlanWeek, card: CardSetup) => {
    put(w.id, { ...card, chosen: true, joins: w.joins, outcome: 'started' })
    start(card, w.id, { asksFirst: m.safetyKinds(card).length > 0 || undefined })
  }

  /** The person swapped this run for another card, for a boon (D62). */
  const takeOver = (run: Run, card: CardSetup) => {
    const w = weeks.get(thisWeek)
    if (w && run.id === runIdOf(w.id, w.challengeId)) put(w.id, { ...card, chosen: true, joins: w.joins, outcome: 'started' })
    start(card, thisWeek, { takesOver: run.id })
  }

  /** The planned card starts, or another one if it cannot. */
  const begin = (w: PlanWeek, others: Run[]) => {
    if (usable(w) && ready(w, others)) {
      put(w.id, { ...w, outcome: 'started', gaveWay: undefined })
      return start(w, w.id)
    }
    const gaveWay = usable(w) && !w.outcome ? giveWay(w) : w.gaveWay
    const card = pick(w.id, { not: [w.challengeId, ...(w.skipped ?? [])], after: w.id })
    // Nothing is left for this week. It says so only once.
    if (!card) return w.outcome === 'madeRoom' ? undefined : put(w.id, { ...w, outcome: 'madeRoom', gaveWay })
    put(w.id, { ...card, skipped: w.skipped, outcome: 'started', gaveWay })
    start(card, w.id)
  }

  /** Makes room, and returns the card if the app has to say so: once for a card that moves on, and when it is saved. */
  const giveWay = (w: PlanWeek, asked = true) => {
    makeRoom(w, asked)
    const to = placeOf(w.challengeId, w.id)
    return to === 'saved' || (to && !w.moved) ? w.challengeId : undefined
  }

  /** Decides one week, if that is possible yet. */
  const decide = (monday: LocalDate) => {
    const w = weeks.get(monday)
    if (!w) return
    const others = runsIn(monday)
    const over = monday < thisWeek
    if (w.outcome && (over || others.length)) return
    const paused = isPaused(monday)
    if (paused) {
      // The pause can still end before the week does, and then the card starts (D28).
      if (!over) return
    } else {
      if (!others.length || (w.joins && ready(w, others))) return begin(w, others)
      if (!over && isWaiting(monday, others)) return
    }
    // The question of a paused week was not open, so it does not count as unanswered.
    const gaveWay = giveWay(w, !paused)
    put(monday, { ...w, outcome: 'madeRoom', gaveWay })
  }

  /** The person adds this card in a week, beside the running ones. Another card that was planned there makes room. */
  const join = (monday: LocalDate, card: CardSetup) => {
    const w = weeks.get(monday)
    if (w?.challengeId === card.challengeId) return put(monday, { ...w, chosen: true, joins: true })
    const gaveWay = w && giveWay(w)
    put(monday, { ...setupOf(card), chosen: true, joins: true, skipped: w?.skipped, gaveWay })
    saved.delete(card.challengeId)
  }

  const settle = () => {
    const { adult, startOn } = settings
    if (!adult || !startOn) return
    const first = coming()[0]?.id ?? thisWeek
    for (let monday = first < thisWeek ? first : thisWeek; monday <= thisWeek; monday = addDays(monday, WEEK_DAYS)) {
      at = dayStart(monday)
      tidy(later(startOn, monday))
      if (monday < startOn) continue
      decide(monday)
      tidy(monday)
    }
  }

  /* ---------- Looking ahead ---------- */

  /** The first Monday that is not decided. This week’s own while its card waits, or once the review leaves it free. */
  const openMonday = () => {
    const w = weeks.get(thisWeek)
    return w && (!w.outcome || (!runsIn(thisWeek).length && usable(w) && ready(w, []))) ? thisWeek : m.nextMonday
  }
  const runsOn = (monday: LocalDate) =>
    monday > thisWeek ? m.stackOn(monday) : runsIn(monday).filter((r) => inStack(r, m.today))

  /** Where the card of this week would go, without moving it. */
  const wouldGo = (w: PlanWeek): Pick<NextWeek, 'makesRoom' | 'toldBefore'> => {
    const before = [weeks, saved] as const
    ;[weeks, saved] = [new Map(weeks), new Map(saved)]
    makeRoom(w, !isPaused(w.id))
    const to = placeOf(w.challengeId, w.id)
    ;[weeks, saved] = before
    if (!to) return {}
    return { makesRoom: { challenge: byId.get(w.challengeId)!, to }, ...(w.moved && to !== 'saved' && { toldBefore: true }) }
  }

  const view = (w: PlanWeek): PlannedCard => {
    const challenge = byId.get(w.challengeId)!
    return {
      week: w.id, challenge, level: w.level, amount: m.amountOf(challenge, w), cue: w.cue, detail: w.detail,
      needsCheck: isUnanswered(w), paused: isPaused(w.id), canChange: w.id > thisWeek, chosen: !!w.chosen,
    }
  }

  /** What the open Monday brings. `asking`: the review can still add the card, so an open slot is an offer. */
  const next = (asking: boolean): NextWeek => {
    const week = openMonday()
    const w = weeks.get(week)
    if (!w || !usable(w)) return { week, what: 'nothing' }
    if (isPaused(week)) return { week, what: 'paused', ...wouldGo(w) }
    const others = runsOn(week)
    if (!others.length) return { week, what: 'starts', card: view(w) }
    const fits = m.fits(byId.get(w.challengeId)!, others)
    if (w.joins && fits) return { week, what: 'joins', card: view(w) }
    if (!asking || !m.slotOpen(others)) return { week, what: 'makesRoom', ...wouldGo(w) }
    if (fits) return { week, what: 'offer', card: view(w), ...wouldGo(w) }
    const other = pick(week, { not: [w.challengeId, ...(w.skipped ?? [])], beside: others })
    if (!other) return { week, what: 'makesRoom', ...wouldGo(w) }
    return { week, what: 'offer', card: view({ ...other, id: week, updatedAt: 0 }), ...wouldGo(w) }
  }

  /** The planned cards whose safety check can be answered now: from the Monday before they start (D24). */
  const asking = () =>
    coming().filter((w) => (w.id === thisWeek || w.id === m.nextMonday) && isUnanswered(w) && !isPaused(w.id))

  /** The card that had to make room this week, if the app says so. */
  const madeRoom = (): (MakesRoom & { told?: true }) | undefined => {
    const w = weeks.get(thisWeek)
    const challenge = byId.get(w?.gaveWay ?? '')
    const to = challenge && placeOf(challenge.id, thisWeek)
    if (!to) return
    // Not if the person added the card: then the review said that it joins, and its safety check had no answer.
    const told = w!.outcome === 'madeRoom' && !w!.joins && m.closed.has(addDays(thisWeek, -WEEK_DAYS))
    return { challenge: challenge!, to, ...(told && { told }) }
  }

  const savedCards = () =>
    [...saved.values()]
      .filter((s) => byId.has(s.challengeId))
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((s) => {
        const { challengeId, ...card } = setupOf(s)
        const challenge = byId.get(challengeId)!
        return { challenge, ...card, amount: m.amountOf(challenge, s) }
      })

  /** Puts the coming weeks and the saved cards back as they were. A week that was decided since stays. */
  const restore = (before: Restore) => {
    for (const { id, updatedAt, deleted, ...week } of before.plan) {
      const now = weeks.get(id)
      if (!deleted && !week.outcome && now && !now.outcome && now.updatedAt !== updatedAt) put(id, week)
    }
    for (const card of live(before.saved)) if (!saved.has(card.id)) saved.set(card.id, { ...card, updatedAt: at })
  }

  /* ---------- What to write ---------- */

  const changes = (): Change[] => {
    const diff = <T extends Synced>(table: Change['table'], before: T[], after: Map<string, T>): Change[] => {
      const old = new Map(before.map((r) => [r.id, r]))
      const newer = (r: T) => ({ ...r, updatedAt: Math.max(r.updatedAt, (old.get(r.id)?.updatedAt ?? -1) + 1) })
      return [
        ...[...after.values()].filter((r) => r !== old.get(r.id)).map((r) => ({ table, record: newer(r) })),
        ...live(before)
          .filter((r) => !after.has(r.id))
          .map((r) => ({ table, record: { ...newer({ ...r, updatedAt: at }), deleted: true as const } })),
      ]
    }
    return [
      ...diff('plan', m.state.plan, weeks),
      ...diff<SavedCard>('saved', m.state.saved, saved),
      ...diff('runs', m.state.runs, new Map([...live(m.state.runs), ...started].map((r) => [r.id, r]))),
    ]
  }

  return {
    week: (monday: LocalDate) => weeks.get(monday) ?? (monday > thisWeek ? withNextYear().get(monday) : undefined),
    covers: (monday: LocalDate) => monday >= settings.startOn! && monday < endFrom(nextYear),
    nextYear,
    /** From this Monday on, next year has recommendations. */
    nextYearFrom: addDays(nextYear, -AHEAD),
    withNextYear,
    put, clear, coming, savedSetup, pick, take, takeOver, join, mustAnswer, settle, changes,
    openMonday, runsOn, next, asking, madeRoom, view, savedCards, restore,
  }
}

/** What time did to the plan: random cards for open weeks, planned cards that started, and those that had to make room. */
export function settle(m: Model): Change[] {
  const plan = openPlan(m)
  plan.settle()
  return plan.changes()
}
