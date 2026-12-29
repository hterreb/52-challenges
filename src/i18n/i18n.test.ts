import { afterEach, describe, expect, it, vi } from 'vitest'
import { library } from '../domain/library'
import { TIPS } from '../domain/library/tips'
import { generalAdvice, safetyChecks } from '../domain/safety'
import { cueText, dateText, languageFor, setLanguage, t, tn, tr } from '.'
import { de } from './de'

const words: Record<string, string> = de

afterEach(() => {
  setLanguage('en')
  vi.unstubAllGlobals()
})

/** Every text in the data, whatever its shape. The interface itself is covered by the type `Text`. */
function texts(value: unknown, skip: string[] = []): string[] {
  if (typeof value === 'string') return [value]
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, inner]) => (skip.includes(key) ? [] : texts(inner, skip)))
}

describe('the German version (D79)', () => {
  it('has every card, tip and safety text', () => {
    const data = [
      ...library.flatMap((c) => texts([c.title, c.name, c.standard.text, c.standard.unit, c.light.text, c.light.unit, c.note])),
      ...texts(TIPS, ['url', 'ad']),
      ...texts(safetyChecks, ['kind', 'support', 'url', 'source', 'sources', 'checkedOn']),
      generalAdvice,
    ]
    expect(data.length).toBeGreaterThan(400)
    expect(data.filter((text) => !words[text])).toEqual([])
  })

  it('names only values that the English text has too', () => {
    // {d} and {low} are the same number as {n}, for another word order.
    const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).filter((n) => !['{n}', '{d}', '{low}'].includes(n)).sort()
    for (const [en, german] of Object.entries(words)) expect(names(german), en).toEqual(names(en))
  })

  it('keeps to the wording rules', () => {
    for (const german of Object.values(words)) {
      expect(german).not.toMatch(/streak|gescheitert|versagt|verloren|kaputt|schummel|cheat|schuldig|gib nicht auf|\bSie haben\b|\bIhre?[nrms]?\b/)
      // The fonts have no „ and no ‚ (D79).
      expect(german).not.toMatch(/[„‚"']/)
    }
  })
})

it('fills in values, and has one text for 1', () => {
  expect(t('{title} is hidden', { title: 'Walk' })).toBe('Walk is hidden')
  expect(t('Light|theme')).toBe('Light')
  setLanguage('de')
  expect(t('{title} is hidden', { title: '$& Walk' })).toBe('$& Walk ist ausgeblendet')
  expect([t('Light'), t('Light|theme')]).toEqual(['Leicht', 'Hell'])
  expect([1, 3].map((n) => tn(n, '1 active day', '{n} active days'))).toEqual(['1 aktiver Tag', '3 aktive Tage'])
})

it('translates data where it is shown, and leaves alone what the person wrote', () => {
  expect(tr('20 minutes')).toBe('20 minutes')
  setLanguage('de')
  expect(tr('Go for a walk')).toBe('Spazieren gehen')
  expect(tr('25 minutes')).toBe('25 Minuten')
  expect(tr('Mit dem Hund raus')).toBe('Mit dem Hund raus')
  expect(tr('constructor')).toBe('constructor')
  expect(cueText('At 18:00')).toBe('Um 18:00 Uhr')
  expect(cueText('After breakfast')).toBe('Nach dem Frühstück')
})

it('writes dates in the way of the language', () => {
  const day = { weekday: 'long', day: 'numeric', month: 'long' } as const
  expect(dateText('2027-01-09', day)).toBe('Saturday 9 January')
  setLanguage('de')
  expect(dateText('2027-01-09', day)).toBe('Samstag, 9. Januar')
})

it('speaks the chosen language, or the first one of the phone that it knows', () => {
  const phone = (...languages: string[]) => vi.stubGlobal('navigator', { languages })
  phone('fr-FR', 'de-AT', 'en-GB')
  expect(languageFor()).toBe('de')
  expect(languageFor('en')).toBe('en')
  phone('fr-FR')
  expect(languageFor()).toBe('en')
})
