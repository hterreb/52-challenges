import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { THEME_COLOR, THEME_COLOR_DARK } from '../../config'
import { db } from '../../store/db'
import { createBackup, dispatch, eraseEverything, loadDevice, loadState, newLock, now, saveDevice } from '../../store'
import { StorageProblemScreen, SupportSheet } from '.'
import { NavProvider } from '../../nav'
import { writeCard } from '../../test/plan'

const user = userEvent.setup()
const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
const openSettings = async () => {
  render(<App />)
  await click('Settings')
  await screen.findByRole('heading', { name: 'Backup' })
}
const load = async (content: string) =>
  user.upload(await screen.findByLabelText('Backup file'), new File([content], 'b.json', { type: 'application/json' }))
const PASSWORD = 'four small words'
const setUp = () => dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })

beforeEach(async () => {
  await eraseEverything()
  await setUp()
})

it('saves topics, evening time, country and theme', async () => {
  await openSettings()
  await user.click(screen.getByRole('checkbox', { name: 'Alcohol' }))
  fireEvent.change(screen.getByLabelText('Evening starts at'), { target: { value: '19:30' } })
  await user.selectOptions(screen.getByLabelText('Country'), 'DE')
  await user.click(screen.getByRole('radio', { name: 'Dark' }))
  await waitFor(async () =>
    expect((await loadState()).settings).toMatchObject({ hiddenTopics: ['alcohol'], eveningTime: '19:30', country: 'DE' }),
  )
  await waitFor(async () => expect((await loadDevice()).theme).toBe('dark'))
})

it('changes the language at once, and keeps it (D79)', async () => {
  await openSettings()
  await user.click(screen.getByRole('radio', { name: 'Deutsch' }))
  await screen.findByRole('heading', { name: 'Themen' })
  expect(document.documentElement.lang).toBe('de')
  expect((await loadDevice()).language).toBe('de')
  // The name of a language is the same in both, so that everyone finds the way back.
  await user.click(screen.getByRole('radio', { name: 'English' }))
  await screen.findByRole('heading', { name: 'Topics' })
  expect(document.documentElement.lang).toBe('en')
})

it('offers the backup to Google Drive, off, only in a build that has a Google client (D87)', async () => {
  await openSettings()
  expect(screen.queryByRole('button', { name: /Google Drive/ })).toBeNull()
  cleanup()
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'our-id')
  await openSettings()
  const row = screen.getByRole('button', { name: /Google Drive backup/ })
  expect(row.textContent).toBe('Google Drive backupOff')
  // “On” would say that all is well.
  for (const [problem, text] of [['unreachable', 'On'], ['ended', 'Please check'], ['full', 'Please check'], ['other', 'Please check']] as const) {
    await saveDevice({ drive: { consentAt: 1, permission: 'lasting', problem } })
    await waitFor(() => expect(row.textContent).toBe(`Google Drive backup${text}`))
  }
  await click('Erase everything')
  await click('Continue')
  screen.getByText(/The one in your Google Drive stays too/)
  await click('Privacy')
  await screen.findByRole('heading', { name: 'Backup to Google Drive, only if you turn it on' })
  vi.unstubAllEnvs()
})

it('shows the Impressum from the build in Settings, not beside the menu, and nothing without one (D66, D90)', async () => {
  vi.stubEnv('VITE_IMPRINT', '')
  const { unmount } = render(<App />)
  await click('Settings')
  await screen.findByRole('heading', { name: 'About' })
  expect(screen.queryByText('Legal notice (Impressum)')).toBeNull()
  unmount()

  vi.stubEnv('VITE_IMPRINT', 'Anna Example\r\nExample Street 1\n12345 Example Town\nhello@example.com\n')
  await openSettings()
  expect(screen.getAllByText('Legal notice (Impressum)')).toHaveLength(1)
  for (const address of document.querySelectorAll('.st-imprint address')) {
    expect([...address.children].map((line) => line.textContent)).toEqual([
      'Anna Example', 'Example Street 1', '12345 Example Town', 'hello@example.com',
    ])
    expect(address.querySelector('a')!.getAttribute('href')).toBe('mailto:hello@example.com')
  }
  expect(screen.getAllByText('All apps by chaser studios')[0]!.getAttribute('href')).toBe('https://chaser.page/imprint/#en')
  for (const tab of ['Today', 'Cards', 'Year']) {
    await click(tab)
    expect(screen.queryByText('Legal notice (Impressum)')).toBeNull()
  }
  vi.unstubAllEnvs()
})

