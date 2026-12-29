import { describe, expect, it } from 'vitest'
import { countries, emergencyNumber, emergencyNumbers, guessCountry, safetyChecks, supportFor } from '.'

const kinds = ['alcohol', 'smoking', 'eating'] as const
const all = countries.flatMap((country) => kinds.flatMap((kind) => supportFor(country, kind).map((c) => ({ country, kind, ...c }))))

describe('support contacts (D11)', () => {
  it('has a source and a check date on every entry, and a phone or an https link', () => {
    for (const entry of all) {
      expect(entry.name).not.toBe('')
      expect(entry.source).toMatch(/^https:\/\//)
      expect(entry.checkedOn).toMatch(/^\d{4}-\d\d-\d\d$/)
      expect(entry.phone ?? entry.url, entry.name).toBeTruthy()
      if (entry.url) expect(entry.url).toMatch(/^https:\/\//)
      if (entry.phone) expect(entry.phone).toMatch(/^\+?[\d -]+$/)
    }
  })

  it('covers every listed country and kind, except the gaps we know of', () => {
    const missing = countries.flatMap((c) => kinds.filter((k) => supportFor(c, k).length === 0).map((k) => `${c} ${k}`))
    expect(missing).toEqual(['IE smoking', 'other alcohol', 'other smoking', 'other eating'])
  })

  it('gives no contact and no number for a country it does not know', () => {
    for (const country of ['other', 'FR', '', 'toString']) {
      expect(supportFor(country, 'alcohol')).toEqual([])
      expect(emergencyNumber(country)).toBeUndefined()
    }
  })

  it('has an emergency number with a source for every listed country', () => {
    expect(Object.fromEntries(countries.map((c) => [c, emergencyNumber(c)]))).toEqual({
      GB: '999', IE: '112', US: '911', CA: '911', AU: '000', NZ: '111', DE: '112', AT: '144', CH: '144', other: undefined,
    })
    for (const e of Object.values(emergencyNumbers)) expect(e.source).toMatch(/^https:\/\//)
  })
})

describe('guessCountry', () => {
  it.each([
    ['GB', 'Europe/London'],
    ['IE', 'Europe/Dublin'],
    ['US', 'America/Chicago'],
    ['US', 'America/Indiana/Knox'],
    ['CA', 'America/Toronto'],
    ['AU', 'Australia/Perth'],
    ['NZ', 'Pacific/Auckland'],
    ['DE', 'Europe/Berlin'],
    ['AT', 'Europe/Vienna'],
    ['CH', 'Europe/Zurich'],
  ])('reads %s from %s, whatever the language says', (country, zone) => {
    expect(guessCountry(['en-US'], zone)).toBe(country)
  })

  it('does not take the language region when the time zone is somewhere else', () => {
    expect(guessCountry(['en-GB'], 'Europe/Paris')).toBe('other')
    expect(guessCountry(['en-US'], 'America/Mexico_City')).toBe('other')
  })

  it('uses the language region when the time zone names no place', () => {
    expect(guessCountry(['en', 'de-AT'], 'UTC')).toBe('AT')
    expect(guessCountry(['zh-Hant-TW'], '')).toBe('other')
    expect(guessCountry(['en-NZ'], 'Etc/GMT+1')).toBe('NZ')
    expect(guessCountry([], '')).toBe('other')
  })
})

describe('safety checks', () => {
  it('blocks alcohol and fasting, and only advises on workouts and smoking', () => {
    expect(Object.entries(safetyChecks).filter(([, c]) => c.blocks).map(([k]) => k)).toEqual(['alcohol', 'fasting'])
    for (const c of Object.values(safetyChecks)) if (c.blocks) expect(c.answers && c.advice).toBeTruthy()
  })

  it('asks about withdrawal before alcohol, and warns again later', () => {
    const { items, reminder, advice } = safetyChecks.alcohol
    expect(items.join(' ')).toMatch(/Shaking.*sweating.*heartbeat.*seeing.*Seizures/)
    expect(reminder).toMatch(/medical help/)
    expect(advice?.emergency?.body).toMatch(/seizure/)
  })

  it('names everyone who should not fast, and the 16-hour limit (D72)', () => {
    const text = safetyChecks.fasting.items.join(' ')
    for (const word of ['under 18', 'pregnant', 'breastfeeding', 'diabetes', 'underweight', 'eating disorder', 'medicine']) {
      expect(text).toContain(word)
    }
    expect(safetyChecks.fasting.limits[0]).toMatch(/^16 hours/)
  })

  it('shows only a stop-smoking service for smoking', () => {
    expect(safetyChecks.smoking.answers).toBeUndefined()
    expect(safetyChecks.smoking.items).toEqual([])
    expect(safetyChecks.smoking.support).toBe('smoking')
  })

  it('links only to https sources and uses no banned words', () => {
    for (const c of Object.values(safetyChecks)) {
      expect(c.sources.length).toBeGreaterThan(0)
      for (const s of c.sources) expect(s.url).toMatch(/^https:\/\//)
      expect(JSON.stringify(c)).not.toMatch(/streak|failed|broken|\blost\b|cheat day|guilty|don[’']t give up/i)
    }
  })
})
