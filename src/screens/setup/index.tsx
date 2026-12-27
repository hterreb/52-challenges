/** Set-up: install first on iPhone and iPad, then age, topics and start day. The first card is the next screen. */
import { useState, type ReactNode } from 'react'
import { APP_NAME } from '../../config'
import { addDays, localDate } from '../../domain/engine/dates'
import { guessCountry } from '../../domain/safety'
import type { LocalDate, Topic } from '../../domain/types'
import { useInstall } from '../../pwa'
import { dispatch, saveDevice, useDevice, useNow } from '../../store'
import { Button, ChipGroup, ChoiceGroup, ChoiceRow, Screen, ToggleRow } from '../../ui'
import { longDate, shortDate } from '../choose/text'
import { LoadBackup } from '../settings'
import { InstallScreen } from './Install'
import './setup.css'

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

type Step = 'age' | 'minor' | 'topics' | 'start'

function guessHere() {
  return guessCountry(navigator.languages, Intl.DateTimeFormat().resolvedOptions().timeZone)
}

export function SetupFlow() {
  const device = useDevice()
  const install = useInstall()
  const today = localDate(useNow())
  const [step, setStep] = useState<Step>('age')
  // Also kept here, so that looking around works when the choice cannot be saved.
  const [skipped, setSkipped] = useState(false)
  const [hidden, setHidden] = useState<Topic[]>([])
  const [when, setWhen] = useState<'today' | 'tomorrow' | 'later'>('today')
  const [laterDay, setLaterDay] = useState<LocalDate>()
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

  // The list of later days moves with the calendar.
  const laterDays = Array.from({ length: 13 }, (_, i) => addDays(today, i + 2))
  const later = laterDay && laterDays.includes(laterDay) ? laterDay : laterDays[0]!
  const startOn = when === 'today' ? today : when === 'tomorrow' ? addDays(today, 1) : later

  const finish = async () => {
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await dispatch({ type: 'completeSetup', hiddenTopics: hidden, startOn, country: guessHere() })
      if (!result.ok) {
        setProblem(result.reason === 'invalidDates' ? 'That day has passed. Please pick a day again.' : 'That didn’t work. Please reload the app.')
      }
    } catch {
      setProblem('That didn’t save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const screen = (title: string, children: ReactNode) => (
    <Screen key={title} title={title}>
      {children}
    </Screen>
  )

  switch (step) {
    case 'age':
      return screen(
        'Are you 18 or over?',
        <>
          <p>{APP_NAME} gives you one small challenge a week. Some are about alcohol, smoking or fasting, so it’s for adults only.</p>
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
          <Button onClick={() => setStep('start')}>Next</Button>
          <Button variant="quiet" onClick={() => setStep('age')}>
            Back
          </Button>
          <section className="ui-stackv" aria-labelledby="su-backup">
            <h2 id="su-backup">Used the app before?</h2>
            <p>Load your backup file and carry on where you were.</p>
            <LoadBackup />
          </section>
        </>,
      )
    case 'start':
      return screen(
        'When do you want to start?',
        <>
          <p>A week is seven days from the day you start.</p>
          <ChoiceGroup legend="Start day" hideLegend>
            <ChoiceRow name="when" label="Today" hint={longDate(today)} checked={when === 'today'} onChange={() => setWhen('today')} />
            <ChoiceRow name="when" label="Tomorrow" hint={longDate(addDays(today, 1))} checked={when === 'tomorrow'} onChange={() => setWhen('tomorrow')} />
            <ChoiceRow name="when" label="Another day" hint="In the next two weeks" checked={when === 'later'} onChange={() => setWhen('later')} />
          </ChoiceGroup>
          {when === 'later' && (
            <div className="su-days">
              <ChipGroup legend="Which day?" options={laterDays.map((d) => ({ value: d, label: shortDate(d) }))} value={later} onChange={setLaterDay} />
            </div>
          )}
          <div className="ui-grow" />
          {problem && <p role="alert">{problem}</p>}
          <Button disabled={busy} onClick={finish}>
            Show my first card
          </Button>
          <Button variant="quiet" onClick={() => setStep('topics')}>
            Back
          </Button>
        </>,
      )
  }
}