it('erases only after asking twice', async () => {
  await openSettings()
  await click('Erase everything')
  await click('Continue')
  expect((await loadState()).settings.adult).toBe(true)
  await click('Erase for good')
  await waitFor(async () => expect((await loadState()).settings.adult).toBe(false))
})

it('erases without a connection, and says that the server entry disappears by itself', async () => {
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('offline')))
  await saveDevice({ reminders: { on: true, asked: true, showNames: false, server: { id: 'x', secret: 'y', sent: '', at: 0 } } })
  await openSettings()
  await click('Erase everything')
  await click('Continue')
  await click('Erase for good')
  await screen.findByText(/deleted by itself/)
  expect((await loadState()).settings.adult).toBe(false)
  expect((await loadDevice()).reminders.on).toBe(false)
  vi.unstubAllGlobals()
})

it('erasing leaves nothing behind: stored records, screen memory, push, badge and reminders on show', async () => {
  localStorage.setItem('today:timer:x', '{"elapsed":1}')
  localStorage.setItem('today:closed', '["x"]')
  await saveDevice({ lastBackupAt: 1 })
  const unsubscribe = vi.fn(async () => true)
  const close = vi.fn()
  const registration = {
    pushManager: { getSubscription: async () => ({ endpoint: 'e', unsubscribe }) },
    getNotifications: async () => [{ close }],
  }
  const clearAppBadge = vi.fn(async () => {})
  Object.assign(navigator, {
    clearAppBadge,
    serviceWorker: Object.assign(new EventTarget(), { getRegistration: async () => registration, ready: registration }),
  })
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', class {})
  await openSettings()
  clearAppBadge.mockClear()
  await click('Erase everything')
  await click('Continue')
  await click('Erase for good')
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(unsubscribe).toHaveBeenCalled()
  expect(clearAppBadge).toHaveBeenCalled()
  expect(localStorage.length).toBe(0)
  for (const table of db.tables) expect(await table.count(), table.name).toBe(0)
  delete (navigator as { serviceWorker?: unknown }).serviceWorker
  delete (navigator as { clearAppBadge?: unknown }).clearAppBadge
  vi.unstubAllGlobals()
})

it('says next to saving that a forgotten password cannot be replaced (D84)', async () => {
  await openSettings()
  screen.getByText('The file is locked with your backup password. If you forget it, nobody can open the file.')
})

it.each([
  [true, /^This phone protects the app’s data/],
  [false, /^This phone may clear the app’s data/],
])('says whether the phone protects the data (%s)', async (persisted, sentence) => {
  const persist = vi.fn(async () => false)
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: async () => persisted, persist } })
  await openSettings()
  await screen.findByText(sentence)
  // A tab is not asked: some browsers would put a question to the person.
  expect(persist).not.toHaveBeenCalled()
  delete (navigator as { storage?: unknown }).storage
})

it('asks for protection in the installed app', async () => {
  const persist = vi.fn(async () => true)
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: async () => false, persist } })
  Object.assign(navigator, { standalone: true })
  await openSettings()
  await screen.findByText(/^This phone protects the app’s data/)
  expect(persist).toHaveBeenCalled()
  delete (navigator as { storage?: unknown }).storage
  delete (navigator as { standalone?: unknown }).standalone
})

it('offers to move to the installed app only in an iPhone browser tab', async () => {
  const first = render(<App />)
  await click('Year')
  await click('Settings')
  await screen.findByRole('heading', { name: 'Backup' })
  expect(screen.queryByRole('heading', { name: 'Move to your Home Screen' })).toBeNull()
  first.unmount()

  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  )
  await openSettings()
  await screen.findByRole('heading', { name: 'Move to your Home Screen' })
  screen.getByText(/starts empty/)
  screen.getByText(/Used the app before\?/)
  vi.restoreAllMocks()
})

