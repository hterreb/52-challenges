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

export const CANNOT: Record<Exclude<TurnOnResult, 'ok'>, string> = {
  needsInstall:
    'On iPhone and iPad, reminders work only once the app is on your Home Screen. The installed app starts empty, so take your data along with a backup file. Settings shows how.',
  denied: 'Notifications are blocked for this app. You can allow them in your browser or phone settings.',
  unsupported: 'This browser can’t show reminders.',
  dismissed: 'Nothing was allowed yet. You can try again.',
  failed: 'Reminders could not be set up. Please try again.',
}

/** A card with no cue yet gets one that names the time, because a cue needs words. */
const isMadeUp = (run: Run) => !run.cue || /^At \d\d:\d\d$/.test(run.cue.text)

export function RemindersSheet({ offer }: { offer?: boolean }) {
  const { close, open, toast } = useNav()
  const device = useDevice()
  const state = useAppState()
  const at = useNow()
  const today = localDate(at)
  const [offering, setOffering] = useState(offer)
  const [message, setMessage] = useState<string>()

  const shell = (children: React.ReactNode) => (
    <Sheet title="Reminders" onClose={close}>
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
      setMessage('That could not be saved. Please try again.')
    }
  }
  const turnOn = () =>
    attempt(async () => {
      const result = await turnRemindersOn()
      setOffering(false)
      if (result === 'ok') toast('Reminders are on.')
      else setMessage(CANNOT[result])
    })

  if (offering && !reminders.on) {
    return shell(
      <div className="ui-stackv">
        <p>A nudge at a time you chose helps the habit settle in.</p>
        <p className="ui-quiet">At most one a day for each card, and one more in the morning if a “Go without” evening is still open. It never names your challenge unless you turn that on.</p>
        {message && <p role="alert">{message}</p>}
        <Button onClick={turnOn}>Yes, remind me</Button>
        <Button variant="quiet" onClick={close}>
          No, thanks
        </Button>
      </div>,
    )
  }

  const challenges = engine.allChallenges(state)
  const running = state.runs.filter((run) => inStack(run, today))
  const times = reminderTimes(state, at)
  const paused = isPaused(state, today)
  const blocked = support !== 'supported' ? CANNOT[support] : undefined

  const setTime = (run: Run, time: string) =>
    attempt(async () => {
      const cue = time
        ? { text: isMadeUp(run) ? `At ${time}` : run.cue!.text, time }
        : isMadeUp(run)
          ? undefined
          : { text: run.cue!.text }
      const result = await dispatch({ type: 'changeCue', runId: run.id, cue })
      if (!result.ok) setMessage('That time could not be saved.')
    })

  return shell(
    <div className="ui-stackv">
      {blocked && <p className="cn-error">{blocked}</p>}
      {reminders.on && reminders.problem === 'notSetUp' && (
        <p className="cn-error">Reminders are not set up on the server yet, so none will arrive.</p>
      )}
      {reminders.on && reminders.problem === 'unreachable' && (
        <p className="cn-error">The server can’t be reached. This is sent when you next open the app online.</p>
      )}
      <p>
        {!reminders.on
          ? 'Reminders are off.'
          : paused
            ? quietUntil(state, at) === false
              ? 'Paused. Reminders start again once you open the app after your pause.'
              : 'Paused. No reminders until you are back.'
            : times.length
              ? `Reminders are on, at ${times.join(', ')}.${asksNextMorning(state, at) ? ` If the evening is still open, one more comes at ${MORNING}.` : ''}`
              : 'Reminders are on. There’s no running card to remind you of.'}
      </p>
      {running.map((run) => (
        <Field
          key={run.id}
          type="time"
          label={`Time for ${challenges.find((c) => c.id === run.challengeId)?.title ?? 'your card'}`}
          hint={[
            !isMadeUp(run) && `Your cue: ${run.cue!.text}.`,
            !run.cue?.time && `Without a time here, the reminder comes at ${state.settings.eveningTime}.`,
          ]
            .filter(Boolean)
            .join(' ')}
          value={run.cue?.time ?? ''}
          onChange={(e) => void setTime(run, e.target.value)}
        />
      ))}
      <CheckRow
        label="Show the challenge name on the lock screen"
        hint="Anyone who sees your phone could read it."
        checked={reminders.showNames}
        onChange={(e) => void attempt(() => setShowNames(e.target.checked))}
      />
      {message && message !== blocked && <p role="alert">{message}</p>}
      {reminders.on ? (
        <Button variant="outline" onClick={() => void attempt(turnRemindersOff)}>
          Turn reminders off
        </Button>
      ) : (
        !blocked && <Button onClick={turnOn}>Turn reminders on</Button>
      )}
      <p className="ui-quiet">
        Nothing comes once the day is done or during a pause. The server is told only the times, your time zone, where to send the reminder
        and a date and time to stay quiet until. Your phone writes the words.
      </p>
      <Button variant="quiet" onClick={() => open('privacy')}>
        Read the privacy text
      </Button>
    </div>,
  )
}
