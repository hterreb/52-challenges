import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { library } from '../../domain/library'
import { createBackup, dispatch, eraseEverything, loadDevice, loadState, newLock } from '../../store'
import { setClock } from '../../test/clock'

// The “Generating” screen shows for 1.5 seconds.
configure({ asyncUtilTimeout: 4000 })

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const SAFARI = `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`
const CHROME = `${IPHONE} CriOS/130.0 Mobile/15E148 Safari/604.1`

const agent = (value: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value)
const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const title = (name: string) => screen.findByRole('heading', { level: 1, name })

beforeEach(eraseEverything)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('reaches the first card on the fourth screen, with the choices saved', async () => {
  setClock()
  render(<App />)
  await title('Are you 18 or over?')
  await tap('Yes, I’m 18 or over')
  await title('What should we leave out?')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Alcohol' }))
  await tap('Next')
  await tap('Plan my year')
  // Only for the moment (D74).
  await screen.findByText('Generating your 52 challenges …')
  expect(screen.queryByRole('button', { name: 'Use this plan' })).toBeNull()
  // The year is filled already (D23), and one tap keeps it.
  await screen.findByText('Every week to the end of 2027 has a card. Keep them, or tap any week to change it.')
  await waitFor(() => expect(document.querySelectorAll('dialog .ch-pick')).toHaveLength(52))
  expect(document.querySelector('dialog .ch-pick small')!.textContent).toBe('Week 1 · Monday 4 January')
  screen.getByText('You can change everything later.')
  await tap('Use this plan')
  // On a Monday the first card starts at once.
  await title('Monday')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  const { settings, runs, plan } = await loadState()
  expect(runs).toHaveLength(1)
  expect(plan).toHaveLength(52)
  expect(settings).toMatchObject({ adult: true, hiddenTopics: ['alcohol'], startOn: '2027-01-04' })
  expect(settings.country).toBeTruthy()
})

it('says how many weeks have no card when too many topics are left out (D93)', async () => {
  setClock()
  render(<App />)
  await tap('Yes, I’m 18 or over')
  await title('What should we leave out?')
  for (const topic of screen.getAllByRole('checkbox')) fireEvent.click(topic)
  await tap('Next')
  await tap('Plan my year')
  const left = library.filter((c) => !c.topics.length).length
  await screen.findByText(`${52 - left} weeks of 2027 have no card`, undefined, { timeout: 3000 })
  expect(screen.queryByText(/^Every week to the end/)).toBeNull()
  await waitFor(() => expect(document.querySelectorAll('dialog .ch-pick')).toHaveLength(left))
})

it('starts in the language of the phone, and the first screen can change it (D79)', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE', 'en'])
  render(<App />)
  await title('Bist du 18 oder älter?')
  expect(document.documentElement.lang).toBe('de')
  fireEvent.click(screen.getByRole('radio', { name: 'English' }))
  await title('Are you 18 or over?')
  expect((await loadDevice()).language).toBe('en')
})

it('saves nothing for someone under 18', async () => {
  render(<App />)
  await tap('No, I’m under 18')
  await title('Thank you for looking')
  expect(screen.queryByRole('button')).toBeNull()
  const state = await loadState()
  expect(state.settings.updatedAt).toBe(0)
  expect(state.boons).toEqual([])
  expect(await loadDevice()).not.toHaveProperty('installSkipped')
})

it.each([['an iPhone', SAFARI, 'Add it to your phone?'], ['any other browser', '', 'Are you 18 or over?']])(
  'shows the Impressum on the first screen of %s, before there is a menu (D66, D91)',
  async (_, browser, first) => {
    vi.stubEnv('VITE_IMPRINT', 'Anna Example\nExample Street 1')
    agent(browser)
    render(<App />)
    await title(first)
    screen.getByText('Legal notice (Impressum)')
    screen.getByText('Anna Example')
    vi.unstubAllEnvs()
  },
)

it('starts the first week on the next Monday (D22)', async () => {
  // A Thursday.
  setClock('2027-01-07')
  render(<App />)
  await tap('Yes, I’m 18 or over')
  await tap('Next')
  await tap('Plan my year')
  // The card is planned already: a tap on its week changes it.
  await tap(/Week 2 · Monday 11 January/)
  await screen.findByRole('button', { name: 'Swap for another card' })
  await tap('Done')
  await tap('Use this plan')
  // The week waits for its day.
  await title('Starts Monday')
  expect((await loadState()).settings.startOn).toBe('2027-01-11')
  expect(screen.getByText(/first card starts on Monday 11 January.*nothing to do/)).toBeTruthy()
})