it('a tap on a reminder shows Today, even from another tab with a sheet open', async () => {
  const worker = Object.assign(new EventTarget(), { getRegistration: async () => undefined })
  Object.assign(navigator, { serviceWorker: worker })
  await openSettings()
  worker.dispatchEvent(new MessageEvent('message', { data: { type: 'OPEN_TODAY' } }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('button', { name: 'Today' }).getAttribute('aria-current')).toBeTruthy()
  delete (navigator as { serviceWorker?: unknown }).serviceWorker
})

it('a tap on a reminder closes no sheet that holds typed text', async () => {
  const worker = Object.assign(new EventTarget(), { getRegistration: async () => undefined })
  Object.assign(navigator, { serviceWorker: worker })
  render(<App />)
  await click('Cards')
  await click(/Write your own/)
  const field = await screen.findByLabelText<HTMLInputElement>('What will you do, or go without?')
  const tapped = () => act(async () => {
    worker.dispatchEvent(new MessageEvent('message', { data: { type: 'OPEN_TODAY' } }))
    await new Promise((done) => setTimeout(done, 50))
  })
  await userEvent.type(field, 'Sketch')
  await tapped()
  expect(field.isConnected).toBe(true)
  expect(field.value).toBe('Sketch')
  await userEvent.clear(field)
  await tapped()
  expect(screen.queryByRole('dialog')).toBeNull()
  delete (navigator as { serviceWorker?: unknown }).serviceWorker
})

it('keeps the browser bar in the colour of a forced theme', async () => {
  document.head.insertAdjacentHTML(
    'beforeend',
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content=""><meta name="theme-color" media="(prefers-color-scheme: dark)" content="">',
  )
  const colours = () => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content'))
  await saveDevice({ theme: 'dark' })
  render(<App />)
  await waitFor(() => expect(colours()).toEqual([THEME_COLOR_DARK, THEME_COLOR_DARK]))
  await saveDevice({ theme: 'system' })
  await waitFor(() => expect(colours()).toEqual([THEME_COLOR, THEME_COLOR_DARK]))
})

it('keeps the data when the person changes their mind', async () => {
  await openSettings()
  await click('Erase everything')
  await click('Continue')
  await click('Keep my data')
  screen.getByRole('button', { name: 'Erase everything' })
  expect((await loadState()).settings.adult).toBe(true)
})

it('shows what a file holds before anything is replaced', async () => {
  await writeCard('Guitar')
  const text = await (await createBackup(await newLock(PASSWORD))).blob.text()
  await writeCard('Piano')
  await openSettings()

  await load(text)
  // The file is locked (D84). A wrong password changes nothing, and can be corrected.
  await user.type(await screen.findByLabelText('Its password'), 'something else')
  await click('Open the file')
  expect((await screen.findByRole('alert')).textContent).toBe('That password doesn’t open this file. What’s on your phone hasn’t changed.')
  await user.clear(screen.getByLabelText('Its password'))
  await user.type(screen.getByLabelText('Its password'), PASSWORD)
  await click('Open the file')
  const notice = await screen.findByRole('region', { name: 'Replace what’s on this phone?' })
  expect(notice.textContent).toContain('1 card of your own')
  expect((await loadState()).own).toHaveLength(2)

  await click('Replace with this backup')
  await waitFor(async () => expect((await loadState()).own.map((c) => c.name)).toEqual(['Guitar']))
})

it.each([
  ['not json', /couldn’t be read/],
  ['{"hello":1}', /isn’t a backup from this app/],
  ['{"app":"fifty-two","format":99}', /newer version/],
  ['{"app":"fifty-two","format":1,"data":{}}', /comes from the preview of the app/],
  ['{"app":"fifty-two","format":2,"data":{}}', /damaged/],
])('refuses %s with a reason and changes nothing', async (content, reason) => {
  await openSettings()
  await load(content)
  expect((await screen.findByRole('alert')).textContent).toMatch(reason)
  expect((await loadState()).settings.adult).toBe(true)
})

it('downloads a backup where files cannot be shared, and notes the date', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await openSettings()
  screen.getByText('No backup yet.')
  await click('Save a backup')
  // The first time it asks for a password, twice (D84).
  const [first, again] = [await screen.findByLabelText('Password'), screen.getByLabelText('The same password again')]
  await user.type(first, 'too short')
  await click('Use this password')
  screen.getByText('Use at least 10 characters.')
  await user.type(first, ' no more')
  await user.type(again, 'too short no mone')
  await click('Use this password')
  screen.getByText('The two passwords aren’t the same.')
  expect((await loadDevice()).backupLock).toBeUndefined()
  await user.clear(again)
  await user.type(again, 'too short no more')
  await click('Use this password')
  await screen.findByText('Your password is set. Now save your backup.')
  expect(clicked).not.toHaveBeenCalled()
  // The password itself is not kept.
  expect(JSON.stringify(await loadDevice())).not.toContain('too short')
  await click('Save a backup')
  await screen.findByText(/^Last backup: /)
  expect(clicked).toHaveBeenCalledOnce()
  expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toMatch(/\.52b$/)
  clicked.mockRestore()
})

