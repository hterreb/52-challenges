import { useState } from 'react'
import type { CardView, DetailKind } from '../../domain/types'
import { Button, Field } from '../../ui'
import { DETAIL_LABELS } from '../cards/text'
import { useActions } from './actions'

/** What a card still has to be told (D40). It stays on the phone: no reminder or count ever holds it. */
export function DetailForm({ card, kind }: { card: CardView; kind: DetailKind }) {
  const { run } = useActions()
  const [detail, setDetail] = useState(card.detail ?? '')
  return (
    <div className="ui-stackv">
      <Field label={DETAIL_LABELS[kind]} value={detail} maxLength={100} onChange={(e) => setDetail(e.target.value)} />
      <Button
        variant="outline"
        disabled={!detail.trim()}
        onClick={() => run({ type: 'changeDetail', runId: card.runId, detail }, 'Saved.')}
      >
        Save
      </Button>
    </div>
  )
}
