import { describe, expect, it } from 'vitest'
import { isTimeZone, nextSend } from './time'

const at = (iso: string) => Date.parse(iso)
const next = (times: string[], zone: string, after: string) => new Date(nextSend(times, zone, at(after))).toISOString()

/** All sends between two instants, in order. */
function sends(times: string[], zone: string, from: string, to: string) {
  const all: string[] = []
  for (let t = nextSend(times, zone, at(from)); t < at(to); t = nextSend(times, zone, t)) all.push(new Date(t).toISOString())
  return all
}

describe('next send time', () => {
  it('uses the person’s time zone', () => {
    expect(next(['12:30'], 'Asia/Kolkata', '2027-01-10T00:00:00Z')).toBe('2027-01-10T07:00:00.000Z')
    expect(next(['12:30'], 'America/New_York', '2027-01-10T00:00:00Z')).toBe('2027-01-10T17:30:00.000Z')
  })

  it('is strictly later than now, and takes the earliest of several times', () => {
    expect(next(['12:30'], 'UTC', '2027-01-10T12:30:00Z')).toBe('2027-01-11T12:30:00.000Z')
    expect(next(['20:00', '08:00'], 'UTC', '2027-01-10T07:00:00Z')).toBe('2027-01-10T08:00:00.000Z')
    expect(next(['20:00', '08:00'], 'UTC', '2027-01-10T08:00:00Z')).toBe('2027-01-10T20:00:00.000Z')
  })

  it('works where the local day is ahead of or behind the UTC day', () => {
    expect(next(['00:30'], 'Pacific/Auckland', '2027-01-10T11:00:00Z')).toBe('2027-01-10T11:30:00.000Z')
    expect(next(['23:30'], 'Pacific/Honolulu', '2027-01-10T05:00:00Z')).toBe('2027-01-10T09:30:00.000Z')
  })

  it('keeps the local time when the clocks go forward', () => {
    expect(sends(['12:30'], 'Europe/London', '2027-03-27T00:00:00Z', '2027-03-30T00:00:00Z')).toEqual([
      '2027-03-27T12:30:00.000Z',
      '2027-03-28T11:30:00.000Z',
      '2027-03-29T11:30:00.000Z',
    ])
  })

  it('sends a skipped time one hour later, once', () => {
    expect(sends(['01:30'], 'Europe/London', '2027-03-27T12:00:00Z', '2027-03-29T12:00:00Z')).toEqual([
      '2027-03-28T01:30:00.000Z',
      '2027-03-29T00:30:00.000Z',
    ])
  })

  it('sends a time that happens twice only the first time', () => {
    expect(sends(['01:30'], 'Europe/London', '2027-10-30T12:00:00Z', '2027-11-02T00:00:00Z')).toEqual([
      '2027-10-31T00:30:00.000Z',
      '2027-11-01T01:30:00.000Z',
    ])
  })

  it('handles the southern hemisphere', () => {
    expect(sends(['09:00'], 'Australia/Sydney', '2027-04-02T12:00:00Z', '2027-04-04T12:00:00Z')).toEqual([
      '2027-04-02T22:00:00.000Z',
      '2027-04-03T23:00:00.000Z',
    ])
  })

  it('knows which time zones exist', () => {
    expect(isTimeZone('Europe/London')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
  })
})
