import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RemindersSheet, UsageSheet } from '.'
import { NavProvider } from '../../nav'
import { eraseEverything, loadDevice, loadState } from '../../store'
import { setClock } from '../../test/clock'
import { setUpOnSunday, startCard } from '../../test/plan'

const push = vi.hoisted(() => ({ support: 'supported' }))
vi.mock('../../pwa', async (original) => ({
  ...(await original<typeof import('../../pwa')>()),
  pushSupport: () => push.support,
  currentSubscription: async () => null,
}))

const fetched = vi.fn()
beforeEach(async () => {
  setClock()
  await eraseEverything()
  push.support = 'supported'
  fetched.mockReset()
  vi.stubGlobal('fetch', fetched)
})
afterEach(() => vi.useRealTimers())

const show = (sheet: React.ReactNode) => render(<NavProvider>{sheet}</NavProvider>)

describe('usage sheet', () => {
  it('is off until agreed, lists what is counted, and can be stopped', async () => {
    const user = userEvent.setup()
    show(<UsageSheet />)
    expect(await screen.findByText(/Counts are off/)).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    await user.click(screen.getByRole('button', { name: 'Share these counts' }))
    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }))
    await waitFor(async () => expect((await loadDevice()).usageConsent).toBe(false))
    expect(fetched).not.toHaveBeenCalled()
  })
})

describe('reminders sheet', () => {
  const running = async () => {
    await setUpOnSunday()
    await startCard('lib:walk')
  }

  it('offers with one line on why, and no is final', async () => {
    const user = userEvent.setup()
    show(<RemindersSheet offer />)
    expect(await screen.findByText(/helps the habit/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'No, thanks' }))
    expect((await loadDevice()).reminders.on).toBe(false)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('sets a card’s time, and keeps the name off the lock screen unless asked', async () => {
    const user = userEvent.setup()
    await running()
    show(<RemindersSheet />)
    const time = await screen.findByLabelText('Time for Go for a walk')
    fireEvent.change(time, { target: { value: '07:30' } })
    await waitFor(async () => expect((await loadState()).runs[0].cue).toEqual({ text: 'At 07:30', time: '07:30' }))

    const name = screen.getByRole<HTMLInputElement>('checkbox', { name: /challenge name/ })
    expect(name.checked).toBe(false)
    expect(screen.getByText(/Anyone who sees your phone/)).toBeTruthy()
    await user.click(name)
    await waitFor(async () => expect((await loadDevice()).reminders.showNames).toBe(true))
  })

  it.each([
    ['needsInstall', /installed app starts empty, so take your data along with a backup file/],
    ['denied', /blocked/],
    ['unsupported', /can’t show reminders/],
  ])('says plainly why they cannot work: %s', async (support, text) => {
    push.support = support
    show(<RemindersSheet />)
    expect(await screen.findByText(text)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Turn reminders on' })).toBeNull()
  })
})
