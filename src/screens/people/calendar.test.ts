import { describe, expect, it } from 'vitest'
import type { Outing } from '../../domain/types'
import { outingIcs } from './calendar'

const now = new Date(Date.UTC(2027, 0, 2, 8, 5, 9, 123))
const outing: Outing = { id: 'outing:abc', updatedAt: 1, what: 'Cinema', date: '2027-01-09', time: '19:30', withWhom: 'Sam' }

describe('outingIcs', () => {
  it('writes a timed event in local time, with CRLF line ends', () => {
    expect(outingIcs(outing, now)).toBe(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//52 Challenges//EN',
        'BEGIN:VEVENT',
        'UID:outing:abc@52-challenges',
        'DTSTAMP:20270102T080509Z',
        'DTSTART:20270109T193000',
        'DURATION:PT1H',
        'SUMMARY:Cinema',
        'DESCRIPTION:With Sam',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    )
  })

  it('writes an all-day event that ends the next day, across a year end', () => {
    const text = outingIcs({ ...outing, date: '2027-12-31', time: undefined, withWhom: undefined }, now)
    expect(text).toContain('DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101\r\n')
    expect(text).not.toContain('DURATION')
    expect(text).not.toContain('DESCRIPTION')
  })

  it('escapes text, so that a name cannot add lines to the file', () => {
    const text = outingIcs({ ...outing, what: 'Tea; cake, and \\ more\r\nEND:VEVENT\u0007', withWhom: 'A\nB' }, now)
    expect(text).toContain('SUMMARY:Tea\\; cake\\, and \\\\ more\\nEND:VEVENT\r\n')
    expect(text).toContain('DESCRIPTION:With A\\nB\r\n')
  })

  it('folds lines at 75 bytes without splitting a character', () => {
    const what = `Très long ${'é🎭'.repeat(40)}`
    const text = outingIcs({ ...outing, what }, now)
    const lines = text.split('\r\n')
    for (const line of lines) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    expect(lines.filter((l) => l.startsWith(' ')).length).toBeGreaterThan(2)
    expect(text).not.toContain('\ufffd')
    expect(text.replace(/\r\n /g, '')).toContain(`SUMMARY:${what}\r\n`)
  })
})
