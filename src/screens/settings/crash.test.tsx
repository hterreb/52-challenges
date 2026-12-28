import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { App } from '../../App'
import { dispatch, loadDevice } from '../../store'

const reportError = vi.hoisted(() => vi.fn())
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
  return { engine: { ...engine, todayView: () => ({ mode: 'running', cards: [] }) } }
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
  screen.getByText('Anyone who has the file can read it, journal entries too.')
  fireEvent.click(screen.getByRole('button', { name: 'Save a backup' }))
  await screen.findByText('Your backup file is ready.')
  expect(download).toHaveBeenCalledOnce()
  await waitFor(async () => expect((await loadDevice()).lastBackupAt).toBeDefined())
  expect(fetch).not.toHaveBeenCalled()
})
