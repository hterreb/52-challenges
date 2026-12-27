/** Facts derived from the state at one moment. Both the reducer and the view models read from here. */
import type {
  Amount, AppState, BadgeKind, Challenge, LocalDate, Pause, Refusal, Run, RunWeek, Stage, Suit, Synced, Week, WeekResult,
} from '../types'
import { addDays, daysBetween, later, localDate, localTime } from './dates'

export const MAX_BOONS = 4
export const MAX_ACTIVE = 3
export const STEADY_WEEKS = 4
export const WEEK_DAYS = 7

export const live = <T extends Synced>(records: T[]) => records.filter((r) => !r.deleted)

export interface Progress {
  done: LocalDate[]
  covered: LocalDate[]
  /** Done and covered days, never above the days needed. */
  count: number
  needed: number
}

/** Sync merges record by record and arrays arrive in any order, so everything read here is sorted or looked up. */
export type Model = ReturnType<typeof read>

export function read(state: AppState, library: Challenge[], now: Date) {
  const today = localDate(now)
  const settings = state.settings
  const own = live(state.own).sort((a, b) => a.id.localeCompare(b.id))
  const weeks = live(state.weeks).sort(
    (a, b) => a.startedOn.localeCompare(b.startedOn) || a.index - b.index || a.id.localeCompare(b.id),
  )
  const checkIns = live(state.checkIns)
  const boons = live(state.boons)
  const pauses = live(state.pauses).sort((a, b) => a.from.localeCompare(b.from) || a.id.localeCompare(b.id))
  // A merge can leave several weeks unreviewed. The one that started first stays open; the others count as closed.
  const [open, ...strays] = weeks.filter((w) => !w.reviewedOn)
  const nextIndex = Math.max(0, ...weeks.map((w) => w.index)) + 1
  const balance = boons.reduce((sum, b) => sum + b.amount, 0)

  const all: Challenge[] = [...library, ...own]
  /** Deleted own challenges too, so that finished runs keep their name and suit. */
  const challengeOf = (id: string): Challenge | undefined =>
    library.find((c) => c.id === id) ?? state.own.find((c) => c.id === id)

  // Records that point at a challenge, run or week that is not there are ignored.
  const runs = live(state.runs).filter((r) => challengeOf(r.challengeId))
  const rows = live(state.runWeeks).filter(
    (rw) => runs.some((r) => r.id === rw.runId) && weeks.some((w) => w.id === rw.weekId),
  )

  const pauseOn = (date: LocalDate): Pause | undefined =>
    pauses.find((p) => p.from <= date && (p.backOn === undefined || date < p.backOn))

  /** The unpaused days of a week, in order. Fewer than seven only while an open pause blocks the rest. */
  const weekDays = (week: Week): LocalDate[] => {
    const days: LocalDate[] = []
    let date = week.startedOn
    while (days.length < WEEK_DAYS) {
      const pause = pauseOn(date)
      if (!pause) {
        days.push(date)
        date = addDays(date, 1)
      } else if (pause.backOn) date = pause.backOn
      else break
    }
    return days
  }

  /** The first day a week after this one can start (D1). */
  const dayAfter = (week: Week) => addDays(weekDays(week)[WEEK_DAYS - 1] ?? addDays(week.startedOn, 6), 1)

  /** The day a new week would start if it were created now. */
  const nextStart = () => {
    const last = weeks.filter((w) => w.reviewedOn).at(-1)
    return later(later(today, settings.startOn ?? today), last ? dayAfter(last) : today)
  }

  /** A card taken on day 1 or earlier joins the open week. */
  const joinsOpenWeek = () => open !== undefined && !weekDays(open).some((d) => d < today)

  /** The day a card taken now would start. */
  const newCardStart = () => (!open ? nextStart() : joinsOpenWeek() ? open.startedOn : later(today, dayAfter(open)))

  const progress = (runWeek: RunWeek): Progress => {
    // The open week also counts days that another phone filed under a different week.
    const days = runWeek.weekId === open?.id ? weekDays(open) : []
    const mine = (r: { runId?: string; weekId?: string; date: LocalDate }) =>
      r.runId === runWeek.runId && (r.weekId === runWeek.weekId || days.includes(r.date))
    const done = checkIns.filter(mine).map((c) => c.date).sort()
    const covered = boons
      .filter((b) => b.kind === 'cover' && mine(b) && !done.includes(b.date))
      .map((b) => b.date)
    const needed = runWeek.amount.days
    return { done, covered, needed, count: Math.min(needed, done.length + covered.length) }
  }

  const resultOf = (p: Progress): WeekResult =>
    p.done.length >= p.needed ? 'full' : p.done.length + p.covered.length >= p.needed ? 'covered' : 'short'

  /** A stray week has no review, so its result is worked out here. */
  const runWeeks = rows.map((rw) =>
    !rw.result && strays.some((w) => w.id === rw.weekId) ? { ...rw, result: resultOf(progress(rw)) } : rw,
  )

  const runWeeksOf = (week: Week) => runWeeks.filter((rw) => rw.weekId === week.id)

  /** The open week's rows for cards that still run. */
  const openRows = () =>
    runWeeks.filter((rw) => rw.weekId === open?.id && runs.some((r) => r.id === rw.runId && r.state === 'active'))

  /** Open once day 7 is over, or on day 7 when every running challenge has reached its goal (D1). */
  const reviewDue = () => {
    if (!open) return false
    const last = weekDays(open)[WEEK_DAYS - 1]
    if (!last || today < last) return false
    return today > last || openRows().every((rw) => progress(rw).count >= rw.amount.days)
  }

  const goodWeeks = (runId: string) =>
    runWeeks.filter((rw) => rw.runId === runId && (rw.result === 'full' || rw.result === 'covered')).length

  const byNewest = (a: Run, b: Run) => b.startedOn.localeCompare(a.startedOn) || b.id.localeCompare(a.id)
  const activeRuns = () => runs.filter((r) => r.state === 'active').sort(byNewest)

  /** Good weeks the newest card still needs before another can join. */
  const goodWeeksToAdd = () => {
    const newest = activeRuns()[0]
    return newest ? Math.max(0, STEADY_WEEKS - goodWeeks(newest.id)) : 0
  }

  const keptChecks = live(state.keptChecks).sort(
    (a, b) => a.date.localeCompare(b.date) || a.updatedAt - b.updatedAt || a.id.localeCompare(b.id),
  )
  const lastKeptCheck = (runId: string) => keptChecks.filter((k) => k.runId === runId).at(-1)

  /** A kept habit is asked about seven days after it was kept, and seven days after each answer (D21). */
  const keptDue = (run: Run) => {
    const since = lastKeptCheck(run.id)?.date ?? run.endedOn
    return run.state === 'kept' && weeks.length > 0 && (!since || today >= addDays(since, WEEK_DAYS))
  }

  /** True if this challenge is a fast and a workout is still being done, or the other way round (D20). */
  const clashes = (challenge: Challenge) => {
    const isFast = (c: Challenge) => c.safety === 'fasting'
    const isWorkout = (c: Challenge) => c.workout || c.safety === 'workout'
    return runs.some((run) => {
      const done = run.state === 'active' || (run.state === 'kept' && lastKeptCheck(run.id)?.stillDoing !== false)
      const other = done && run.challengeId !== challenge.id ? challengeOf(run.challengeId) : undefined
      return !!other && ((isFast(challenge) && isWorkout(other)) || (isWorkout(challenge) && isFast(other)))
    })
  }

  /** Why a challenge cannot be taken now. The safety check is asked for separately. */
  const blocked = (id: string): Refusal | undefined => {
    if (!settings.adult || !settings.startOn) return 'notSetUp'
    const challenge = all.find((c) => c.id === id)
    if (!challenge) return 'unknownChallenge'
    if (settings.hiddenChallenges.includes(id)) return 'notAllowed'
    const active = activeRuns()
    if (active.some((r) => r.challengeId === id)) return 'alreadyRunning'
    if (active.length >= MAX_ACTIVE) return 'stackFull'
    if (goodWeeksToAdd() > 0) return 'newestNotSteady'
    const others = active.map((r) => challengeOf(r.challengeId)).filter((c) => c !== undefined)
    if (challenge.food && others.some((c) => c.food)) return 'oneFoodAtATime'
    if (clashes(challenge)) return 'fastAndWorkout'
    return undefined
  }

  /** Badges the state has earned but does not hold yet. 'comeback' is given at check-in. */
  const newBadges = (): BadgeKind[] => {
    const fullSuits = new Set<Suit>()
    for (const rw of runWeeks) {
      if (rw.result !== 'full') continue
      const run = runs.find((r) => r.id === rw.runId)
      const suit = run && challengeOf(run.challengeId)?.suit
      if (suit) fullSuits.add(suit)
    }
    const reviewed = weeks.filter((w) => w.reviewedOn).length
    const earned: Record<Exclude<BadgeKind, 'comeback'>, boolean> = {
      firstFullWeek: fullSuits.size > 0,
      allSuits: fullSuits.size === 4,
      steady: runs.some((r) => goodWeeks(r.id) >= STEADY_WEEKS),
      kept: runs.some((r) => r.state === 'kept'),
      firstOwn: own.length > 0,
      weeks13: reviewed >= 13,
      weeks26: reviewed >= 26,
      weeks52: reviewed >= 52,
    }
    const held = new Set(live(state.badges).map((b) => b.id))
    return (Object.keys(earned) as (keyof typeof earned)[]).filter((k) => earned[k] && !held.has(k))
  }

  return {
    state, now, today, time: localTime(now), settings, own, runs, weeks, runWeeks, checkIns, boons, pauses, open, strays, nextIndex, openRows,
    balance,
    all, challengeOf, pauseOn, weekDays, dayAfter, nextStart, joinsOpenWeek, newCardStart, progress, resultOf, runWeeksOf, reviewDue, goodWeeks,
    activeRuns, byNewest, goodWeeksToAdd, blocked, clashes, keptDue, newBadges,
  }
}

export const amountFor = (challenge: Challenge, run: Pick<Run, 'level' | 'ownAmount'>): Amount =>
  run.level === 'own' ? (run.ownAmount ?? challenge.standard) : challenge[run.level]

/** D5 */
export const corner = (run: Run, good: number): number | 'K' => (run.state === 'kept' ? 'K' : Math.min(10, good + 1))

export const stage = (run: Run, good: number): Stage =>
  run.state === 'kept' ? 'kept' : good >= STEADY_WEEKS ? 'steady' : good >= 1 ? 'tried' : 'new'

/** Days that can no longer be made up (D2). `daysLeft` includes today while today is still open. */
export const missedCount = (needed: number, have: number, daysLeft: number) => Math.max(0, needed - have - daysLeft)

/** Boons for a holiday pause: one for each started week. */
export const holidayCost = (from: LocalDate, backOn: LocalDate) => Math.ceil(daysBetween(from, backOn) / 7)

/** D3 */
export const coverLimit = (needed: number) => Math.min(2, Math.floor(needed / 2))
