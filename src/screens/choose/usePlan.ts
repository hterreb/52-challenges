import { engine } from '../../domain/engine'
import { addDays, daysBetween } from '../../domain/engine/dates'
import type { LocalDate } from '../../domain/types'
import { useAppState, useNow } from '../../store'

/** What the planning screens read: the views, and every card to come, next year's included once it is planned. */
export function usePlan() {
  const state = useAppState()
  const at = useNow()
  if (!state?.settings.startOn) return undefined
  const { startOn } = state.settings
  const today = engine.todayView(state, at)
  const year = engine.yearView(state, at)
  const coming = [...year.coming, ...engine.yearView(state, at, year.year + 1).coming]
  return {
    state,
    at,
    today,
    year,
    coming,
    thisMonday: addDays(today.date, 1 - today.dayOfWeek),
    /** The number of a week in its year, 1 to 52. */
    weekNo: (monday: LocalDate) => (Math.round(daysBetween(startOn, monday) / 7) % 52) + 1,
  }
}

export type Plan = NonNullable<ReturnType<typeof usePlan>>