it('says so when set-up cannot be saved', async () => {
  render(<App />)
  await tap('Yes, I’m 18 or over')
  const { db } = await import('../../store/db')
  vi.spyOn(db, 'transaction').mockRejectedValue(new Error('no'))
  await tap('Next')
  await tap('Plan my year')
  expect((await screen.findByRole('alert')).textContent).toBe('That didn’t save. Please try again.')
})

it('offers iPhone Safari to install, says the data is not shared, and remembers “carry on”', async () => {
  agent(SAFARI)
  const first = render(<App />)
  await title('Add it to your phone?')
  expect(screen.getByText(/works fully here in Safari/)).toBeTruthy()
  expect(screen.getByText(/starts empty, because the two don’t share data/)).toBeTruthy()
  expect(screen.getByText('Tap Share')).toBeTruthy()
  await tap('Carry on in Safari')
  await title('Are you 18 or over?')
  await waitFor(async () => expect((await loadDevice()).installSkipped).toBe(true))
  first.unmount()
  render(<App />)
  await title('Are you 18 or over?')
})

it('tells other iPhone browsers to open the page in Safari', async () => {
  agent(CHROME)
  render(<App />)
  await title('Add it to your phone?')
  expect(screen.getByText(/open this page in Safari/)).toBeTruthy()
})

it('does not ask to install once set up', async () => {
  setClock()
  agent(SAFARI)
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  render(<App />)
  await title('Monday')
})

it('shows an Install button when the browser offers it', async () => {
  const prompt = vi.fn(async () => {})
  render(<App />)
  await title('Are you 18 or over?')
  expect(screen.queryByRole('button', { name: 'Install the app' })).toBeNull()
  const offer = Object.assign(new Event('beforeinstallprompt'), { prompt, userChoice: Promise.resolve({ outcome: 'dismissed' }) })
  window.dispatchEvent(offer)
  await tap('Install the app')
  expect(prompt).toHaveBeenCalled()
})

it('loads a backup on a new phone, instead of the rest of set-up', async () => {
  setClock()
  await dispatch({ type: 'completeSetup', hiddenTopics: ['money'], country: 'GB' })
  const { blob, filename } = await createBackup(await newLock('four small words'))
  await eraseEverything()
  render(<App />)
  await tap('Yes, I’m 18 or over')
  fireEvent.change(await screen.findByLabelText('Backup file'), { target: { files: [new File([blob], filename)] } })
  fireEvent.change(await screen.findByLabelText('Its password'), { target: { value: 'four small words' } })
  await tap('Open the file')
  await tap('Replace with this backup')
  await title('Monday')
  expect((await loadState()).settings.hiddenTopics).toEqual(['money'])
})

it('offers the backup on the first screen of the installed app (D42)', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('standalone'), addEventListener() {}, removeEventListener() {} }))
  render(<App />)
  await title('Are you 18 or over?')
  await screen.findByRole('button', { name: 'Load a backup' })
  vi.unstubAllGlobals()
})

it('can swap or choose the first card when set up on its Monday, but not move or hide it (D23)', async () => {
  setClock()
  render(<App />)
  await tap('Yes, I’m 18 or over')
  await tap('Next')
  await tap('Plan my year')
  await tap(/Week 1 · Monday 4 January/)
  await screen.findByRole('button', { name: 'Swap for another card' })
  screen.getByRole('button', { name: 'Choose a card' })
  expect(screen.queryByRole('button', { name: 'Move to another week' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Hide this card for good' })).toBeNull()
})

it('asks about reminders and error reports, both off, and does not offer reminders a second time (D76)', async () => {
  setClock()
  vi.stubEnv('VITE_SENTRY_DSN', 'https://key@example.ingest.de.sentry.io/1')
  render(<App />)
  await tap('Yes, I’m 18 or over')
  await tap('Next')
  await title('Before your first card')
  const remind = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Remind me' })
  // jsdom has no push, like an iPhone before the app is installed.
  expect([remind.checked, remind.disabled]).toEqual([false, true])
  const reports = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Send error reports' })
  expect(reports.checked).toBe(false)
  fireEvent.click(reports)
  await waitFor(async () => expect((await loadDevice()).errorReports).toBe(true))
  await tap('Read the privacy text')
  await screen.findByRole('dialog', { name: 'Privacy' })
  vi.unstubAllEnvs()
})
