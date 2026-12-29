import { useState } from 'react'
import type { TodayView } from '../../domain/types'
import { Button, Notice } from '../../ui'
import { useActions } from './actions'
import { loadClosed, saveClosed } from './local'
import { t, tr } from '../../i18n'
import './today.css'

/** The quick weekly check on a kept habit, or else the offer to bring one back (D34). One at a time. */
export function KeptChecks({ today }: { today: TodayView }) {
  const { run } = useActions()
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
          title={t('{title}, two weeks running', { title: tr(back.title) })}
          actions={
            <>
              <Button variant="outline" onClick={() => run({ type: 'bringBack', runId: back.runId }, t('{title} is back from Monday.', { title: tr(back.title) }))}>
                {t('Bring it back')}
              </Button>
              <Button variant="outline" onClick={notNow}>
                {t('Not now')}
              </Button>
            </>
          }
        >
          {t('You said not really, and that happens. Want the card back from Monday? It stays kept until you say yes.')}
        </Notice>
      </div>
    )
  }
  if (!kept) return null
  const answer = (stillDoing: boolean) =>
    run({ type: 'keptCheck', runId: kept.runId, stillDoing }, stillDoing ? t('Good to hear.') : t('Thanks. That’s noted.'))
  return (
    <div className="td-kept">
      <Notice
        title={t('A kept habit')}
        actions={
          <>
            <Button variant="outline" onClick={() => answer(true)}>
              {t('Still doing it')}
            </Button>
            <Button variant="outline" onClick={() => answer(false)}>
              {t('Not lately')}
            </Button>
          </>
        }
      >
        {t('{title}: still part of your week?', { title: tr(kept.title) })}
      </Notice>
    </div>
  )
}
