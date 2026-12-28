import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { localDate } from '../domain/engine/dates'
import { NavProvider, useNav } from '../nav'
import { dispatch, eraseEverything, loadDevice, loadState, now, saveDevice } from '../store'
import { setClock } from '../test/clock'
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
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  await dispatch({ type: 'takeCard', challengeId: 'lib:walk', level: 'standard', cue: { text: 'x', time: '08:00' } })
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

  it('counts saved commands once the person agrees, and copes with a site that has no server', async () => {
    await saveDevice({ usageConsent: true })
    stop = startNet()
    await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
    await dispatch({ type: 'hideChallenge', challengeId: 'lib:walk' })
    await waitFor(async () => expect((await loadDevice()).usage?.queue).toEqual({ 'hidden:lib:walk': 1 }))
    expect(fetched).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(fetched).toHaveBeenCalledTimes(1))
    await settle()
    expect(fetched).toHaveBeenCalledTimes(1)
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
