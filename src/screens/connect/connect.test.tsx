import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RemindersSheet, SyncSheet, UsageSheet } from '.'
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
const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status })

describe('sync sheet', () => {
  it('needs an unticked consent that names faith and health', async () => {
    const user = userEvent.setup()
    show(<SyncSheet />)
    const consent = screen.getByRole<HTMLInputElement>('checkbox')
    expect(consent.checked).toBe(false)
    expect(screen.getByText(/religious faith and my health/)).toBeTruthy()
    const on = screen.getByRole<HTMLButtonElement>('button', { name: 'Turn on sync' })
    expect(on.disabled).toBe(true)
    expect(fetched).not.toHaveBeenCalled()

    fetched.mockImplementation(async () => answer(503, { error: 'sync_off' }))
    await user.click(consent)
    await user.click(on)
    expect((await screen.findByRole('alert')).textContent).toContain('sync switched off')
    expect((await loadDevice()).sync).toBeUndefined()
  })

  it('turns on, shows the code on request, and deletes after asking', async () => {
    const user = userEvent.setup()
    fetched.mockImplementation(async (_path, init) =>
      init.method === 'GET' ? answer(404, { error: 'not_found' }) : answer(200, { version: 1, ok: true }),
    )
    show(<SyncSheet />)
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Turn on sync' }))
    await screen.findByText('Sync is on.', { selector: '.ui-toast p' })
    await user.click(screen.getByRole('button', { name: 'Show my code' }))
    const { code } = (await loadDevice()).sync!
    expect(screen.getByLabelText('Your code').textContent).toBe(code.replaceAll('-', ''))
    await user.click(screen.getByRole('button', { name: 'Delete from the server' }))
    expect(fetched.mock.calls.map((c) => c[1].method)).not.toContain('DELETE')
    await user.click(screen.getByRole('button', { name: 'Yes, delete it' }))
    await screen.findByRole('button', { name: 'Turn on sync' })
    expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(false)
    expect((await loadDevice()).sync).toBeUndefined()
  })
})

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
