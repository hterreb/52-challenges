import type { AppState, Challenge } from '../types'
import { library } from '../library'
import { missedCount, read, WEEK_DAYS } from './model'

export interface Miss {
  covered: boolean
  /** Checked in on the day after. */
  nextDayDone: boolean
}

/**
 * The missed days (D2) of one week of every card, for the usage counts. Day 7 is left out,
 * because the day after it belongs to another week.
 */
export function weekMisses(state: AppState, weekId: string, challenges: Challenge[] = library): Miss[] {
  // Only past facts are read, so the moment does not matter.
  const m = read(state, challenges, new Date(0))
  const week = m.weeks.find((w) => w.id === weekId)
  if (!week) return []
  const days = m.weekDays(week)
  return m.runWeeksOf(week).flatMap((row) => {
    const { done, covered, needed } = m.progress(row)
    const unreachable = (n: number) => missedCount(needed, days.slice(0, n + 1).filter((d) => done.includes(d)).length, WEEK_DAYS - 1 - n)
    const missed = days.filter((d, n) => !done.includes(d) && unreachable(n) > (n ? unreachable(n - 1) : 0))
    // A boon can cover another free day than the one that became missed. Each cover still answers for one miss.
    let spare = covered.filter((d) => !missed.includes(d)).length
    const open = missed.filter((d) => !covered.includes(d) && spare-- <= 0)
    return days.slice(0, WEEK_DAYS - 1).flatMap((d, n) => {
      const isCovered = covered.includes(d)
      return isCovered || open.includes(d) ? [{ covered: isCovered, nextDayDone: done.includes(days[n + 1]) }] : []
    })
  })
}
