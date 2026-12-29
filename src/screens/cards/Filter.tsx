/** The filter on Cards (D75). */
import { useState } from 'react'
import { adaptedCards } from '../../domain/engine/views'
import { difficultyOf, type Difficulty } from '../../domain/library/difficulty'
import type { AppState, Challenge, Suit } from '../../domain/types'
import { Button, ChipGroup, SUIT_NAMES } from '../../ui'
import { DIFFICULTY, SUITS } from './text'
import { t, tn } from '../../i18n'

const ALL = 'all'
type Pick<T> = T | typeof ALL
type Source = 'library' | 'own' | 'adapted'

const NONE = { suit: ALL as Pick<Suit>, days: ALL as Pick<number>, difficulty: ALL as Pick<Difficulty>, source: ALL as Pick<Source> }

export function useCardFilter(state: AppState | undefined, cards: Challenge[]) {
  const [filter, setFilter] = useState(NONE)
  const set = (patch: Partial<typeof NONE>) => setFilter({ ...filter, ...patch })
  const { suit, days, difficulty, source } = filter
  const count = Object.values(filter).filter((value) => value !== ALL).length
  const all = { value: ALL, label: t('All') } as const
  const adapted = state ? adaptedCards(state) : new Set()

  const matches = (c: Challenge) =>
    (suit === ALL || c.suit === suit) &&
    (days === ALL || c.standard.activeDays === days) &&
    (difficulty === ALL || difficultyOf(c) === difficulty) &&
    (source === ALL || (source === 'adapted' ? adapted.has(c.id) : c.source === source))

  const dayCounts = [...new Set(cards.map((c) => c.standard.activeDays))].sort((a, b) => b - a)
  const panel = (
    <details className="cd-filter">
      <summary>{count ? t('Filter ({count} on)', { count }) : t('Filter')}</summary>
      <div className="ui-stackv">
        <ChipGroup legend={t('Category')} options={[all, ...SUITS.map((s) => ({ value: s, label: t(SUIT_NAMES[s]) }))]} value={suit} onChange={(suit) => set({ suit })} />
        <ChipGroup
          legend={t('Days')}
          options={[all, ...dayCounts.map((n) => ({ value: n, label: n === 7 ? t('Every day') : tn(n, '{n} day a week', '{n} days a week') }))]}
          value={days}
          onChange={(days) => set({ days })}
        />
        <ChipGroup
          legend={t('Difficulty')}
          options={[all, ...(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({ value: d, label: t(DIFFICULTY[d]) }))]}
          value={difficulty}
          onChange={(difficulty) => set({ difficulty })}
        />
        <ChipGroup
          legend={t('Made by')}
          options={[all, { value: 'library', label: t('The app') }, { value: 'own', label: t('You') }, { value: 'adapted', label: t('Adapted by you') }]}
          value={source}
          onChange={(source) => set({ source })}
        />
        {count > 0 && (
          <Button variant="quiet" onClick={() => setFilter(NONE)}>
            {t('Clear the filter')}
          </Button>
        )}
      </div>
    </details>
  )
  return { panel, matches, on: count > 0 }
}
