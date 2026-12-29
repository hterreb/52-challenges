/** “Plan an outing”: one small step a day, and what the steps have found so far (D61, D91). */
import type { CheckIn, LocalDate, LocalTime, OutingPlan } from '../types'
import { addDays, isDate, mondayOf } from './dates'

export const OUTING = 'lib:book-outing'
const LAST = 6
/** The light version leaves out choosing whom to ask and the way there. */
const LIGHT = [0, 1, 3, 4, LAST]

/** The note of step 2 is a day, with or without a time: '2027-01-16 19:00'. Undefined for any other note. */
export function outingDay(note = ''): { date: LocalDate; time?: LocalTime } | undefined {
  const [, date, time] = /^(\d{4}-\d\d-\d\d)(?: (\d\d:\d\d))?$/.exec(note) ?? []
  return isDate(date) ? { date, ...(time && { time }) } : undefined
}

/** `checkIns` are those of its run. Each week plans one outing. */
export function outingPlan(checkIns: CheckIn[], needed: number, today: LocalDate): OutingPlan {
  const monday = mondayOf(today)
  const done = checkIns.filter((c) => !c.rest && c.date >= monday && c.date <= today).sort((a, b) => a.date.localeCompare(b.date))
  const before = done.filter((c) => c.date < today).length
  // On Sunday the week ends, so the calendar comes then, even if a step was left out.
  const step = today === addDays(monday, 6) ? LAST : needed < 7 ? (LIGHT[before] ?? LAST) : Math.min(before, LAST)
  return {
    step,
    what: done.find((c) => c.text && !outingDay(c.text))?.text,
    ...done.map((c) => outingDay(c.text)).find(Boolean),
  }
}
