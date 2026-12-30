import { useState } from 'react'
import { engine } from '../../domain/engine'
import { localDate } from '../../domain/engine/dates'
import { inStack } from '../../domain/engine/model'
import type { Run } from '../../domain/types'
import { useNav } from '../../nav'
import { asksNextMorning, isPaused, MORNING, quietUntil, reminderTimes, setShowNames, turnRemindersOff, turnRemindersOn, type TurnOnResult } from '../../net/reminders'
import { pushSupport } from '../../pwa'
import { dispatch, useAppState, useDevice, useNow } from '../../store'
import { Button, CheckRow, Field, Sheet } from '../../ui'
import { cueText, t, tr, type Text } from '../../i18n'

export const CANNOT: Record<Exclude<TurnOnResult, 'ok'>, Text> = {
  needsInstall:
    'On iPhone and iPad, reminders work only once the app is on your Home Screen. The installed app starts empty, so take your data along with a backup file. Settings shows how.',
  denied: 'Notifications are blocked for this app. You can allow them in your browser or phone settings.',
  unsupported: 'This browser can’t show reminders.',
  dismissed: 'Nothing was allowed yet. You can try again.',
  failed: 'Reminders could not be set up. Please try again.',
}

/** A card with no cue yet gets one that names the time, because a cue needs words. */
const isMadeUp = (run: Run) => !run.cue || /^(At|Um) \d\d:\d\d( Uhr)?$/.test(run.cue.text)

export function RemindersSheet({ offer }: { offer?: boolean }) {
  const { close, open, toast } = useNav()
  const device = useDevice()
  const state = useAppState()
  const at = useNow()
  const today = localDate(at)
  const [offering, setOffering] = useState(offer)
  const [message, setMessage] = useState<string>()

  const shell = (children: React.ReactNode) => (
    <Sheet title={t('Reminders')} onClose={close}>
      {children}
    </Sheet>
  )
  if (!device || !state) return shell(null)
  const { reminders } = device
  const support = pushSupport()

  const attempt = async (job: () => Promise<unknown>) => {
    setMessage(undefined)
    try {
      await job()
    } catch {
      setMessage(t('That could not be saved. Please try again.'))
    }
  }
  const turnOn = () =>
    attempt(async () => {
      const result = await turnRemindersOn()
      setOffering(false)
      if (result === 'ok') toast(t('Reminders are on.'))
      else setMessage(t(CANNOT[result]))
    })

  if (offering && !reminders.on) {
    return shell(
      <div className="ui-stackv">
        <p>{t('A nudge at a time you chose helps the habit settle in.')}</p>
        <p className="ui-quiet">{t('At most one a day for each card, and one more in the morning if a “Go without” evening is still open. It never names your challenge unless you turn that on.')}</p>
        {message && <p role="alert">{message}</p>}
        <Button onClick={turnOn}>{t('Yes, remind me')}</Button>
        <Button variant="quiet" onClick={close}>
          {t('No, thanks')}
        </Button>
      </div>,
    )
  }

  const challenges = engine.allChallenges(state)
  const running = state.runs.filter((run) => inStack(run, today))
  const times = reminderTimes(state, at)
  const paused = isPaused(state, today)
  const blocked = support !== 'supported' ? t(CANNOT[support]) : undefined

  const setTime = (run: Run, time: string) =>
    attempt(async () => {
      const cue = time
        ? { text: isMadeUp(run) ? `At ${time}` : run.cue!.text, time }
        : isMadeUp(run)
          ? undefined
          : { text: run.cue!.text }
      const result = await dispatch({ type: 'changeCue', runId: run.id, cue })
      if (!result.ok) setMessage(t('That time could not be saved.'))
    })

  return shell(
    <div className="ui-stackv">
      {blocked && <p className="cn-error">{blocked}</p>}
      {reminders.on && reminders.problem === 'notSetUp' && (
        <p className="cn-error">{t('Reminders are not set up on the server yet, so none will arrive.')}</p>
      )}
      {reminders.on && reminders.problem === 'unreachable' && (
        <p className="cn-error">{t('The server can’t be reached. This is sent when you next open the app online.')}</p>
      )}
      <p>
        {!reminders.on
          ? t('Reminders are off.')
          : paused
            ? quietUntil(state, at) === false
              ? t('Paused. Reminders start again once you open the app after your pause.')
              : t('Paused. No reminders until you are back.')
            : times.length
              ? `${t('Reminders are on, at {times}.', { times: times.join(', ') })}${asksNextMorning(state, at) ? ` ${t('If the evening is still open, one more comes at {time}.', { time: MORNING })}` : ''}`
              : t('Reminders are on. There’s no running card to remind you of.')}
      </p>
      {running.map((run) => (
        <Field
          key={run.id}
          type="time"
          label={t('Time for {title}', { title: tr(challenges.find((c) => c.id === run.challengeId)?.title ?? 'your card') })}
          hint={[
            !isMadeUp(run) && t('Your cue: {text}.', { text: cueText(run.cue!.text) }),
            !run.cue?.time && t('Without a time here, the reminder comes at {time}.', { time: state.settings.eveningTime }),
          ]
            .filter(Boolean)
            .join(' ')}
          value={run.cue?.time ?? ''}
          onChange={(e) => void setTime(run, e.target.value)}
        />
      ))}
      <CheckRow
        label={t('Show the challenge name on the lock screen')}
        hint={t('Anyone who sees your phone could read it.')}
        checked={reminders.showNames}
        onChange={(e) => void attempt(() => setShowNames(e.target.checked))}
      />
      {message && message !== blocked && <p role="alert">{message}</p>}
      {reminders.on ? (
        <Button variant="outline" onClick={() => void attempt(turnRemindersOff)}>
          {t('Turn reminders off')}
        </Button>
      ) : (
        !blocked && <Button onClick={turnOn}>{t('Turn reminders on')}</Button>
      )}
      <p className="ui-quiet">
        {t('Nothing comes once the day is done or during a pause. The server is told only the times, your time zone, where to send the reminder and a date and time to stay quiet until, and keeps them encrypted. Your phone writes the words.')}
      </p>
      <Button variant="quiet" onClick={() => open('privacy')}>
        {t('Read the privacy text')}
      </Button>
    </div>,
  )
}
