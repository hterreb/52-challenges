import { useEffect } from 'react'
import { THEME_COLOR, THEME_COLOR_DARK } from './config'
import type { TodayView } from './domain/types'
import { NavProvider, useNav, type OpenSheet, type SheetName } from './nav'
import { isTodayOpen, onReminderTap, setIconBadge, useUpdate } from './pwa'
import { BoonsSheet } from './screens/boons'
import { CardSheet, CardsScreen } from './screens/cards'
import { ChooseScreen, ChooseSheet, OwnSheet, SwapSheet, WaitingScreen, WeekSheet } from './screens/choose'
import { DriveSheet, RemindersSheet, SyncSheet, UsageSheet } from './screens/connect'
import { OutingsSheet, PeopleSheet } from './screens/people'
import { GoodWeekSheet, ReviewSheet } from './screens/review'
import { CrashGuard, PrivacySheet, SettingsScreen, StorageProblemScreen, SupportSheet } from './screens/settings'
import { PlanSheet, SetupFlow } from './screens/setup'
import { DaySheet, KeptChecks, NotTodaySheet, ReviewEntry, RunSheet, SafetyNotice, SafetySheet, TodayScreen } from './screens/today'
import { YearScreen } from './screens/year'
import { SavedSheet } from './screens/year/Saved'
import { WeekMenu } from './screens/year/WeekMenu'
import { useDevice, useStorageProblem, useToday } from './store'
import { BottomBar, Button, Notice, sheetHoldsText } from './ui'
import { languageFor, setLanguage, t } from './i18n'

/** One notice at a time above the choice of a card: the question after a pause, the review, the question for a planned card, a kept habit. */
function NewsAbove({ today }: { today: TodayView }) {
  if (today.review && !today.askSafety.some((a) => !a.startsOn)) return <ReviewEntry today={today} />
  return today.askSafety.length ? <SafetyNotice today={today} /> : <KeptChecks today={today} />
}

function TodayTab({ today }: { today: TodayView }) {
  switch (today.mode) {
    case 'choose':
      return (
        <>
          <NewsAbove today={today} />
          <ChooseScreen />
        </>
      )
    case 'waiting':
      return (
        <>
          <NewsAbove today={today} />
          <WaitingScreen today={today} />
        </>
      )
    default:
      return <TodayScreen today={today} />
  }
}

function OpenedSheet({ name, param }: OpenSheet) {
  switch (name) {
    case 'boons':
      return <BoonsSheet />
    case 'card':
      return <CardSheet challengeId={param!} />
    case 'choose':
      return <ChooseSheet challengeId={param} />
    case 'own':
      return <OwnSheet challengeId={param} />
    case 'support':
      return <SupportSheet />
    case 'privacy':
      return <PrivacySheet />
    case 'people':
      return <PeopleSheet edit={param} />
    case 'outings':
      return <OutingsSheet edit={param} />
    case 'reminders':
      return <RemindersSheet offer={param === 'offer'} />
    case 'sync':
      return <SyncSheet />
    case 'drive':
      return <DriveSheet />
    case 'usage':
      return <UsageSheet />
    case 'run':
      return <RunSheet runId={param} />
    case 'review':
      return <ReviewSheet />
    case 'notToday':
      return <NotTodaySheet runId={param!} />
    case 'day':
      return <DaySheet day={param!} />
    case 'safety':
      return <SafetySheet runId={param!} />
    case 'week':
      return <WeekSheet week={param!} />
    case 'weekMenu':
      return <WeekMenu week={param!} />
    case 'plan':
      return <PlanSheet fresh={param === 'new'} />
    case 'saved':
      return <SavedSheet />
    case 'swap':
      return <SwapSheet runId={param!} />
    case 'goodWeek':
      return <GoodWeekSheet param={param!} />
  }
}

function UpdateNotice() {
  const update = useUpdate()
  if (!update.ready) return null
  return (
    <Notice
      title={t('A new version is ready')}
      actions={[
        <Button key="now" variant="outline" onClick={update.apply}>
          {t('Update now')}
        </Button>,
      ]}
    />
  )
}

function Main() {
  const { tab, setTab, sheets, goTo } = useNav()
  const device = useDevice()
  const theme = device?.theme
  const language = languageFor(device?.language)
  // Before anything below is drawn.
  setLanguage(language)
  const today = useToday()
  const problem = useStorageProblem()

  // Typed text is worth more than the way to Today.
  useEffect(() => onReminderTap(() => sheetHoldsText() || goTo('today')), [goTo])
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  useEffect(() => {
    if (!theme || theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = theme
    // The bar of the browser or of the installed app follows a forced theme too.
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      const dark = theme === 'dark' || (theme !== 'light' && meta.getAttribute('media')?.includes('dark'))
      meta.setAttribute('content', dark ? THEME_COLOR_DARK : THEME_COLOR)
    }
  }, [theme])
  useEffect(() => {
    if (today) setIconBadge(isTodayOpen(today))
  }, [today])

  if (problem) return <StorageProblemScreen problem={problem} />
  if (!today) return null
  return (
    <>
      {today.mode === 'setup' ? (
        <SetupFlow />
      ) : (
        <>
          <UpdateNotice />
          {tab === 'today' && <TodayTab today={today} />}
          {tab === 'cards' && <CardsScreen />}
          {tab === 'year' && <YearScreen />}
          {tab === 'settings' && <SettingsScreen />}
          <BottomBar current={tab} onSelect={setTab} />
        </>
      )}
      {sheets.map((sheet, i) => (
        <OpenedSheet key={`${i}:${sheet.name}`} {...sheet} />
      ))}
    </>
  )
}

/** `sheet` is open from the start. */
export function App({ sheet }: { sheet?: SheetName }) {
  return (
    <CrashGuard>
      <NavProvider sheet={sheet}>
        <Main />
      </NavProvider>
    </CrashGuard>
  )
}
