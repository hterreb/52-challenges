/** Set-up: install first on iPhone and iPad, then age, topics, reminders and error reports, and the year plan, which is filled already. */
import { useState, type ReactNode } from 'react'
import { APP_NAME } from '../../config'
import { guessCountry } from '../../domain/safety'
import type { Topic } from '../../domain/types'
import { takeOffer, turnRemindersOff, turnRemindersOn } from '../../net/reminders'
import { pushSupport, useInstall } from '../../pwa'
import { dispatch, saveDevice, useDevice } from '../../store'
import { useNav } from '../../nav'
import { Button, CheckRow, Screen, ToggleRow } from '../../ui'
import { CANNOT } from '../connect/RemindersSheet'
import { ErrorReports, Imprint, LoadBackup } from '../settings'
import { InstallScreen } from './Install'
import './setup.css'

export { PlanSheet } from './Plan'

export const TOPIC_LABELS: Record<Topic, string> = {
  alcohol: 'Alcohol',
  smoking: 'Smoking and vaping',
  fasting: 'Fasting',
  food: 'Food',
  workouts: 'Workouts',
  prayer: 'Prayer',
  money: 'Money',
  phones: 'Phones and screens',
  social: 'Calls and outings',
}

type Step = 'age' | 'minor' | 'topics' | 'extras'

function guessHere() {
  return guessCountry(navigator.languages, Intl.DateTimeFormat().resolvedOptions().timeZone)
}

export function SetupFlow() {
  const device = useDevice()
  const install = useInstall()
  const { open } = useNav()
  const [step, setStep] = useState<Step>('age')
  // Also kept here, so that looking around works when the choice cannot be saved.
  const [skipped, setSkipped] = useState(false)
  const [hidden, setHidden] = useState<Topic[]>([])
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState(false)

  if (!device) return null
  const ios = install.state === 'iosSafari' || install.state === 'iosOther'
  if (ios && !skipped && !device.installSkipped) {
    return (
      <InstallScreen
        safari={install.state === 'iosSafari'}
        onSkip={() => {
          setSkipped(true)
          saveDevice({ installSkipped: true }).catch(() => {})
        }}
      />
    )
  }

  const finish = async () => {
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await dispatch({ type: 'completeSetup', hiddenTopics: hidden, country: guessHere() })
      if (result.ok) {
        // Asked here, so not again after the first check-in.
        void takeOffer().catch(() => {})
        open('plan', 'new')
      } else setProblem('That didn’t work. Please reload the app.')
    } catch {
      setProblem('That didn’t save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const support = pushSupport()
  // The browser asks for its permission only right after a tap, so this does not wait for “Plan my year”.
  const remind = async (on: boolean) => {
    setProblem(undefined)
    setBusy(true)
    try {
      const result = on ? await turnRemindersOn() : await turnRemindersOff()
      if (result && result !== 'ok') setProblem(CANNOT[result])
    } catch {
      setProblem(CANNOT.failed)
    } finally {
      setBusy(false)
    }
  }

  // The installed app starts empty, so it offers the file on its first screen (D42).
  const installed = install.state === 'installed'
  const backup = (
    <section className="ui-stackv" aria-labelledby="su-backup">
      <h2 id="su-backup">Used the app before?</h2>
      <p>Load your backup file and carry on where you were.</p>
      <LoadBackup />
    </section>
  )

  const screen = (title: string, children: ReactNode) => (
    <Screen key={title} title={title}>
      {children}
      <Imprint />
    </Screen>
  )

  switch (step) {
    case 'age':
      return screen(
        'Are you 18 or over?',
        <>
          <p>Each week you get one small challenge. Some are about alcohol, smoking or fasting, so this app is for adults only.</p>
          {installed && backup}
          <div className="ui-grow" />
          <div className="ui-stackv">
            <Button onClick={() => setStep('topics')}>Yes, I’m 18 or over</Button>
            <Button variant="outline" onClick={() => setStep('minor')}>
              No, I’m under 18
            </Button>
            {install.state === 'canPrompt' && (
              <Button variant="quiet" onClick={() => void install.prompt().catch(() => {})}>
                Install the app
              </Button>
            )}
          </div>
        </>,
      )
    case 'minor':
      return screen(
        'Thank you for looking',
        <>
          <p>{APP_NAME} is for adults, so we’ll stop here. Nothing about you has been saved.</p>
          <p>If there’s something you’d like to change, an adult you trust can help you find a good way to start.</p>
        </>,
      )
    case 'topics':
      return screen(
        'What should we leave out?',
        <>
          <p>We won’t suggest these. No reasons needed, and you can change it any time in Settings.</p>
          <div className="ui-stackv">
            {(Object.keys(TOPIC_LABELS) as Topic[]).map((topic) => (
              <ToggleRow
                key={topic}
                label={TOPIC_LABELS[topic]}
                included={!hidden.includes(topic)}
                onChange={(included) => setHidden(included ? hidden.filter((t) => t !== topic) : [...hidden, topic])}
              />
            ))}
          </div>
          <div className="ui-grow" />
          <Button onClick={() => setStep('extras')}>Next</Button>
          <Button variant="quiet" onClick={() => setStep('age')}>
            Back
          </Button>
          {!installed && backup}
        </>,
      )
    case 'extras':
      return screen(
        'Before your first card',
        <>
          <p>Nothing here is on until you turn it on. You can change it any time in Settings.</p>
          <CheckRow
            label="Remind me"
            hint={support === 'supported' ? 'At most once a day for each card. It never names your challenge.' : CANNOT[support]}
            checked={device.reminders.on}
            disabled={support !== 'supported' || busy}
            onChange={(e) => void remind(e.target.checked)}
          />
          <ErrorReports on={device.errorReports} onProblem={setProblem} />
          <Button variant="quiet" onClick={() => open('privacy')}>
            Read the privacy text
          </Button>
          <div className="ui-grow" />
          {problem && <p role="alert">{problem}</p>}
          <Button disabled={busy} onClick={finish}>
            Plan my year
          </Button>
          <Button variant="quiet" onClick={() => setStep('topics')}>
            Back
          </Button>
        </>,
      )
  }
}
