import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { createBackup, dispatch, eraseEverything, loadDevice, loadState, now, saveDevice } from '../../store'
import { StorageProblemScreen, SupportSheet } from '.'
import { NavProvider } from '../../nav'

const day = (offset = 0) => {
  const d = now()
  d.setDate(d.getDate() + offset)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}
const user = userEvent.setup()
const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
const openSettings = async () => {
  render(<App />)
  await click('Year')
  await click('Settings')
  await screen.findByRole('heading', { name: 'Backup' })
}
const load = async (content: string) =>
  user.upload(await screen.findByLabelText('Backup file'), new File([content], 'b.json', { type: 'application/json' }))
const setUp = () => dispatch({ type: 'completeSetup', hiddenTopics: [], startOn: day(), country: 'GB' })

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

it('keeps the data when the person changes their mind', async () => {
  await openSettings()
  await click('Erase everything')
  await click('Continue')
  await click('Keep my data')
  screen.getByRole('button', { name: 'Erase everything' })
  expect((await loadState()).settings.adult).toBe(true)
})

it('shows what a file holds before anything is replaced', async () => {
  await dispatch({ type: 'savePerson', person: { name: 'Sam', kind: 'friend' } })
  const text = await (await createBackup()).blob.text()
  await dispatch({ type: 'savePerson', person: { name: 'Alex', kind: 'friend' } })
  await openSettings()

  await load(text)
  const notice = await screen.findByRole('region', { name: 'Replace what’s on this phone?' })
  expect(notice.textContent).toContain('1 person')
  expect((await loadState()).people).toHaveLength(2)

  await click('Replace with this backup')
  await waitFor(async () => expect((await loadState()).people.map((p) => p.name)).toEqual(['Sam']))
})

it.each([
  ['not json', /couldn’t be read/],
  ['{"hello":1}', /isn’t a backup from this app/],
  ['{"app":"fifty-two","format":99}', /newer version/],
  ['{"app":"fifty-two","format":1,"data":{}}', /damaged/],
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
  await screen.findByText(/^Last backup: /)
  expect(clicked).toHaveBeenCalledOnce()
  clicked.mockRestore()
})

it('keeps the old date when the share sheet is closed', async () => {
  const share = vi.fn(() => Promise.reject(new DOMException('closed', 'AbortError')))
  Object.assign(navigator, { canShare: () => true, share })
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

it('offers reminders and usage counts, but nothing that waits for the second release', async () => {
  await openSettings()
  expect(screen.getByRole('button', { name: /^Reminders/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: /^Usage counts/ })).toBeTruthy()
  for (const name of [/^People/, /^Outings/, /^Private sync/]) expect(screen.queryByRole('button', { name })).toBeNull()
})
