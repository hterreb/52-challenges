const DAY = 86_400_000

const format = (timeZone: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  })

export function isTimeZone(name: string): boolean {
  try {
    format(name)
    return true
  } catch {
    return false
  }
}

/** The calendar day in this zone, to compare with another one. */
export const dayIn = (timeZone: string, at: number) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(at)

/**
 * The first instant after `after` at which the clock in `timeZone` shows one of `times`.
 * Nothing falls before `quietUntil` ('YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM', by the clock in that zone).
 * A time that the clocks skip is sent that much later; a time they show twice counts the first time only.
 */
export function nextSend(times: string[], timeZone: string, after: number, quietUntil?: string | null): number {
  const formatter = format(timeZone)
  // The local clock at `instant`, written as if it were UTC.
  const wall = (instant: number) => {
    const p = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, Number(part.value)]))
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  }
  const instantOf = (local: number) => {
    const offsetAt = (t: number) => wall(t) - t
    const before = local - offsetAt(local - DAY)
    const later = local - offsetAt(local + DAY)
    const real = [before, later].filter((t) => wall(t) === local)
    return real.length ? Math.min(...real) : before
  }
  const today = Math.floor(wall(after) / DAY) * DAY
  // Without the 'Z', a date with a time would be read in the zone of the server.
  const from = quietUntil ? Date.parse(quietUntil.includes('T') ? `${quietUntil}Z` : quietUntil) : -Infinity
  // Local midnight at the start of the first day that may have a reminder.
  const first = Math.max(today, Math.floor(from / DAY) * DAY)
  const candidates = [-1, 0, 1, 2].flatMap((days) =>
    times.flatMap((time) => {
      const [hours, minutes] = time.split(':').map(Number)
      const local = first + days * DAY + (hours * 60 + minutes) * 60_000
      return local >= from ? [instantOf(local)] : []
    }),
  )
  return Math.min(...candidates.filter((t) => t > after))
}
