/** Facts derived from the state at one moment. Both the reducer and the view models read from here. */
import type { screenOwn } from '../safety'
import type {
  Amount, AppState, BadgeKind, CardSetup, Challenge, DayCount, LocalDate, Pause, Pip, Refusal, Run, RunWeek, SafetyKind, Stage, Suit,
  Synced, WeekResult,
} from '../types'
import { addDays, daysBetween, later, localDate, localTime, mondayOf, weekDays } from './dates'

export const MAX_BOONS = 4
export const MAX_ACTIVE = 3
export const STEADY_WEEKS = 4
export const WEEK_DAYS = 7

export const live = <T extends Synced>(records: T[]) => records.filter((r) => !r.deleted)

export const isGood = (result?: WeekResult) => result === 'full' || result === 'covered'

/** What fills a day (D50). */
type Filled = Extract<Pip, 'done' | 'rest' | 'covered' | 'paused'>

export interface Progress {
  /** Monday to Sunday. Undefined: nothing fills the day yet. */
  days: (Filled | undefined)[]
  done: number
  rest: number
  covered: number
  /** Days off still free, paused days counted as used. Below 0 the goal is out of reach. */
  spare: number
}

/** The card is in the stack on this day, or waits for its first week. */
export const inStack = (run: Run, date: LocalDate) => run.state === 'active' || (run.endedOn ?? '') > date

/** Sync merges record by record and arrays arrive in any order, so everything read here is sorted or looked up. */
export type Model = ReturnType<typeof read>

