/** The cards for one week. Saved cards come first; hidden topics and hidden cards are not listed. */
import { useState } from 'react'
import { engine } from '../../domain/engine'
import type { Challenge, Suit } from '../../domain/types'
import { Button, ChipGroup, SUIT_NAMES } from '../../ui'
import { browsable } from '../cards'
import { HiddenCards } from '../cards/HiddenCards'
import { SUITS, amountText } from '../cards/text'
import { Rows, type Row } from './rows'
import type { Plan } from './usePlan'

function sub({ safety, workout, standard }: Challenge) {
  if (safety && safety !== 'workout') return 'We’ll ask a question first'
  const days = standard.activeDays
  if (days === 7) return 'Every day'
  if (workout) return `${days} ${days === 1 ? 'workout' : 'workouts'}, ${7 - days} rest days`
  return `${days} active ${days === 1 ? 'day' : 'days'}, ${7 - days} ${days === 6 ? 'day' : 'days'} off`
}

interface Props {
  plan: Plan
  onPick: (id: string) => void
  onOwn: () => void
}

export function Library({ plan, onPick, onOwn }: Props) {
  const [suit, setSuit] = useState<Suit | 'all'>('all')
  const fits = (c: Challenge) => (suit === 'all' || c.suit === suit) && !engine.blocked(plan.state, c.id, plan.at)
  const saved: Row[] = plan.year.saved
    .filter((s) => fits(s.challenge))
    .map((s) => ({ id: s.challenge.id, suit: s.challenge.suit, title: s.challenge.title, sub: amountText(s.amount), onClick: () => onPick(s.challenge.id) }))
  const { kept } = browsable(plan.state)
  const cards: Row[] = kept
    .filter((c) => fits(c) && !saved.some((s) => s.id === c.id))
    .map((c) => ({ id: c.id, suit: c.suit, title: c.title, sub: sub(c), onClick: () => onPick(c.id) }))

  return (
    <>
      <ChipGroup
        legend="Suit"
        hideLegend
        options={[{ value: 'all' as const, label: 'All' }, ...SUITS.map((s) => ({ value: s, label: s === 'people' ? 'People' : SUIT_NAMES[s] }))]}
        value={suit}
        onChange={setSuit}
      />
      <Button variant="outline" onClick={onOwn}>
        Write your own card
      </Button>
      {saved.length > 0 && (
        <>
          <h3>Saved for later</h3>
          <Rows rows={saved} />
          <h3>All cards</h3>
        </>
      )}
      <Rows rows={cards} />
      {kept.length === 0 && (
        <>
          <p>Every card is hidden. Bring some back below.</p>
          <HiddenCards state={plan.state} />
        </>
      )}
    </>
  )
}
