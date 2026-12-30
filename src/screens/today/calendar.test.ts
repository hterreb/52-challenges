import { describe, expect, it } from 'vitest'
import { googleLink, outingIcs } from './calendar'

const now = new Date(Date.UTC(2027, 0, 2, 8, 5, 9, 123))
const outing = { id: 'outing:abc', what: 'Cinema', date: '2027-01-09', time: '19:30' }

describe('outingIcs', () => {
  it('writes a timed event in local time, with CRLF line ends', () => {
    expect(outingIcs(outing, now)).toBe(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//52 Chaser//EN',
        'BEGIN:VEVENT',
        'UID:outing:abc@52-challenges',
        'DTSTAMP:20270102T080509Z',
        'DTSTART:20270109T193000',
        'DURATION:PT1H',
        'SUMMARY:Cinema',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    )
  })

  it('writes an all-day event that ends the next day, across a year end', () => {
    const text = outingIcs({ ...outing, date: '2027-12-31', time: undefined }, now)
    expect(text).toContain('DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101\r\n')
    expect(text).not.toContain('DURATION')
  })

  it('escapes text, so that it cannot add lines to the file', () => {
    const text = outingIcs({ ...outing, what: 'Tea; cake, and \\ more\r\nEND:VEVENT\u0007' }, now)
    expect(text).toContain('SUMMARY:Tea\\; cake\\, and \\\\ more\\nEND:VEVENT\r\n')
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

describe('googleLink', () => {
  const of = (change: object) => Object.fromEntries(new URL(googleLink({ ...outing, ...change })).searchParams)

  it('fills in one hour in local time, also across midnight', () => {
    expect(of({})).toEqual({ action: 'TEMPLATE', text: 'Cinema', dates: '20270109T193000/20270109T203000' })
    expect(of({ time: '23:30' }).dates).toBe('20270109T233000/20270110T003000')
  })

  it('fills in a whole day without a time, across a year end', () => {
    expect(of({ date: '2027-12-31', time: undefined }).dates).toBe('20271231/20280101')
  })

  it('keeps the text in its own field', () => {
    expect(of({ what: 'Tea & cake&dates=x #1' })).toMatchObject({ text: 'Tea & cake&dates=x #1', dates: '20270109T193000/20270109T203000' })
  })
})
