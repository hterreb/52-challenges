import { engine } from '../../domain/engine'
import { mondayOf, weekNo, yearOf } from '../../domain/engine/dates'
import type { LocalDate } from '../../domain/types'
import { useAppState, useNow } from '../../store'
import { t } from '../../i18n'

/** What the planning screens read: the views, and every card to come, next year's included. */
export function usePlan() {
  const state = useAppState()
  const at = useNow()
  if (!state?.settings.startOn) return undefined
  const today = engine.todayView(state, at)
  const year = engine.yearView(state, at)
  const thisMonday = mondayOf(today.date)
  const thisYear = yearOf(thisMonday)
  const coming = [thisYear, thisYear + 1].flatMap((y) => engine.yearView(state, at, y).coming)
  return {
    state,
    at,
    today,
    year,
    coming,
    thisMonday,
    /** '3', or '3 of 2028' in another year than the one being planned. */
    weekNo: (monday: LocalDate) => (yearOf(monday) === year.year ? `${weekNo(monday)}` : t('{week} of {year}', { week: weekNo(monday), year: yearOf(monday) })),
  }
}

export type Plan = NonNullable<ReturnType<typeof usePlan>>
