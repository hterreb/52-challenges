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
  const views = year.years.filter((y) => y >= yearOf(thisMonday)).map((y) => engine.yearView(state, at, y))
  return {
    state,
    at,
    today,
    year,
    coming: views.flatMap((v) => v.coming),
    /** Every week to come, also one without a card (D93). */
    weeks: views.flatMap((v) => v.cells).filter((c) => c.week > thisMonday),
    thisMonday,
    /** '3', or '3 of 2028' in another year than the one being planned. */
    weekNo: (monday: LocalDate) => (yearOf(monday) === year.year ? `${weekNo(monday)}` : t('{week} of {year}', { week: weekNo(monday), year: yearOf(monday) })),
  }
}

export type Plan = NonNullable<ReturnType<typeof usePlan>>
