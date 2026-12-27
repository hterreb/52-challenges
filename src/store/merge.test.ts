import { describe, expect, it, vi } from 'vitest'
import type { AppState, BoonEntry, Person } from '../domain/types'
import { mergeStates } from './merge'
import { emptyState, fullState } from './testData'

vi.mock('../domain/engine', async () => ({ engine: (await import('./testData')).fakeEngine }))

/** Seeded random numbers (mulberry32), so that a failure can be repeated. */
const random = (seed: number) => (n: number) => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
  return (((t ^ (t >>> 14)) >>> 0) % n)
}

/** Few IDs and times, so that clashes and ties are common. */
function randomState(next: (n: number) => number): AppState {
  const some = <T>(make: (id: number) => T) => [0, 1, 2, 3, 4, 5].filter(() => next(2)).map(make)
  const stamp = () => ({ updatedAt: next(4), ...(next(4) ? {} : { deleted: true as const }) })
  return {
    ...emptyState(),
    settings: { ...emptyState().settings, updatedAt: next(3), country: ['GB', 'DE', 'other'][next(3)] },
    people: some((i): Person => ({ id: `p${i}`, ...stamp(), name: ['a', 'b'][next(2)], kind: 'friend' })),
    boons: some((i): BoonEntry => ({ id: `b${i}`, ...stamp(), kind: 'earned', amount: [-2, -1, 1, 3][next(4)], date: '2027-01-04' })),
  }
}

const balance = (state: AppState) => state.boons.filter((e) => !e.deleted).reduce((sum, e) => sum + e.amount, 0)

describe('mergeStates', () => {
  it('is commutative, associative and idempotent', () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const next = random(seed)
      const [a, b, c] = [randomState(next), randomState(next), randomState(next)]
      const ab = mergeStates(a, b)
      expect(mergeStates(b, a), `seed ${seed}`).toEqual(ab)
      expect(mergeStates(ab, c), `seed ${seed}`).toEqual(mergeStates(a, mergeStates(b, c)))
      expect(mergeStates(ab, ab), `seed ${seed}`).toEqual(ab)
      expect(mergeStates(ab, b), `seed ${seed}`).toEqual(ab)
      expect(balance(ab), `seed ${seed}`).toBeGreaterThanOrEqual(0)
      expect(balance(ab), `seed ${seed}`).toBeLessThanOrEqual(4)
    }
  })

  it('takes the later record, and a delete on a tie', () => {
    const state = (name: string, updatedAt: number, deleted?: true): AppState => ({
      ...emptyState(),
      people: [{ id: 'p', updatedAt, name, kind: 'friend', ...(deleted && { deleted }) }],
    })
    const merged = (a: AppState, b: AppState) => mergeStates(a, b).people[0]
    expect(merged(state('old', 1), state('new', 2)).name).toBe('new')
    expect(merged(state('x', 1, true), state('new', 2)).deleted).toBeUndefined()
    expect(merged(state('old', 1), state('x', 2, true)).deleted).toBe(true)
    expect(merged(state('z', 2), state('a', 2, true)).deleted).toBe(true)
    expect(merged(state('a', 2), state('b', 2)).name).toBe('b')
  })

  it('does not care about the order of the fields', () => {
    const a = fullState()
    const b = fullState()
    b.people[0] = Object.fromEntries(Object.entries(b.people[0]).reverse()) as unknown as Person
    expect(JSON.stringify(mergeStates(a, b).people[0])).toBe(JSON.stringify(mergeStates(a, a).people[0]))
  })

  const entry = (id: string, amount: number, updatedAt: number): BoonEntry =>
    ({ id, updatedAt, amount, kind: amount > 0 ? 'earned' : 'cover', date: '2027-01-04' })
  const withBoons = (...boons: BoonEntry[]): AppState => ({ ...emptyState(), boons })

  it('keeps both covered days when two phones spent the same boon, and brings the balance to 0', () => {
    const merged = mergeStates(withBoons(entry('start', 1, 1), entry('cover:a', -1, 2)), withBoons(entry('start', 1, 1), entry('cover:b', -1, 3)))
    expect(balance(merged)).toBe(0)
    expect(merged.boons.map((e) => e.id)).toEqual(['adjust:cover:b', 'cover:a', 'cover:b', 'start'])
    // The next full week earns a boon that can be used.
    expect(balance(mergeStates(merged, withBoons(entry('earned:w', 1, 4))))).toBe(1)
  })

  it('holds at most four when two phones both earned the fourth boon', () => {
    const shared = [entry('start', 1, 1), entry('e1', 1, 2), entry('e2', 1, 3)]
    const merged = mergeStates(withBoons(...shared, entry('e3', 1, 4)), withBoons(...shared, entry('e4', 1, 5)))
    expect(balance(merged)).toBe(4)
    // A boon spent after that comes off the four.
    expect(balance(mergeStates(merged, withBoons(entry('cover:a', -1, 6))))).toBe(3)
  })

  it('counts the same cause once', () => {
    const one = withBoons(entry('start', 1, 1))
    expect(balance(mergeStates(one, withBoons(entry('start', 1, 2))))).toBe(1)
  })
})