export function read(state: AppState, library: Challenge[], screen: typeof screenOwn, now: Date) {
  const today = localDate(now)
  const thisWeek = mondayOf(today)
  const settings = state.settings
  const own = live(state.own).filter((c) => !c.removed).sort((a, b) => a.id.localeCompare(b.id))
  const checkIns = live(state.checkIns)
  const boons = live(state.boons)
  const pauses = live(state.pauses).sort((a, b) => a.from.localeCompare(b.from) || a.id.localeCompare(b.id))
  const closed = new Set(live(state.weeks).map((w) => w.id))
  const balance = boons.reduce((sum, b) => sum + b.amount, 0)

  const all: Challenge[] = [...library, ...own]
  /** Removed own challenges too, so that finished runs keep their name and suit. */
  const challengeOf = (id: string): Challenge | undefined =>
    library.find((c) => c.id === id) ?? state.own.find((c) => c.id === id)

  const pauseOn = (date: LocalDate): Pause | undefined =>
    pauses.find((p) => p.from <= date && (p.backOn === undefined || date < p.backOn))

  /* ---------- The stack ---------- */

  const byOldest = (a: Run, b: Run) => a.startedOn.localeCompare(b.startedOn) || a.id.localeCompare(b.id)
  const byNewest = (a: Run, b: Run) => byOldest(b, a)

  const keptChecks = live(state.keptChecks).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const lastKeptCheck = (runId: string) => keptChecks.filter((k) => k.runId === runId).at(-1)

  /** A fast and a workout never run together (D20). */
  const clash = (challenge: Challenge, others: Run[]) => {
    const isFast = (c: Challenge) => c.safety === 'fasting'
    const isWorkout = (c: Challenge) => c.workout || c.safety === 'workout'
    return others
      .map((r) => challengeOf(r.challengeId)!)
      .some((c) => (isFast(challenge) && isWorkout(c)) || (isWorkout(challenge) && isFast(c)))
  }

  /** The challenge cannot run beside these runs. */
  const conflict = (challenge: Challenge, others: Run[]) =>
    others.length >= MAX_ACTIVE || others.some((r) => r.challengeId === challenge.id) || clash(challenge, others) ||
    (challenge.food && others.some((r) => challengeOf(r.challengeId)!.food))

  /** The day a card leaves for good if two phones disagree: its last check-in, so that nothing filled in is lost. */
  const lastUsed = (run: Run) =>
    checkIns.filter((c) => c.runId === run.id).reduce((last, c) => later(last, c.date), run.startedOn)

  /** Runs that gave the rest of their week to another card (D62). Another phone can have changed them since. */
  const takenOver = new Set(live(state.runs).map((r) => r.takesOver))
  const runs: Run[] = []
  /** Two phones can each add a card. One that breaks a rule beside the older cards counts as stopped. */
  const overruled: Run[] = []
  // Records that point at a challenge, run or week that is not there are ignored.
  for (const run of live(state.runs).filter((r) => challengeOf(r.challengeId)).sort(byOldest)) {
    const others = runs.filter((r) => inStack(r, later(today, run.startedOn)))
    const twice = run.takesOver !== undefined && others.some((r) => r.takesOver === run.takesOver)
    if (inStack(run, today) && (takenOver.has(run.id) || twice || conflict(challengeOf(run.challengeId)!, others))) {
      const last = lastUsed(run)
      const stopped: Run = { ...run, state: 'finished', endedOn: last < today ? last : today }
      overruled.push(stopped)
      runs.push(stopped)
    } else runs.push(run)
  }
  const runById = new Map(runs.map((r) => [r.id, r]))
  const runOf = (row: RunWeek) => runById.get(row.runId)!
  /** A card that ends next Monday is still active today (D52). */
  const stateOf = (run: Run): Run['state'] => (inStack(run, today) ? 'active' : run.state)
  /** Newest first. */
  const stackOn = (date: LocalDate) => runs.filter((r) => inStack(r, date)).sort(byNewest)

  const checkedIn = new Set(checkIns.map((c) => c.runId))
  /** It ran: not stopped before its first week. */
  const ran = (run: Run) => !run.endedOn || run.endedOn > run.startedOn || checkedIn.has(run.id)
  /** The same challenge was taken again, so this run is history: not asked about, not counted as a habit, not listed. */
  const replaced = (run: Run) =>
    runs.some((r) => r !== run && r.challengeId === run.challengeId && ran(r) && (!ran(run) || r.startedOn > run.startedOn))

  /* ---------- Safety after a pause (D32) ---------- */

  /** The safety checks of a card: its challenge's, and one that an own amount brings in (D8). */
  const safetyKinds = (run: CardSetup): SafetyKind[] => {
    const challenge = challengeOf(run.challengeId)!
    const { name, title } = challenge
    const amount = amountFor(challenge, run)
    const fromAmount = run.level === 'own' ? screen({ name, title, standard: amount, light: amount }).safety : undefined
    return [...new Set([fromAmount, challenge.safety].filter((k) => k !== undefined))]
  }

  /** The pause took a day from the running card. A kept habit goes on after it has left the stack. */
  const touches = (run: Run, pause: Pause) => {
    const first = later(pause.from, run.startedOn)
    return first < pause.backOn! && (run.state !== 'finished' || inStack(run, first))
  }

  const cleared = new Set(live(state.clearances).map((c) => c.id))
  /** Pauses that are over and have no answer yet. An answer covers every pause before it too. */
  const unanswered = (run: Run): Pause[] => {
    if (!safetyKinds(run).length) return []
    const until = pauses.filter((p) => cleared.has(`${run.id}:${p.id}`)).reduce((last, p) => later(last, p.backOn!), '')
    return pauses.filter((p) => p.backOn !== undefined && p.backOn <= today && p.backOn > until && touches(run, p))
  }

  /**
   * The card cannot be checked in on this day before the question is answered. The workout check only advises (D24),
   * and a kept habit is never blocked.
   */
  const awaitsSafety = (run: Run, date: LocalDate) =>
    stateOf(run) !== 'kept' && safetyKinds(run).some((k) => k !== 'workout') &&
    (run.asksFirst || unanswered(run).some((p) => date >= p.backOn!))

  /** The question is open now. A kept habit is asked with its next weekly check, and until it is answered. */
  const asksSafety = (run: Run) => {
    const open = unanswered(run)
    const asksFirst = run.asksFirst && safetyKinds(run).length > 0
    if ((!asksFirst && !open.length) || pauseOn(today) || replaced(run)) return false
    if (stateOf(run) !== 'kept') return inStack(run, today)
    return keptDue(run) || open.some((p) => (lastKeptCheck(run.id)?.date ?? '') >= p.backOn!)
  }

  /* ---------- Weeks ---------- */

  const covers = boons.filter((b) => b.kind === 'cover')
  const checkInOn = new Map(checkIns.map((c) => [`${c.runId}:${c.date}`, c]))
  const coverOn = new Set(covers.map((b) => `${b.runId}:${b.date}`))
  /** The weeks of each run with a check-in or a cover, up to now. */
  const usedWeeks = new Map<string, Set<LocalDate>>()
  for (const { runId, date } of [...checkIns, ...covers]) {
    const weekId = mondayOf(date)
    if (weekId <= thisWeek) usedWeeks.set(runId!, (usedWeeks.get(runId!) ?? new Set()).add(weekId))
  }

  const fillOf = (runId: string, date: LocalDate): Filled | undefined => {
    const keys = [runId, runById.get(runId)?.takesOver].map((id) => `${id}:${date}`)
    const found = keys.map((key) => checkInOn.get(key)).filter((c) => c !== undefined)
    if (found.some((c) => !c.rest)) return 'done'
    if (keys.some((key) => coverOn.has(key))) return 'covered'
    if (found.length) return 'rest'
    return pauseOn(date) && 'paused'
  }
  /** The week in which this card took over from another one (D62). */
  const isSwapWeek = (row: RunWeek) => runOf(row).takesOver !== undefined && runOf(row).startedOn === row.weekId
  const progress = (row: RunWeek): Progress => {
    const days = weekDays(row.weekId).map((date) => fillOf(row.runId, date))
    const count = (kind: Filled) => days.filter((d) => d === kind).length
    const rest = count('rest')
    return {
      days, rest, done: count('done'), covered: count('covered'),
      spare: WEEK_DAYS - row.amount.activeDays - rest - count('paused'),
    }
  }

  /** Something is checked in or covered in this week. */
  const isUsed = (row?: RunWeek) => row !== undefined && progress(row).days.some((d) => d && d !== 'paused')

  /** D50: all seven days filled, and enough of them active. With a boon or a paused day it is a good week, not a full one. */
  const resultOf = (row: RunWeek): WeekResult => {
    const { days, done, rest, covered } = progress(row)
    const needed = row.amount.activeDays
    if (days.every(Boolean) && done + covered >= needed) {
      return done >= needed && !days.includes('paused') && !isSwapWeek(row) ? 'full' : 'covered'
    }
    if (weekDays(row.weekId).some(pauseOn)) return 'paused'
    const { endedOn } = runOf(row)
    const stopped = endedOn !== undefined && endedOn < addDays(row.weekId, WEEK_DAYS)
    return stopped || done + rest > 0 ? 'short' : 'empty'
  }

  const recorded = new Map(live(state.runWeeks).map((rw) => [rw.id, rw]))
  /**
   * Every card in every week, oldest week first. A card carries on unchanged each Monday, so a missing record is worked
   * out here. The week in which a card ended counts only if it was used or written down.
   */
  const worked = (run: Run): RunWeek[] => {
    const { id: runId, level, endedOn } = run
    const amount = amountFor(challengeOf(run.challengeId)!, run)
    const weekIds = new Set(usedWeeks.get(runId))
    // The days of the card it took over from count too (D62), also if it was stopped before its first check-in.
    if (run.takesOver && usedWeeks.get(run.takesOver)?.has(run.startedOn)) weekIds.add(run.startedOn)
    for (let id = run.startedOn; id <= thisWeek && (!endedOn || addDays(id, WEEK_DAYS) <= endedOn); id = addDays(id, WEEK_DAYS)) {
      weekIds.add(id)
    }
    return [...weekIds].map((weekId) => ({ id: `${weekId}:${runId}`, weekId, runId, level, amount, updatedAt: 0 }))
  }
  /** Challenges that had their first week. From the second on, one with `thenDays` needs that many days (D40). */
  const begun = new Set<string>()
  const ease = (challenge: Challenge, amount: Amount): Amount =>
    challenge.thenDays && begun.has(challenge.id) ? { ...amount, activeDays: challenge.thenDays } : amount
  /** The days off that the card before had taken stay, so the new card cannot ask for more than the days that are left. */
  const fitWeek = (row: RunWeek): RunWeek => {
    if (!isSwapWeek(row)) return row
    const off = weekDays(row.weekId).filter((date) => fillOf(runOf(row).takesOver!, date) === 'rest').length
    return { ...row, amount: { ...row.amount, activeDays: Math.min(row.amount.activeDays, WEEK_DAYS - off) as DayCount } }
  }

  /** The card that took over has the days of these rows. */
  const handedOver = new Set(runs.filter((r) => r.takesOver).map((r) => `${r.startedOn}:${r.takesOver}`))
  const rows: RunWeek[] = [
    ...[...recorded.values()].filter((rw) => runById.has(rw.runId)),
    ...runs.flatMap(worked).filter((rw) => !recorded.has(rw.id)),
  ]
    .filter((rw) => !handedOver.has(rw.id))
    .sort((a, b) => a.weekId.localeCompare(b.weekId) || byNewest(runOf(a), runOf(b)))
    // One week after the other, because the first one changes what the later ones need.
    .map((stored) => {
      const challenge = challengeOf(runOf(stored).challengeId)!
      const done = closed.has(stored.weekId)
      // A reviewed record stays as it was answered.
      const row = done && recorded.has(stored.id) ? stored : fitWeek({ ...stored, amount: ease(challenge, stored.amount) })
      begun.add(challenge.id)
      // A good week stays good. Anything else follows the check-ins, which another phone can bring in later.
      return done && !isGood(row.result) ? { ...row, result: resultOf(row) } : row
    })
  const amountOf = (challenge: Challenge, run: CardSetup) => ease(challenge, amountFor(challenge, run))

  /** Rows that were only worked out so far. A command writes them before it changes what they are worked out from. */
  const missingRows = (runId: string) => rows.filter((rw) => rw.runId === runId && !recorded.has(rw.id))

  const openRows = (runId: string) => rows.filter((rw) => rw.runId === runId && !closed.has(rw.weekId))

  const rowById = new Map(rows.map((rw) => [rw.id, rw]))
  /** The card's row in the week that holds this day. */
  const rowOn = (runId: string, date: LocalDate) => rowById.get(`${mondayOf(date)}:${runId}`)

  /** A day can be changed until the review of its week is answered (D47). */
  const isOpen = (row: RunWeek, date: LocalDate) => {
    const run = runOf(row)
    return (
      !closed.has(row.weekId) && !pauseOn(date) && !awaitsSafety(run, date) &&
      (date === today ? inStack(run, today) : date < today && date <= (run.endedOn ?? today))
    )
  }

  /** Every open week that is over, and on Sunday this week once all its days are filled. */
  const dueWeeks = (): LocalDate[] => {
    const isDue = (weekId: LocalDate) =>
      addDays(weekId, WEEK_DAYS) <= today ||
      (addDays(weekId, WEEK_DAYS - 1) === today &&
        rows.every((rw) => rw.weekId !== weekId || !inStack(runOf(rw), today) || progress(rw).days.every(Boolean)))
    return [...new Set(rows.map((rw) => rw.weekId))].filter((weekId) => !closed.has(weekId) && isDue(weekId))
  }

  /**
   * The review would close days that still wait for a safety answer which can be given now (D32), so it waits too.
   * A workout check and a kept habit block no day, and during a pause nothing is asked.
   */
  const reviewHeld = () =>
    dueWeeks().some((weekId) =>
      rows.some((rw) => {
        const run = runOf(rw)
        const last = run.endedOn !== undefined && run.endedOn < today ? run.endedOn : today
        return (
          rw.weekId === weekId && asksSafety(run) &&
          weekDays(weekId).some((date) => date <= last && !fillOf(run.id, date) && awaitsSafety(run, date))
        )
      }),
    )

  /** The runs with a week in the year. One that was swapped for a boon had some days of its last week (D62). */
  const hadWeek = new Set([...rows.map((rw) => rw.runId), ...runs.map((r) => r.takesOver)])

  /** The Mondays the review covers. */
  const weeksToReview = (): LocalDate[] => (reviewHeld() ? [] : dueWeeks())

  /* ---------- Rewards: only from closed weeks (D48) ---------- */

  const closedRows = rows.filter((rw) => closed.has(rw.weekId))
  /** Good weeks of a challenge: a card that is taken again carries them on (D37). */
  const goodWeeks = ({ challengeId }: CardSetup, among = closedRows) => {
    const good = among.filter((rw) => runOf(rw).challengeId === challengeId && isGood(rw.result))
    return new Set(good.map((rw) => rw.weekId)).size
  }

  /**
   * The Monday of the fourth good week in a row of the standard version, the first time that happens (D31).
   * A paused week does not break the row. Every other week does: light, short, empty, swapped (D62), or without the card.
   */
  const fourInARow = (challengeId: string, closing: RunWeek[]): LocalDate | undefined => {
    const mine = [...closedRows, ...closing].filter((rw) => runOf(rw).challengeId === challengeId)
    const [first, last] = [mine.map((rw) => rw.weekId).sort()[0], mine.map((rw) => rw.weekId).sort().at(-1)!]
    let count = 0
    for (let id = first; id !== undefined && id <= last; id = addDays(id, WEEK_DAYS)) {
      const week = mine.filter((rw) => rw.weekId === id)
      if (week.length ? week.some((rw) => rw.result === 'paused') : weekDays(id).some(pauseOn)) continue
      count = week.some((rw) => isGood(rw.result) && rw.level === 'standard' && !isSwapWeek(rw)) ? count + 1 : 0
      if (count === 4) return id
    }
  }

  /** A check-in on the day after a missed one, pauses aside. Missed: still empty when the review is answered (D52). */
  const isComeback = (row: RunWeek) =>
    weekDays(row.weekId).some((date) => {
      if (!checkInOn.has(`${row.runId}:${date}`)) return false
      let before = addDays(date, -1)
      for (let pause = pauseOn(before); pause; pause = pauseOn(before)) before = addDays(pause.from, -1)
      return rowOn(row.runId, before) !== undefined && !fillOf(row.runId, before)
    })

  /** Badges that are earned but not held. `closing`: rows with a result that the review is about to close. */
  const newBadges = (closing: RunWeek[] = []): BadgeKind[] => {
    const done = [...closedRows, ...closing]
    const fullSuits = new Set<Suit>()
    for (const rw of done) if (rw.result === 'full') fullSuits.add(challengeOf(runOf(rw).challengeId)!.suit)
    // A week away is not a week of the 13, 26 or 52.
    const weeks = new Set(done.filter((rw) => progress(rw).done + progress(rw).rest > 0).map((rw) => rw.weekId)).size
    const earned: Record<BadgeKind, boolean> = {
      firstFullWeek: fullSuits.size > 0,
      allSuits: fullSuits.size === 4,
      steady: runs.some((r) => goodWeeks(r, done) >= STEADY_WEEKS),
      kept: runs.some((r) => r.state === 'kept'),
      comeback: done.some(isComeback),
      firstOwn: live(state.own).length > 0,
      weeks13: weeks >= 13,
      weeks26: weeks >= 26,
      weeks52: weeks >= 52,
    }
    const held = new Set(live(state.badges).map((b) => b.id))
    return (Object.keys(earned) as BadgeKind[]).filter((k) => earned[k] && !held.has(k))
  }

  /* ---------- A new card ---------- */

  /** In its first week a card can be swapped until something is checked in (D23). */
  const canSwap = (run: Run) =>
    run.state === 'active' && run.startedOn === thisWeek && !run.takesOver && !isUsed(rowOn(run.id, thisWeek))
  /** Once a week, a boon swaps a card while it has a day left (D62). Not while the swap is free. */
  const canSwapForBoon = (run: Run) =>
    inStack(run, today) && !closed.has(thisWeek) && rowOn(run.id, today) !== undefined && !pauseOn(today) && !canSwap(run) &&
    !boons.some((b) => b.id === `swap:${thisWeek}`) && weekDays(thisWeek).some((date) => date >= today && !fillOf(run.id, date))

  /** The first Monday (D22). A sync can bring in weeks from before this phone was set up. */
  const startOn = settings.startOn ?? thisWeek
  const firstWeek = rows.length && rows[0].weekId < startOn ? rows[0].weekId : startOn
  /** The next Monday a card can start on. */
  const nextMonday = later(startOn, addDays(thisWeek, WEEK_DAYS))

  /** Good weeks the newest of these cards still needs before another can join. */
  const goodWeeksToAdd = (stack = stackOn(nextMonday)) =>
    stack.length ? Math.max(0, STEADY_WEEKS - goodWeeks([...stack].sort(byNewest)[0])) : 0
  /** Another card can join these (D26). */
  const slotOpen = (stack: Run[]) => stack.length < MAX_ACTIVE && goodWeeksToAdd(stack) === 0

  /** A kept habit still counts beside a fast or a workout, unless its latest check says it is over (D20). */
  const keptOnes = () =>
    runs.filter((r) => r.state === 'kept' && !replaced(r) && lastKeptCheck(r.id)?.stillDoing !== false)

  /** The challenge can run beside these runs and the kept habits. */
  const fits = (challenge: Challenge, others: Run[]) => !conflict(challenge, others) && !clash(challenge, keptOnes())

  /** Why a challenge cannot be planned. Its safety check is asked in the week before it starts. */
  const blocked = (id: string): Refusal | undefined => {
    if (!settings.adult || !settings.startOn) return 'notSetUp'
    const challenge = all.find((c) => c.id === id)
    if (!challenge) return 'unknownChallenge'
    if (settings.hiddenChallenges.includes(id)) return 'notAllowed'
    if (stackOn(nextMonday).some((r) => r.challengeId === id)) return 'alreadyRunning'
    return clash(challenge, keptOnes()) ? 'fastAndWorkout' : undefined
  }

  /** Two “no” answers in a row, and next week has a free slot: offer the card again. It stays kept until then (D34). */
  const offeredBack = (run: Run) => {
    if (run.state !== 'kept' || stateOf(run) !== 'kept' || replaced(run) || blocked(run.challengeId)) return false
    const lastTwo = keptChecks.filter((k) => k.runId === run.id).slice(-2)
    const others = stackOn(nextMonday)
    const taken = live(state.plan).some((w) => w.id === nextMonday && (w.joins || w.challengeId === run.challengeId))
    return (
      lastTwo.length === 2 && lastTwo.every((k) => !k.stillDoing) &&
      !taken && slotOpen(others) && fits(challengeOf(run.challengeId)!, others)
    )
  }

  /** A kept habit is asked about seven days after it was kept, and seven days after each answer (D21). */
  const keptDue = (run: Run) =>
    run.state === 'kept' && !replaced(run) && today >= addDays(lastKeptCheck(run.id)?.date ?? run.endedOn ?? today, WEEK_DAYS)

  /** An ended pause that covered a day, for this many days from the first day back. */
  const afterPause = (days: number) =>
    pauses.filter((p) => p.backOn !== undefined && p.from < p.backOn && p.backOn <= today && today < addDays(p.backOn, days))

  return {
    state, now, today, thisWeek, time: localTime(now), settings, own, runs, overruled, rows, checkIns, boons, pauses, balance, all,
    challengeOf, closed, pauseOn, runOf, stateOf, stackOn, byNewest, clash, keptOnes, progress, resultOf, missingRows, openRows, rowOn, isOpen,
    weeksToReview, reviewHeld, closedRows, isUsed, checkInOn, canSwap, canSwapForBoon, hadWeek, goodWeeks, fourInARow, newBadges, blocked, keptDue,
    firstWeek, nextMonday, goodWeeksToAdd, slotOpen, fits,
    offeredBack, replaced, amountOf,
    safetyKinds, unanswered, awaitsSafety, asksSafety, afterPause,
  }
}

/** An own amount keeps the days of the card (D30). */
export const amountFor = (challenge: Challenge, run: Pick<Run, 'level' | 'ownAmount'>): Amount => {
  if (run.level !== 'own') return challenge[run.level]
  return run.ownAmount ? { ...run.ownAmount, activeDays: challenge.standard.activeDays } : challenge.standard
}

/** D5 */
export const corner = (state: Run['state'], good: number): number | 'K' => (state === 'kept' ? 'K' : Math.min(10, good + 1))

export const stage = (state: Run['state'], good: number): Stage =>
  state === 'kept' ? 'kept' : good >= STEADY_WEEKS ? 'steady' : good >= 1 ? 'tried' : 'new'

/** Boons for a holiday pause: one for each started week. */
export const holidayCost = (from: LocalDate, backOn: LocalDate) => Math.ceil(daysBetween(from, backOn) / 7)

/** D3: `needed` are the active days. */
export const coverLimit = (needed: number) => Math.min(2, Math.floor(needed / 2))
