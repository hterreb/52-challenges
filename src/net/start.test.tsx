import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { localDate } from '../domain/engine/dates'
import { NavProvider, useNav } from '../nav'
import { dispatch, eraseEverything, loadDevice, loadState, now } from '../store'
import { setClock } from '../test/clock'
import { setUpOnSunday, startCard } from '../test/plan'
import { startNet, useAskForReminders } from '.'

vi.mock('../pwa', async (original) => ({
  ...(await original<typeof import('../pwa')>()),
  pushSupport: () => 'supported',
  currentSubscription: async () => null,
}))

const fetched = vi.fn(async () => new Response('<!doctype html>', { status: 200 }))
let stop: (() => void) | undefined
beforeEach(async () => {
  setClock()
  await eraseEverything()
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
})
afterEach(() => {
  stop?.()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const settle = () => new Promise((resolve) => setTimeout(resolve, 100))
const use = async () => {
  await setUpOnSunday()
  await startCard('lib:walk', { cue: { text: 'x', time: '08:00' } })
  await dispatch({ type: 'checkIn', runId: (await loadState()).runs[0].id, date: localDate(now()) })
}

describe('startNet', () => {
  it('makes no request at all without consent', async () => {
    stop = startNet()
    await use()
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(fetched).not.toHaveBeenCalled()
  })
})

describe('the reminder offer', () => {
  let ask: () => void
  let opened: string[] = []
  function Probe() {
    ask = useAskForReminders()
    opened = useNav().sheets.map((s) => `${s.name}:${s.param}`)
    return null
  }

  it('opens once and never again', async () => {
    render(
      <NavProvider>
        <Probe />
      </NavProvider>,
    )
    await act(async () => {
      ask()
      ask()
      await settle()
    })
    expect(opened).toEqual(['reminders:offer'])
    expect((await loadDevice()).reminders).toMatchObject({ asked: true, on: false })
  })

})
