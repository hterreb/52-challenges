/** The filter on Cards (D75). */
import { useState } from 'react'
import { adaptedCards } from '../../domain/engine/views'
import { difficultyOf, type Difficulty } from '../../domain/library/difficulty'
import type { AppState, Challenge, Suit } from '../../domain/types'
import { Button, ChipGroup, SUIT_NAMES } from '../../ui'
import { DIFFICULTY, SUITS } from './text'

const ALL = 'all'
type Pick<T> = T | typeof ALL
type Source = 'library' | 'own' | 'adapted'

const NONE = { suit: ALL as Pick<Suit>, days: ALL as Pick<number>, difficulty: ALL as Pick<Difficulty>, source: ALL as Pick<Source> }
const all = { value: ALL, label: 'All' } as const

export function useCardFilter(state: AppState | undefined, cards: Challenge[]) {
  const [filter, setFilter] = useState(NONE)
  const set = (patch: Partial<typeof NONE>) => setFilter({ ...filter, ...patch })
  const { suit, days, difficulty, source } = filter
  const count = Object.values(filter).filter((value) => value !== ALL).length
  const adapted = state ? adaptedCards(state) : new Set()

  const matches = (c: Challenge) =>
    (suit === ALL || c.suit === suit) &&
    (days === ALL || c.standard.activeDays === days) &&
    (difficulty === ALL || difficultyOf(c) === difficulty) &&
    (source === ALL || (source === 'adapted' ? adapted.has(c.id) : c.source === source))

  const dayCounts = [...new Set(cards.map((c) => c.standard.activeDays))].sort((a, b) => b - a)
  const panel = (
    <details className="cd-filter">
      <summary>{count ? `Filter (${count} on)` : 'Filter'}</summary>
      <div className="ui-stackv">
        <ChipGroup legend="Category" options={[all, ...SUITS.map((s) => ({ value: s, label: SUIT_NAMES[s] }))]} value={suit} onChange={(suit) => set({ suit })} />
        <ChipGroup
          legend="Days"
          options={[all, ...dayCounts.map((n) => ({ value: n, label: n === 7 ? 'Every day' : `${n} ${n === 1 ? 'day' : 'days'} a week` }))]}
          value={days}
          onChange={(days) => set({ days })}
        />
        <ChipGroup
          legend="Difficulty"
          options={[all, ...(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({ value: d, label: DIFFICULTY[d] }))]}
          value={difficulty}
          onChange={(difficulty) => set({ difficulty })}
        />
        <ChipGroup
          legend="Made by"
          options={[all, { value: 'library', label: 'The app' }, { value: 'own', label: 'You' }, { value: 'adapted', label: 'Adapted by you' }]}
          value={source}
          onChange={(source) => set({ source })}
        />
        {count > 0 && (
          <Button variant="quiet" onClick={() => setFilter(NONE)}>
            Clear the filter
          </Button>
        )}
      </div>
    </details>
  )
  return { panel, matches, on: count > 0 }
}
