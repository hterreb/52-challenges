import { describe, expect, it } from 'vitest'
import spec from '../../../docs/product-requirements.md?raw'
import { CARD_ICONS } from '../../ui/cardIcons'
import { library } from '.'
import { TIPS } from './tips'

const suits = { Body: 'body', 'Go without': 'without', Mind: 'mind', 'People and plans': 'people' } as const

/** The rows of the four tables in Part 2 of the spec. */
function specRows() {
  const part = spec.slice(spec.indexOf('# Part 2.'), spec.indexOf('# Part 3.'))
  return part
    .split(/^## /m)
    .slice(1)
    .flatMap((section) => {
      const suit = suits[section.split('\n')[0].trim() as keyof typeof suits]
      return section
        .split('\n')
        .filter((line) => line.startsWith('|'))
        .slice(2)
        .map((line) => {
          const [name, standard, light, days, notes = ''] = line.split('|').slice(1, -1).map((cell) => cell.trim())
          return {
            suit,
            name,
            standard,
            light,
            activeDays: Number(days),
            check: /\bCheck\b/.test(notes),
            food: /\bFood\b/.test(notes),
            note:
              notes
                .replace(/\b(Check|Food)\b,?|\*\*\[D\d+\]\*\*/g, '')
                // Two notes of the table are for the makers. The card says the first one in words for the person.
                .replace('Suggest eight weeks', 'Benefits show after eight weeks.')
                .replace('One active day a week after week 1', '')
                .trim() || undefined,
          }
        })
    })
}

const byName = (name: string) => library.find((c) => c.name === name)!

describe('library', () => {
  it('matches the tables of the spec', () => {
    const data = library.map((c) => ({
      suit: c.suit,
      name: c.name,
      standard: c.standard.text,
      light: c.light.text,
      activeDays: c.standard.activeDays,
      check: c.safety !== undefined,
      food: c.food,
      note: c.note,
    }))
    expect(specRows()).toHaveLength(81)
    expect(data).toEqual(specRows())
  })

  it('has a task on every day, and five days in the light version (D60)', () => {
    const other = (level: 'standard' | 'light', days: number) =>
      Object.fromEntries(library.filter((c) => c[level].activeDays !== days).map((c) => [c.name, c[level].activeDays]))
    expect(other('standard', 7)).toEqual({ 'Work out': 4, Strength: 4 })
    expect(other('light', 5)).toEqual({
      'Work out': 4,
      Strength: 4,
      'Cook dinner': 4,
      Alcohol: 4,
      'Smoking and vaping': 7,
      Takeaway: 6,
    })
  })

  it('has an icon for every card (D64)', () => {
    expect(Object.keys(CARD_ICONS).map((key) => `lib:${key}`).sort()).toEqual(library.map((c) => c.id).sort())
  })

  it('gives tips to cards that exist, and never a link next to alcohol, smoking or fasting (D65)', () => {
    for (const [id, tip] of Object.entries(TIPS)) {
      const card = library.find((c) => c.id === id)
      expect(card, id).toBeDefined()
      if (tip.link) {
        expect(tip.link.url).toMatch(/^https:/)
        expect(['alcohol', 'smoking', 'fasting']).not.toContain(card!.safety)
      }
    }
    expect(TIPS['lib:book-outing'].steps).toHaveLength(7)
  })

  it('has unique ids and short, unique titles', () => {
    expect(new Set(library.map((c) => c.id)).size).toBe(library.length)
    expect(new Set(library.map((c) => c.title)).size).toBe(library.length)
    for (const c of library) {
      expect(c.id).toMatch(/^lib:[a-z-]+$/)
      expect(c.title.length, c.title).toBeLessThanOrEqual(28)
      for (const amount of [c.standard, c.light]) expect(amount.text.length, amount.text).toBeLessThanOrEqual(32)
    }
    expect(byName('Alcohol').title).toBe('No alcohol')
    expect(byName('Phone in the first hour').title).toBe('Phone-free first hour')
  })

  it('opens go-without challenges in the evening, unless they are known in the morning', () => {
    const morning = library.filter((c) => c.suit === 'without' && !c.evening).map((c) => c.name)
    expect(morning).toEqual(['Phone in the first hour', 'Phone in the last hour', 'Phone in the bedroom', 'Snooze button'])
    expect(library.filter((c) => c.suit !== 'without' && c.evening)).toEqual([])
  })

  it('keeps boons away from smoking only (D7)', () => {
    expect(library.filter((c) => !c.boonCover).map((c) => c.name)).toEqual(['Smoking and vaping'])
  })

  it('marks safety kinds, workouts and topics', () => {
    expect(Object.fromEntries(library.filter((c) => c.safety).map((c) => [c.name, c.safety]))).toEqual({
      'Work out': 'workout',
      Strength: 'workout',
      'Overnight fast': 'fasting',
      Alcohol: 'alcohol',
      'Smoking and vaping': 'smoking',
    })
    expect(library.filter((c) => c.workout).map((c) => c.name)).toEqual(['Work out', 'Strength'])
    // Every challenge marked Food, or with a safety kind, can also be left out in set-up.
    for (const c of library) {
      if (c.food) expect(c.topics).toContain('food')
      if (c.safety) expect(c.topics).toContain(c.safety === 'workout' ? 'workouts' : c.safety)
    }
  })

  it('gives a number to reach or stay under its unit', () => {
    for (const c of library) {
      for (const amount of [c.standard, c.light]) expect(amount.unit === undefined).toBe(amount.target === undefined)
    }
  })
})
