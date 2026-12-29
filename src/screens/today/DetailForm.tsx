import { useState } from 'react'
import type { CardView, DetailKind } from '../../domain/types'
import { Button, Field, Notice } from '../../ui'
import { DETAIL_LABELS, LIMIT_HINT } from '../cards/text'
import { useActions } from './actions'

const SAVE: Record<DetailKind, string> = { limit: 'Save limit', time: 'Save time', prayer: 'Save' }

const QUESTIONS: Record<DetailKind, string> = {
  limit: 'What is your limit for a day?',
  time: 'What time is your bedtime?',
  prayer: 'Which prayer, or what time?',
}

/** Asked before the first check-in of a random card that needs it (D40). */
export function DetailAsk({ card, kind }: { card: CardView; kind: DetailKind }) {
  return (
    <Notice title="One thing first">
      {kind === 'time' ? 'Only you see it.' : `${QUESTIONS[kind]} Only you see it.`}
      <div className="td-detail">
        <DetailForm card={card} kind={kind} solid />
      </div>
    </Notice>
  )
}

/** What a card still has to be told (D40). It stays on the phone: no reminder or count ever holds it. */
export function DetailForm({ card, kind, solid }: { card: CardView; kind: DetailKind; solid?: boolean }) {
  const { run } = useActions()
  const [detail, setDetail] = useState(card.detail ?? '')
  return (
    <div className="ui-stackv">
      <Field
        label={kind === 'time' ? QUESTIONS.time : DETAIL_LABELS[kind]}
        type={kind === 'time' ? 'time' : 'text'}
        hint={kind === 'limit' ? LIMIT_HINT : undefined}
        value={detail}
        maxLength={100}
        onChange={(e) => setDetail(e.target.value)}
      />
      <Button
        variant={solid ? 'solid' : 'outline'}
        disabled={!detail.trim()}
        onClick={() => run({ type: 'changeDetail', runId: card.runId, detail }, 'Saved.')}
      >
        {SAVE[kind]}
      </Button>
    </div>
  )
}
