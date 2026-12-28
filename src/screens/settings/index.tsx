import { useState } from 'react'
import { APP_DESCRIPTION, APP_NAME, SECOND_RELEASE } from '../../config'
import { countries } from '../../domain/safety'
import type { AppState, DeviceSettings, Topic } from '../../domain/types'
import { canReportErrors, setErrorReports } from '../../monitoring'
import { useNav, type SheetName } from '../../nav'
import { eraseWithReminders } from '../../net/reminders'
import { clearShownReminders } from '../../pwa'
import { saveDevice, useAppState, useDevice } from '../../store'
import { Button, CheckRow, ChipGroup, Field, Notice, Sheet, ToggleRow } from '../../ui'
import { HiddenCards } from '../cards/HiddenCards'
import { NOT_SAVED, send } from '../cards/text'
import { Backup } from './Backup'
import { countryName } from './country'
import './settings.css'

export { LoadBackup } from './Backup'
export { PrivacySheet } from './Privacy'
export { CrashGuard, StorageProblemScreen } from './StorageProblem'
export { SupportSheet } from './Support'

const TOPICS: { topic: Topic; label: string }[] = [
  { topic: 'alcohol', label: 'Alcohol' },
  { topic: 'smoking', label: 'Smoking and vaping' },
  { topic: 'fasting', label: 'Fasting' },
  { topic: 'food', label: 'Food' },
  { topic: 'workouts', label: 'Workouts' },
  { topic: 'prayer', label: 'Prayer' },
  { topic: 'money', label: 'Money' },
  { topic: 'phones', label: 'Phones and screens' },
  { topic: 'social', label: 'Calls and outings' },
]

function Row({ name, label, state }: { name: SheetName; label: string; state?: string }) {
  const { open } = useNav()
  return (
    <button type="button" className="st-row" onClick={() => open(name)}>
      <b>{label}</b>
      {state && <span>{state}</span>}
    </button>
  )
}

function Erase() {
  const { goTo, toast } = useNav()
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [problem, setProblem] = useState<string>()

  async function erase() {
    try {
      const removed = await eraseWithReminders()
      // A reminder or badge still on show would name what was just erased.
      await clearShownReminders()
      goTo('today')
      if (!removed) toast('Erased. We couldn’t reach the reminder server: your entry there is deleted by itself.')
    } catch {
      setProblem('Nothing was erased. Please try again.')
    }
  }

  const keep = (
    <Button key="no" variant="outline" onClick={() => setStep(0)}>
      Keep my data
    </Button>
  )
  return (
    <>
      {step === 0 && (
        <Button variant="quiet" onClick={() => setStep(1)}>
          Erase everything
        </Button>
      )}
      {step === 1 && (
        <Notice
          title="Erase everything on this phone?"
          actions={[
            <Button key="yes" variant="outline" onClick={() => setStep(2)}>
              Continue
            </Button>,
            keep,
          ]}
        >
          Your cards, check-ins, journal and settings all go. Save a backup first if you might want them again.
        </Notice>
      )}
      {step === 2 && (
        <Notice
          title="This can’t be undone"
          actions={[
            <Button key="yes" variant="outline" onClick={() => void erase()}>
              Erase for good
            </Button>,
            keep,
          ]}
        >
          Backup files you saved are not touched.
        </Notice>
      )}
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}

function Body({ state, device }: { state: AppState; device: DeviceSettings }) {
  const [problem, setProblem] = useState<string>()
  const [time, setTime] = useState<string>()
  const { country, hiddenTopics, eveningTime, startOn } = state.settings

  const update = (patch: { country?: string; hiddenTopics?: Topic[]; eveningTime?: string }) =>
    void send({ type: 'updateSettings', patch }).then(setProblem)

  return (
    <>
      {problem && <p role="alert">{problem}</p>}
      <section className="ui-stackv" aria-label="People and support">
        {SECOND_RELEASE && <Row name="people" label="People" />}
        {SECOND_RELEASE && <Row name="outings" label="Outings" />}
        <Row name="support" label="Support" state={countryName(country)} />
      </section>

      <section className="ui-stackv" aria-labelledby="st-topics">
        <h3 id="st-topics">Topics</h3>
        <p className="ui-quiet">We won’t suggest what you leave out. No reasons needed.</p>
        {TOPICS.map(({ topic, label }) => (
          <ToggleRow
            key={topic}
            label={label}
            included={!hiddenTopics.includes(topic)}
            onChange={(included) =>
              update({ hiddenTopics: included ? hiddenTopics.filter((t) => t !== topic) : [...hiddenTopics, topic] })
            }
          />
        ))}
      </section>

      <HiddenCards state={state} />

      <section className="ui-stackv" aria-labelledby="st-day">
        <h3 id="st-day">Your day</h3>
        <Field
          label="Evening starts at"
          hint="“Go without” cards can be checked in from this time."
          type="time"
          value={time ?? eveningTime}
          onChange={(e) => {
            setTime(e.target.value)
            if (e.target.value) update({ eveningTime: e.target.value })
          }}
          onBlur={() => setTime(undefined)}
        />
        <div className="ui-field">
          <div className="ui-field-box">
            <label htmlFor="st-country">Country</label>
            <select id="st-country" className="st-select" value={country} onChange={(e) => update({ country: e.target.value })}>
              {!(countries as readonly string[]).includes(country) && <option value={country}>{countryName(country)}</option>}
              {countries.map((c) => (
                <option key={c} value={c}>
                  {countryName(c)}
                </option>
              ))}
            </select>
          </div>
          <p className="ui-hint">Decides which support contacts and emergency number you see.</p>
        </div>
        <ChipGroup
          legend="Theme"
          options={[
            { value: 'system', label: 'Same as phone' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          value={device.theme}
          onChange={(theme) => void saveDevice({ theme }).then(() => setProblem(undefined), () => setProblem(NOT_SAVED))}
        />
      </section>

      <section className="ui-stackv" aria-label="Reminders and sharing">
        <Row name="reminders" label="Reminders" state={device.reminders.on ? 'On' : 'Off'} />
        {SECOND_RELEASE && <Row name="sync" label="Private sync" state={device.sync ? 'On' : 'Off'} />}
        <Row name="usage" label="Usage counts" state={device.usageConsent ? 'On' : 'Off'} />
        {canReportErrors() && (
          <CheckRow
            label="Send error reports"
            hint="Says where the app broke. No names and nothing you wrote."
            checked={!!device.errorReports}
            onChange={(e) =>
              void setErrorReports(e.target.checked).then(() => setProblem(undefined), () => setProblem(NOT_SAVED))
            }
          />
        )}
      </section>

      <Backup startOn={startOn}>
        <Erase />
      </Backup>

      <section className="ui-stackv" aria-labelledby="st-about">
        <h3 id="st-about">About</h3>
        <Row name="privacy" label="Privacy" />
        <p>
          {APP_NAME}. {APP_DESCRIPTION}
        </p>
        <p className="ui-quiet">
          This app isn’t medical advice, and a clinician hasn’t reviewed its safety wording yet. Fonts: Bitter and
          National Park, under the SIL Open Font Licence.
        </p>
        <p className="ui-quiet">Version {__APP_VERSION__}</p>
      </section>
    </>
  )
}

export function SettingsSheet() {
  const { close } = useNav()
  const state = useAppState()
  const device = useDevice()
  return (
    <Sheet title="Settings" onClose={close}>
      {state && device && <Body state={state} device={device} />}
    </Sheet>
  )
}
