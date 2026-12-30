/** Calendar arithmetic on 'YYYY-MM-DD'. Days are counted in UTC, so daylight saving never matters. */
import type { Instant, LocalDate, LocalTime } from '../types'

const DAY = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')

/** The rules ask for the same few hundred days thousands of times, so each is worked out only once. */
export function once<K, V>(work: (key: K) => V): (key: K) => V {
  const known = new Map<K, V>()
  return (key) => {
    if (!known.has(key)) known.set(key, work(key))
    return known.get(key)!
  }
}

const dayNumber = once(
  (date: LocalDate) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / DAY,
)

const fromDayNumber = once((day: number): LocalDate => {
  const d = new Date(day * DAY)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
})

export const addDays = (date: LocalDate, days: number) => fromDayNumber(dayNumber(date) + days)
export const daysBetween = (from: LocalDate, to: LocalDate) => dayNumber(to) - dayNumber(from)
export const later = (a: LocalDate, b: LocalDate) => (a > b ? a : b)

/** The moment a day begins somewhere on Earth. The same on every phone, whatever its time zone. */
export const dayStart = (date: LocalDate): Instant => dayNumber(date) * DAY - 14 * 3_600_000

/** The Monday of the week that holds this day (D22). It is also the ID of that week. */
export const mondayOf = (date: LocalDate) => addDays(date, -((((dayNumber(date) + 3) % 7) + 7) % 7))
/** The calendar year of the week with this Monday: the one that holds its Thursday (D63). */
export const yearOf = once((monday: LocalDate) => Number(addDays(monday, 3).slice(0, 4)))
/** The Monday of week 1. */
export const firstMonday = (year: number) => mondayOf(`${year}-01-04`)
/** The number of a week in its year, 1 to 53. */
export const weekNo = (monday: LocalDate) => daysBetween(firstMonday(yearOf(monday)), monday) / 7 + 1
/** Monday to Sunday. */
export const weekDays = (monday: LocalDate) => {
  const first = dayNumber(monday)
  return Array.from({ length: 7 }, (_, i) => fromDayNumber(first + i))
}

/**
 * A date the app takes, from the person, a file or another phone: 2026, the year of its first version, to 2100. Others
 * are a slip of the finger or made up, and the rules go through every week and pause, so a date far away can freeze them.
 */
export const isDate = (value: unknown): value is LocalDate =>
  typeof value === 'string' && /^(202[6-9]|20[3-9]\d|2100)-\d{2}-\d{2}$/.test(value) && fromDayNumber(dayNumber(value)) === value

export const isTime = (value: unknown): value is LocalTime =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

/** The person's own calendar day and clock time. */
export const localDate = (now: Date): LocalDate => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
export const localTime = (now: Date): LocalTime => `${pad(now.getHours())}:${pad(now.getMinutes())}`
