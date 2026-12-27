// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, localDate } from '../domain/engine/dates'
import { dispatch, eraseEverything, loadDevice, loadState, now } from '../store'
import { fakeServer } from '../test/server'
import { reminderTimes, setShowNames, syncReminders, takeOffer, turnRemindersOff, turnRemindersOn } from './reminders'

/** The browser’s side of push. */
const push = vi.hoisted(() => ({
  support: 'supported',
  permission: 'granted',
  endpoint: undefined as string | undefined,
  made: 0,
}))
vi.mock('../pwa', () => ({
  pushSupport: () => push.support,
  currentSubscription: async () => (push.endpoint ? { endpoint: push.endpoint } : null),
  subscribePush: async () => {
    push.endpoint = `https://fcm.googleapis.com/fcm/send/${++push.made}`
    return { ok: true, subscription: { endpoint: push.endpoint } }
  },
  unsubscribePush: async () => void (push.endpoint = undefined),
}))

const VAPID = { VAPID_PUBLIC_KEY: 'public', VAPID_PRIVATE_KEY: 'private', VAPID_SUBJECT: 'mailto:test@example.com' }
let server: Awaited<ReturnType<typeof fakeServer>>
beforeAll(async () => {
  server = await fakeServer()
})
afterAll(() => server.stop())
beforeEach(async () => {
  Object.assign(server.env, VAPID)
  server.online = true
  await server.DB.prepare('DELETE FROM reminders').run()
  await eraseEverything()
  Object.assign(push, { support: 'supported', permission: 'granted', endpoint: undefined })
  vi.stubGlobal('Notification', {
    get permission() {
      return push.permission
    },
    requestPermission: async () => push.permission,
  })
  server.seen.length = 0
})

const rows = async () =>
  (await server.DB.prepare('SELECT endpoint, times, time_zone FROM reminders').all()).results as {
    endpoint: string
    times: string
    time_zone: string
  }[]
const reminders = async () => (await loadDevice()).reminders

async function running(time = '08:00') {
  await dispatch({ type: 'completeSetup', hiddenTopics: [], startOn: localDate(now()), country: 'GB' })
  await dispatch({ type: 'takeCard', challengeId: 'lib:walk', level: 'standard', cue: { text: 'After breakfast', time } })
  return (await loadState()).runs[0].id
}

describe('reminders', () => {
  it('sends nothing until they are turned on', async () => {
    await running()
    await syncReminders()
    expect(await takeOffer()).toBe(true)
    await syncReminders()
    expect(server.seen).toEqual([])
  })

  it('offers once, and not where they cannot work yet', async () => {
    push.support = 'needsInstall'
    expect(await takeOffer()).toBe(false)
    expect((await reminders()).asked).toBe(false)
    push.support = 'supported'
    expect(await takeOffer()).toBe(true)
    expect(await takeOffer()).toBe(false)
  })

  it('registers the times and time zone and nothing else, and follows a changed cue', async () => {
    const runId = await running()
    expect(await turnRemindersOn()).toBe('ok')
    expect(await rows()).toEqual([
      { endpoint: push.endpoint, times: '["08:00"]', time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    ])
    expect(JSON.stringify(server.seen)).not.toMatch(/walk|breakfast/i)

    server.seen.length = 0
    await setShowNames(true)
    await syncReminders()
    expect(server.seen).toEqual([])

    await dispatch({ type: 'changeCue', runId, cue: { text: 'After lunch', time: '13:00' } })
    await syncReminders()
    expect(server.seen.map((s) => s.method)).toEqual(['PUT'])
    expect((await rows())[0].times).toBe('["13:00"]')
  })

  it('stops for a pause and starts again after it', async () => {
    await running()
    await turnRemindersOn()
    await dispatch({ type: 'startPause', kind: 'health', from: localDate(now()) })
    await syncReminders()
    expect(await rows()).toEqual([])
    await dispatch({ type: 'endPause' })
    await syncReminders()
    expect(await rows()).toHaveLength(1)
  })

  it('merges equal times and leaves finished cards and pauses out', async () => {
    await running()
    const state = await loadState()
    const run = state.runs[0]
    const at = (id: string, time: string, extra = {}) => ({ ...run, id, cue: { text: 'x', time }, ...extra })
    state.runs = [at('a', '20:00'), at('b', '08:00'), at('c', '20:00'), at('d', '09:00', { state: 'finished' as const })]
    const today = localDate(now())
    expect(reminderTimes(state, today)).toEqual(['08:00', '20:00'])
    state.pauses = [{ id: 'p', updatedAt: 1, kind: 'holiday', from: today, backOn: addDays(today, 7) }]
    expect(reminderTimes(state, today)).toEqual([])
    expect(reminderTimes(state, addDays(today, 7))).toEqual(['08:00', '20:00'])
  })

  it('repairs a lost subscription', async () => {
    await running()
    await turnRemindersOn()
    const before = push.endpoint
    push.endpoint = undefined
    await syncReminders()
    expect(push.endpoint).not.toBe(before)
    expect((await rows()).map((r) => r.endpoint)).toEqual([push.endpoint])
  })

  it('registers again when the server has forgotten the entry', async () => {
    const runId = await running()
    await turnRemindersOn()
    await server.DB.prepare('DELETE FROM reminders').run()
    await dispatch({ type: 'changeCue', runId, cue: { text: 'x', time: '09:00' } })
    await syncReminders()
    expect(await rows()).toHaveLength(1)
  })

  it('removes the entry when turned off, also if that happens offline', async () => {
    await running()
    await turnRemindersOn()
    server.online = false
    await turnRemindersOff()
    expect(push.endpoint).toBeUndefined()
    expect(await rows()).toHaveLength(1)
    server.online = true
    await syncReminders()
    expect(await rows()).toEqual([])
    expect((await reminders()).server).toBeUndefined()
  })

  it('sends a change made offline when the app is next online', async () => {
    await running()
    server.online = false
    await turnRemindersOn()
    expect((await reminders()).problem).toBe('unreachable')
    server.online = true
    await syncReminders()
    expect(await rows()).toHaveLength(1)
    expect((await reminders()).problem).toBeUndefined()
  })

  it('says when the server is not set up', async () => {
    await running()
    delete server.env.VAPID_PRIVATE_KEY
    await turnRemindersOn()
    expect((await reminders()).problem).toBe('notSetUp')
    expect(await rows()).toEqual([])
  })

  it('does nothing when the browser blocks them', async () => {
    push.permission = 'denied'
    await running()
    expect(await turnRemindersOn()).toBe('denied')
    expect((await reminders()).on).toBe(false)
    expect(server.seen).toEqual([])
  })
})
