import { useState } from 'react'
import type { TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { Button, Notice } from '../../ui'
import { useActions } from './actions'
import { loadClosed, saveClosed } from './local'
import './today.css'

/** The quick weekly check on a kept habit, or else the offer to bring one back (D34). One at a time. */
export function KeptChecks({ today }: { today: TodayView }) {
  const { run } = useActions()
  const { open } = useNav()
  const [closed, setClosed] = useState(loadClosed)
  const kept = today.keptDue[0]
  // “Not now” holds for this week.
  const backId = (runId: string) => `back:${runId}:${today.weekIndex}`
  const back = today.bringBack.find((b) => !closed.includes(backId(b.runId)))
  if (!kept && back) {
    const notNow = () => {
      const next = [...closed, backId(back.runId)]
      saveClosed(next)
      setClosed(next)
    }
    return (
      <div className="td-kept">
        <Notice
          title={`${back.title}, two weeks running`}
          actions={
            <>
              <Button variant="outline" onClick={() => open('choose', back.challengeId)}>
                Bring it back
              </Button>
              <Button variant="outline" onClick={notNow}>
                Not now
              </Button>
            </>
          }
        >
          You said not really, and that happens. Want the card back from Monday? It stays kept until you say yes.
        </Notice>
      </div>
    )
  }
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