it('shares the file as .52b, or with .txt behind it where the browser shares only endings it knows (D84)', async () => {
  const share = vi.fn(async (_: { files: File[] }) => {})
  Object.assign(navigator, { canShare: () => true, share })
  await saveDevice({ backupLock: await newLock(PASSWORD) })
  await openSettings()
  await click('Save a backup')
  await screen.findByText(/file is ready/)
  Object.assign(navigator, { userAgentData: {} })
  await click('Save a backup')
  await waitFor(() => expect(share).toHaveBeenCalledTimes(2))
  expect(share.mock.calls.map(([{ files }]) => files[0]!.name.replace(/\d{4}-\d\d-\d\d/, 'day'))).toEqual(['52-chaser-backup-day.52b', '52-chaser-backup-day.52b.txt'])
  for (const name of ['canShare', 'share', 'userAgentData']) delete (navigator as unknown as Record<string, unknown>)[name]
})

it('keeps the old date when the share sheet is closed', async () => {
  const share = vi.fn(() => Promise.reject(new DOMException('closed', 'AbortError')))
  Object.assign(navigator, { canShare: () => true, share })
  await saveDevice({ backupLock: await newLock(PASSWORD) })
  await openSettings()
  await click('Save a backup')
  await waitFor(() => expect(share).toHaveBeenCalled())
  await waitFor(async () => expect((await loadDevice()).lastBackupAt).toBeUndefined())
  expect(screen.queryByText(/file is ready/)).toBeNull()
  delete (navigator as { canShare?: unknown }).canShare
  delete (navigator as { share?: unknown }).share
})

it('hints quietly once the last backup is more than 30 days old', async () => {
  await saveDevice({ lastBackupAt: now().getTime() - 31 * 86_400_000 })
  await openSettings()
  await screen.findByText(/more than 30 days/)
})

it('does not hint about a recent backup', async () => {
  await saveDevice({ lastBackupAt: now().getTime() - 29 * 86_400_000 })
  await openSettings()
  await screen.findByText(/^Last backup: /)
  expect(screen.queryByText(/more than 30 days/)).toBeNull()
})

it('shows the contacts and emergency number of the chosen country, and general advice where there are none', async () => {
  const { unmount } = render(
    <NavProvider>
      <SupportSheet />
    </NavProvider>,
  )
  expect((await screen.findByRole('link', { name: '999' })).getAttribute('href')).toBe('tel:999')
  screen.getByRole('link', { name: '0300 123 1110' })
  unmount()

  await dispatch({ type: 'updateSettings', patch: { country: 'other' } })
  render(
    <NavProvider>
      <SupportSheet />
    </NavProvider>,
  )
  await screen.findByText(/^In an emergency, call your local emergency number\.$/)
  expect(screen.getAllByText(/^Talk to a doctor\./)).toHaveLength(3)
})

it('has a clear screen for full and for blocked storage', () => {
  const { rerender } = render(<StorageProblemScreen problem="full" />)
  screen.getByText(/no room left/)
  screen.getByRole('button', { name: 'Save a backup' })
  rerender(<StorageProblemScreen problem="blocked" />)
  screen.getByText(/private window/)
  screen.getByRole('button', { name: 'Try again' })
})

it('keeps no people, no outings and no copy on a server: Settings offers none, and the privacy text says why (D90)', async () => {
  await openSettings()
  for (const name of [/^Reminders/, /^Usage counts/, /^Support/]) screen.getByRole('button', { name })
  for (const name of [/^People/, /^Outings/, /sync/i]) expect(screen.queryByRole('button', { name })).toBeNull()
  await click('Privacy')
  await screen.findByText(/This app never sees your contacts/)
  expect(screen.queryByText(/sync/i)).toBeNull()
})
