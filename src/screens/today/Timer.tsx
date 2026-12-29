import { useEffect, useState } from 'react'
import type { CardView, LocalDate } from '../../domain/types'
import { Button } from '../../ui'
import type { Entry } from './actions'
import { loadTimer, saveTimer, type TimerState } from './local'
import { t } from '../../i18n'

/** Keeps the screen on while `on`, where the browser can. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined
    let over = false
    const request = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then(
        (next) => {
          if (over) next.release().catch(() => {})
          else lock = next
        },
        () => {},
      )
    }
    // The lock goes away with the screen, so it is asked for again.
    document.addEventListener('visibilitychange', request)
    request()
    return () => {
      over = true
      document.removeEventListener('visibilitychange', request)
      lock?.release().catch(() => {})
    }
  }, [on])
}

const spent = (t: TimerState) => t.elapsed + (t.since === undefined ? 0 : Math.max(0, Date.now() - t.since))

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

interface Props {
  card: CardView
  /** The day a timer started now counts for. */
  today: LocalDate
  onDone(date: LocalDate, entry: Entry): void
}

/** Start, pause, finish. The start time is stored, so a reload or a dark screen loses no time. */
export function Timer({ card, today, onDone }: Props) {
  const minutes = card.amount.target!
  const [timer, setTimer] = useState<TimerState | undefined>(() => {
    const stored = loadTimer(card.runId)
    // One left over from an earlier day is dropped.
    return stored?.date === today ? stored : undefined
  })
  const [, tick] = useState(0)
  const running = timer?.since !== undefined
  useWakeLock(running)
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => tick((n) => n + 1), 500)
    return () => clearInterval(id)
  }, [running])

  const keep = (next: TimerState) => {
    saveTimer(card.runId, next)
    setTimer(next)
  }
  const start = () => keep({ date: today, elapsed: timer?.elapsed ?? 0, since: Date.now() })
  const pause = () => keep({ date: timer!.date, elapsed: spent(timer!) })
  const finish = () => {
    const value = Math.floor(spent(timer!) / 60_000)
    onDone(timer!.date, value > 0 ? { value } : {})
  }

  const ms = timer ? spent(timer) : 0
  const reached = ms >= minutes * 60_000
  const finishButton = (
    <Button variant={reached ? 'solid' : 'outline'} onClick={finish}>
      {t('Finish')}
    </Button>
  )

  return (
    <div className="ui-stackv">
      {timer && (
        <div className="td-timer">
          <div className="td-time" role="timer" aria-label={t('Time so far')}>
            {clock(ms)}
          </div>
          <p role="status" className="ui-quiet">
            {reached ? t('That’s your {minutes} minutes.', { minutes }) : running ? t('Aiming for {minutes} minutes.', { minutes }) : t('Paused.')}
          </p>
        </div>
      )}
      {/* One tap counts without the timer too (D35). */}
      {!timer && <Button onClick={() => onDone(today, {})}>{t('Done for today')}</Button>}
      {!timer && <Button variant="outline" onClick={start}>{t('Start {minutes}-minute timer', { minutes })}</Button>}
      {timer && !reached && <Button onClick={running ? pause : start}>{running ? t('Pause') : t('Carry on')}</Button>}
      {timer && finishButton}
      {timer && (
        <Button variant="quiet" onClick={() => onDone(timer.date, {})}>
          {t('Done already')}
        </Button>
      )}
    </div>
  )
}
