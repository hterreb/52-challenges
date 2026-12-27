import { describe, expect, it } from 'vitest'
import type { CheckIn, Outing, Person } from '../types'
import { dialable, splitOutings, suggestPerson } from './people'

const person = (name: string, kind: Person['kind'] = 'friend'): Person => ({ id: name, updatedAt: 1, name, kind })
const contact = (name: string, date: string): CheckIn => ({ id: `r:${date}`, updatedAt: 1, runId: 'r', weekId: 'w', date, person: name })
const today = '2027-01-10'
const pick = (people: Person[], checkIns: CheckIn[], challengeId?: string) =>
  suggestPerson(people, checkIns, today, challengeId)?.person.name

describe('suggestPerson', () => {
  const people = [person('Ana'), person('Ben'), person('Cleo', 'relative'), person('Dev', 'other')]

  it('takes the one not contacted for longest, by the latest contact', () => {
    const checkIns = [contact('Ana', '2027-01-01'), contact('Ana', '2027-01-09'), contact('Ben', '2027-01-05')]
    expect(suggestPerson(people.slice(0, 2), checkIns, today)).toMatchObject({ person: { name: 'Ben' }, last: '2027-01-05' })
  })

  it('puts someone never contacted first', () => {
    expect(pick(people.slice(0, 2), [contact('Ana', '2027-01-01')])).toBe('Ben')
  })

  it('matches friend or relative to the challenge, and takes anyone for other challenges', () => {
    const checkIns = [contact('Ana', '2027-01-01'), contact('Ben', '2027-01-02'), contact('Cleo', '2027-01-03')]
    expect(pick(people, checkIns, 'lib:friend')).toBe('Ana')
    expect(pick(people, checkIns, 'lib:relative')).toBe('Cleo')
    expect(pick(people, checkIns, 'lib:thank')).toBe('Dev')
    expect(pick([person('Ana')], [], 'lib:relative')).toBeUndefined()
  })

  it('matches typed names loosely and ignores undone check-ins and deleted people', () => {
    const two = people.slice(0, 2)
    expect(pick(two, [contact(' ana ', '2027-01-01')])).toBe('Ben')
    expect(pick(two, [{ ...contact('Ana', '2027-01-01'), deleted: true }, contact('Ben', '2027-01-02')])).toBe('Ana')
    expect(pick([{ ...person('Ana'), deleted: true }], [])).toBeUndefined()
  })

  it('suggests nobody who was contacted today', () => {
    expect(pick([person('Ana')], [contact('Ana', today)])).toBeUndefined()
  })
})

describe('dialable', () => {
  it('keeps digits and a leading plus', () => {
    expect(dialable('020 7946-0958')).toBe('02079460958')
    expect(dialable('+44 (0)20 7946 0958')).toBe('+442079460958')
    expect(dialable('(020) 7946.0958')).toBe('02079460958')
    expect(dialable('\u202a+49\u00a0151\u201123456789\u202c')).toBe('+4915123456789')
  })

  it('refuses anything that could do more than call that number', () => {
    for (const bad of ['*#06#', '0123,999', '0123;ext=1', '123?body=hi', 'javascript:alert(1)', '12+34', 'ask mum', '12', '1'.repeat(16), '', undefined])
      expect(dialable(bad), String(bad)).toBeUndefined()
  })
})

describe('splitOutings', () => {
  it('puts today and later in coming, soonest first, and the rest in past, latest first', () => {
    const outing = (id: string, date: string, time?: string): Outing => ({ id, updatedAt: 1, what: id, date, time })
    const { coming, past } = splitOutings(
      [outing('later', '2027-01-12'), outing('old', '2027-01-01'), outing('evening', today, '19:00'), outing('yesterday', '2027-01-09'), outing('morning', today, '09:00'), { ...outing('gone', today), deleted: true }],
      today,
    )
    expect(coming.map((o) => o.id)).toEqual(['morning', 'evening', 'later'])
    expect(past.map((o) => o.id)).toEqual(['yesterday', 'old'])
  })
})
