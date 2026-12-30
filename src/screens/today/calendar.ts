/** One outing as an iCalendar file (RFC 5545). */
import { APP_NAME } from '../../config'
import { addDays } from '../../domain/engine/dates'
import type { LocalDate, LocalTime } from '../../domain/types'
import { t } from '../../i18n'

interface Outing {
  id: string
  what: string
  date: LocalDate
  time?: LocalTime
}

/** Backslash, semicolon, comma and line breaks are escaped; other control characters are dropped. */
const escape = (text: string) =>
  text
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')

/** Lines are at most 75 bytes; a longer one goes on after a line break and a space. No character is split. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  let out = ''
  let used = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    if (used + size > 75) {
      out += '\r\n '
      used = 1
    }
    out += char
    used += size
  }
  return out
}

const day = (date: string) => date.replaceAll('-', '')

export function outingIcs({ id, what, date, time }: Outing, now: Date): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${APP_NAME}//EN`,
    'BEGIN:VEVENT',
    `UID:${id}@52-challenges`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
    // No time zone on purpose: 19:00 stays 19:00 where the person is. Without a time it is a whole day.
    ...(time
      ? [`DTSTART:${day(date)}T${time.replace(':', '')}00`, 'DURATION:PT1H']
      : [`DTSTART;VALUE=DATE:${day(date)}`, `DTEND;VALUE=DATE:${day(addDays(date, 1))}`]),
    `SUMMARY:${escape(what)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}

/**
 * The same outing as a form in Google Calendar, already filled in (D92): its app for Android may open no calendar files. Google
 * has no documentation for this address.
 */
export function googleLink({ what, date, time }: Omit<Outing, 'id'>): string {
  // Counted as if it were UTC, and sent without a zone: 19:00 stays 19:00 here too.
  const start = Date.parse(`${date}T${time ?? '00:00'}Z`)
  const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]/g, '').slice(0, time ? 15 : 8)
  const dates = `${stamp(start)}/${stamp(start + (time ? 1 : 24) * 3_600_000)}`
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: what, dates })}`
}

/** Offers the file through the share sheet, or else as a download. Returns what to tell the person. */
export async function addToCalendar(outing: Outing, now: Date): Promise<string> {
  const file = new File([outingIcs(outing, now)], `outing-${outing.date}.ics`, { type: 'text/calendar' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return ''
    } catch (error) {
      // Closing the share sheet is a choice. Anything else: fall back to the download.
      if ((error as Error).name === 'AbortError') return ''
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  // Some browsers read the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return t('Calendar file saved. Open it to add the outing.')
}
