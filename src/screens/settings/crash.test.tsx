import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { dispatch, eraseEverything, loadDevice } from '../../store'
import { loadStored } from '../../store/db'

const reportError = vi.hoisted(() => vi.fn())
/** The engine cannot work with what is stored. */
const fault = vi.hoisted(() => ({ on: false }))
const reload = vi.hoisted(() => vi.fn())
vi.mock('../../pwa', async (original) => ({
  ...(await original<typeof import('../../pwa')>()),
  useUpdate: () => ({ ready: false, apply: reload }),
}))
vi.mock('../../monitoring', async (original) => ({ ...(await original<typeof import('../../monitoring')>()), reportError }))
vi.mock('../today', () => ({
  TodayScreen: () => {
    throw new Error('boom')
  },
  KeptChecks: () => null,
  ReviewEntry: () => null,
  OpenDays: () => null,
  openDays: () => [],
  RunSheet: () => null,
}))
// A card must be running, so that Today shows the screen that crashes.
vi.mock('../../domain/engine', async (original) => {
  const { engine } = await original<typeof import('../../domain/engine')>()
  const catchUp: typeof engine.catchUp = (state, at) => {
    if (fault.on) throw new TypeError('no such week')
    return engine.catchUp(state, at)
  }
  return { engine: { ...engine, catchUp, todayView: () => ({ mode: 'running', cards: [] }) } }
})

/** No password yet: it is asked for first, on this screen too (D84). */
async function saveWithPassword() {
  fireEvent.click(screen.getByRole('button', { name: 'Save a backup' }))
  for (const label of ['Password', 'The same password again']) {
    fireEvent.change(await screen.findByLabelText(label), { target: { value: 'four small words' } })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Use this password' }))
  await screen.findByText('Your password is set. Now save your backup.')
  fireEvent.click(screen.getByRole('button', { name: 'Save a backup' }))
  await screen.findByText('Your backup file is ready. Keep it somewhere safe.')
}

beforeEach(async () => {
  await eraseEverything()
  reportError.mockClear()
  fault.on = false
})

it('shows plain words instead of a white page, and can still save a backup and reload', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Something went wrong' })
  screen.getByRole('button', { name: 'Reload' })
  screen.getByText(/Your data is still on this phone\./)
  expect(reportError).toHaveBeenCalledWith(new Error('boom'))
  await saveWithPassword()
  expect(download).toHaveBeenCalledOnce()
  await waitFor(async () => expect((await loadDevice()).lastBackupAt).toBeDefined())
  expect(fetch).not.toHaveBeenCalled()
})

it('shows the same screen when the stored data itself makes the engine throw, and can save and erase it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn())
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  download.mockClear()
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  fault.on = true
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Something went wrong' })
  expect(reportError).toHaveBeenCalledWith(new TypeError('no such week'))
  await saveWithPassword()
  expect(download).toHaveBeenCalledOnce()

  fireEvent.click(screen.getByRole('button', { name: 'Erase everything' }))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect((await loadStored()).settings.adult).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Erase for good' }))
  await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  expect((await loadStored()).settings.adult).toBe(false)
})
