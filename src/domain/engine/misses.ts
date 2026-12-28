import type { AppState, Challenge, LocalDate } from '../types'
import { library } from '../library'
import { screenOwn } from '../safety'
import { addDays, weekDays } from './dates'
import { read, WEEK_DAYS } from './model'

export interface Miss {
  covered: boolean
  /** Checked in on the day after, a rest day included. */
  nextDayDone: boolean
}

/**
 * The missed days of one week of every card, for the usage counts: no check-in, no pause, card not stopped yet.
 * Sunday is left out, because the day after it belongs to another week. So is a card without any check-in in the
 * week: that is a week away, not a row of missed days (D27).
 */
export function weekMisses(state: AppState, weekId: LocalDate, challenges: Challenge[] = library): Miss[] {
  const sunday = addDays(weekId, WEEK_DAYS - 1)
  const m = read(state, challenges, screenOwn, new Date(`${sunday}T12:00`))
  return m.rows
    .filter((row) => row.weekId === weekId)
    .flatMap((row) => {
      const { days } = m.progress(row)
      const checkedIn = days.map((d) => d === 'done' || d === 'rest')
      if (!checkedIn.includes(true)) return []
      const { endedOn = sunday } = m.runOf(row)
      return weekDays(weekId).slice(0, -1).flatMap((date, n) =>
        (days[n] === undefined && date <= endedOn) || days[n] === 'covered'
          ? [{ covered: days[n] === 'covered', nextDayDone: checkedIn[n + 1] }]
          : [],
      )
    })
}
