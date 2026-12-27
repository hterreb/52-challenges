import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { App } from '../../App'
import { localDate } from '../../domain/engine/dates'
import { dispatch, loadDevice, now } from '../../store'

vi.mock('../today', () => ({
  TodayScreen: () => {
    throw new Error('boom')
  },
  KeptChecks: () => null,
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
  await dispatch({ type: 'completeSetup', hiddenTopics: [], startOn: localDate(now()), country: 'GB' })
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Something went wrong' })
  screen.getByRole('button', { name: 'Reload' })
  screen.getByText('Anyone who has a backup file can read it.')
  fireEvent.click(screen.getByRole('button', { name: 'Save a backup' }))
  await screen.findByText('Your backup file is ready.')
  expect(download).toHaveBeenCalledOnce()
  await waitFor(async () => expect((await loadDevice()).lastBackupAt).toBeDefined())
  expect(fetch).not.toHaveBeenCalled()
})
