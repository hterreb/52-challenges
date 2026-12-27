import type { TodayView } from '../../domain/types'
import { Button, Notice } from '../../ui'
import { useActions } from './actions'
import './today.css'

/** The quick weekly check on a kept habit, one at a time. Renders nothing when none is due. */
export function KeptChecks({ today }: { today: TodayView }) {
  const { run } = useActions()
  const kept = today.keptDue[0]
  if (!kept) return null
  const answer = (stillDoing: boolean) =>
    run({ type: 'keptCheck', runId: kept.runId, stillDoing }, stillDoing ? 'Good to hear.' : 'Thanks. That’s noted.')
  return (
    <div className="td-kept">
      <Notice
        title="A kept habit"
        actions={
          <>
            <Button variant="outline" onClick={() => answer(true)}>
              Still doing it
            </Button>
            <Button variant="outline" onClick={() => answer(false)}>
              Not lately
            </Button>
          </>
        }
      >
        {`${kept.title}: still part of your week?`}
      </Notice>
    </div>
  )
}
