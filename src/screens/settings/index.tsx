import { useState } from 'react'
import { APP_DESCRIPTION, APP_NAME, PRIVATE_SYNC } from '../../config'
import { countries } from '../../domain/safety'
import type { AppState, DeviceSettings, Topic } from '../../domain/types'
import { canReportErrors, setErrorReports } from '../../monitoring'
import { useNav, type SheetName } from '../../nav'
import { canUseDrive } from '../../net/drive'
import { saveDevice, useAppState, useDevice } from '../../store'
import { CheckRow, ChipGroup, Field, Sheet, ToggleRow } from '../../ui'
import { HiddenCards } from '../cards/HiddenCards'
import { NOT_SAVED, send } from '../cards/text'
import { Backup } from './Backup'
import { countryName } from './country'
import { ENTRY_LEFT, Erase } from './Erase'
import { Imprint } from './Imprint'
import { currentLanguage, t, tr, type Text } from '../../i18n'
import './settings.css'

export { LoadBackup } from './Backup'
export { Imprint } from './Imprint'
export { PrivacySheet } from './Privacy'
export { CrashGuard, StorageProblemScreen } from './StorageProblem'
export { SupportSheet } from './Support'

const TOPICS: { topic: Topic; label: Text }[] = [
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

/** The names of the languages are in their own language. */
export function LanguageChoice({ onProblem }: { onProblem: (problem?: string) => void }) {
  return (
    <ChipGroup
      legend={t('Language')}
      options={[
        { value: 'en', label: 'English' },
        { value: 'de', label: 'Deutsch' },
      ]}
      value={currentLanguage()}
      onChange={(language) => void saveDevice({ language }).then(() => onProblem(), () => onProblem(t(NOT_SAVED)))}
    />
  )
}

/** “Send error reports” (D56). Off until the person ticks it. Nothing where the build cannot report. */
export function ErrorReports({ on, onProblem }: { on?: boolean; onProblem: (problem?: string) => void }) {
  if (!canReportErrors()) return null
  return (
    <CheckRow
      label={t('Send error reports')}
      hint={t('Says where the app broke. No names and nothing you wrote.')}
      checked={!!on}
      onChange={(e) => void setErrorReports(e.target.checked).then(() => onProblem(), () => onProblem(t(NOT_SAVED)))}
    />
  )
}

function Body({ state, device }: { state: AppState; device: DeviceSettings }) {
  const { goTo, toast } = useNav()
  const [problem, setProblem] = useState<string>()
  const [time, setTime] = useState<string>()
  const { country, hiddenTopics, eveningTime, startOn } = state.settings

  const update = (patch: { country?: string; hiddenTopics?: Topic[]; eveningTime?: string }) =>
    void send({ type: 'updateSettings', patch }).then(setProblem)

  return (
    <>
      {problem && <p role="alert">{problem}</p>}
      <section className="ui-stackv" aria-label={t('People and support')}>
        <Row name="people" label={t('People')} />
        <Row name="outings" label={t('Outings')} />
        <Row name="support" label={t('Support')} state={countryName(country)} />
      </section>

      <section className="ui-stackv" aria-labelledby="st-topics">
        <h3 id="st-topics">{t('Topics')}</h3>
        <p className="ui-quiet">{t('We won’t suggest what you leave out. No reasons needed.')}</p>
        {TOPICS.map(({ topic, label }) => (
          <ToggleRow
            key={topic}
            label={t(label)}
            included={!hiddenTopics.includes(topic)}
            onChange={(included) =>
              update({ hiddenTopics: included ? hiddenTopics.filter((t) => t !== topic) : [...hiddenTopics, topic] })
            }
          />
        ))}
      </section>

      <HiddenCards state={state} />

      <section className="ui-stackv" aria-labelledby="st-day">
        <h3 id="st-day">{t('Your day')}</h3>
        <Field
          label={t('Evening starts at')}
          hint={t('“Go without” cards can be checked in from this time.')}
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
            <label htmlFor="st-country">{t('Country')}</label>
            <select id="st-country" className="st-select" value={country} onChange={(e) => update({ country: e.target.value })}>
              {!(countries as readonly string[]).includes(country) && <option value={country}>{countryName(country)}</option>}
              {countries.map((c) => (
                <option key={c} value={c}>
                  {countryName(c)}
                </option>
              ))}
            </select>
          </div>
          <p className="ui-hint">{t('Decides which support contacts and emergency number you see.')}</p>
        </div>
        <LanguageChoice onProblem={setProblem} />
        <ChipGroup
          legend={t('Theme')}
          options={[
            { value: 'system', label: t('Same as phone') },
            { value: 'light', label: t('Light|theme') },
            { value: 'dark', label: t('Dark') },
          ]}
          value={device.theme}
          onChange={(theme) => void saveDevice({ theme }).then(() => setProblem(undefined), () => setProblem(t(NOT_SAVED)))}
        />
      </section>

      <section className="ui-stackv" aria-label={t('Reminders and sharing')}>
        <Row name="reminders" label={t('Reminders')} state={device.reminders.on ? t('On') : t('Off')} />
        {PRIVATE_SYNC && <Row name="sync" label={t('Private sync')} state={device.sync ? t('On') : t('Off')} />}
        <Row name="usage" label={t('Usage counts')} state={device.usageConsent ? t('On') : t('Off')} />
        <ErrorReports on={device.errorReports} onProblem={setProblem} />
      </section>

      <Backup
        startOn={startOn}
        drive={
          canUseDrive() && (
            <Row
              name="drive"
              label={t('Google Drive backup')}
              // Only 'unreachable' ends by itself. The others wait for the person, and nothing is saved until then.
              state={!device.drive?.permission ? t('Off') : (device.drive.problem ?? 'unreachable') === 'unreachable' ? t('On') : t('Please check')}
            />
          )
        }
      >
        <Erase
          synced={!!device.sync}
          inDrive={!!device.drive?.permission}
          onErased={(removed) => {
            goTo('today')
            if (!removed) toast(t(ENTRY_LEFT))
          }}
        />
      </Backup>

      <section className="ui-stackv" aria-labelledby="st-about">
        <h3 id="st-about">{t('About')}</h3>
        <Row name="privacy" label={t('Privacy')} />
        <Imprint />
        <p>
          {APP_NAME}. {tr(APP_DESCRIPTION)}
        </p>
        <p className="ui-quiet">
          {t('This app isn’t medical advice, and a clinician hasn’t reviewed its safety wording yet. Fonts: Bitter and National Park, under the SIL Open Font Licence.')}
        </p>
        <p className="ui-quiet">{t('Version {version}', { version: __APP_VERSION__ })}</p>
      </section>
    </>
  )
}

export function SettingsSheet() {
  const { close } = useNav()
  const state = useAppState()
  const device = useDevice()
  return (
    <Sheet title={t('Settings')} onClose={close}>
      {state && device && <Body state={state} device={device} />}
    </Sheet>
  )
}
