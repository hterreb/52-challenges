// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { engine } from '../domain/engine'
import { addDays, localDate } from '../domain/engine/dates'
import { dispatch, eraseEverything, loadDevice, loadState, now } from '../store'
import { setClock } from '../test/clock'
import { setUpOnSunday, startCard } from '../test/plan'
import { fakeServer } from '../test/server'
import { asksNextMorning, eraseWithReminders, quietUntil, reminderTimes, setShowNames, syncReminders, takeOffer, turnRemindersOff, turnRemindersOn } from './reminders'

/** The browser’s side of push. */
const push = vi.hoisted(() => ({
  support: 'supported',
  permission: 'granted',
  endpoint: undefined as string | undefined,
  made: 0,
  cleared: 0,
}))
vi.mock('../pwa', () => ({
  pushSupport: () => push.support,
  currentSubscription: async () => (push.endpoint ? { endpoint: push.endpoint } : null),
  subscribePush: async () => {
    push.endpoint = `https://fcm.googleapis.com/fcm/send/${++push.made}`
    return { ok: true, subscription: { endpoint: push.endpoint } }
  },
  unsubscribePush: async () => void (push.endpoint = undefined),
  clearShownReminders: async () => void push.cleared++,
}))

const VAPID = { VAPID_PUBLIC_KEY: 'public', VAPID_PRIVATE_KEY: 'private', VAPID_SUBJECT: 'mailto:test@example.com' }
let server: Awaited<ReturnType<typeof fakeServer>>
beforeAll(async () => {
  server = await fakeServer()
})
afterAll(() => server.stop())
afterEach(() => void vi.useRealTimers())
beforeEach(async () => {
  setClock()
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
  (await server.DB.prepare('SELECT endpoint, times, time_zone, quiet_until FROM reminders').all()).results as {
    endpoint: string
    times: string
    time_zone: string
    quiet_until: string | null
  }[]
const reminders = async () => (await loadDevice()).reminders

async function running(time = '08:00') {
  await setUpOnSunday()
  return startCard('lib:walk', { cue: { text: 'After breakfast', time } })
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
      { endpoint: push.endpoint, times: '["08:00"]', time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, quiet_until: null },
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

  it('has no entry on the server during a health pause without an end, and a new one after it', async () => {
    await running()
    await turnRemindersOn()
    const today = localDate(now())
    server.seen.length = 0
    await dispatch({ type: 'startPause', kind: 'health', from: today })
    await syncReminders()
    expect(await rows()).toEqual([])
    expect(push.endpoint).toBeDefined()

    setClock(addDays(today, 3))
    await syncReminders()
    // Nothing that was sent holds a date.
    expect(server.seen.map((s) => s.method)).toEqual(['DELETE'])
    expect(await reminders()).toMatchObject({ on: true, server: undefined, problem: undefined })

    await dispatch({ type: 'endPause' })
    await syncReminders()
    expect(await rows()).toMatchObject([{ endpoint: push.endpoint, times: '["08:00"]', quiet_until: null }])
  })

  it('removes the entry later when the pause began offline', async () => {
    await running()
    await turnRemindersOn()
    await dispatch({ type: 'startPause', kind: 'health', from: localDate(now()) })
    server.online = false
    await syncReminders()
    expect(await rows()).toHaveLength(1)
    server.online = true
    await syncReminders()
    expect(await rows()).toEqual([])
  })

  it('has no entry during a health pause that is longer than any holiday, until its end is near', async () => {
    await running()
    await turnRemindersOn()
    const today = localDate(now())
    const backOn = addDays(today, 20)
    await dispatch({ type: 'startPause', kind: 'health', from: today, backOn })
    await syncReminders()
    expect(await rows()).toEqual([])
    setClock(addDays(today, 5))
    await syncReminders()
    expect(await rows()).toEqual([])
    // From here on, the date could be that of a holiday.
    setClock(addDays(today, 6))
    await syncReminders()
    expect(await rows()).toMatchObject([{ quiet_until: backOn }])
  })

  it('asks for quiet until the day back from a holiday', async () => {
    await running()
    await turnRemindersOn()
    const today = localDate(now())
    await dispatch({ type: 'startPause', kind: 'holiday', from: today, backOn: addDays(today, 7) })
    await syncReminders()
    expect((await rows())[0].quiet_until).toBe(addDays(today, 7))
  })

  it('is quiet until tomorrow once every running card is checked in, and takes that back', async () => {
    const runId = await running()
    await turnRemindersOn()
    const today = localDate(now())
    await dispatch({ type: 'checkIn', runId, date: today })
    await syncReminders()
    expect((await rows())[0].quiet_until).toBe(addDays(today, 1))
    await dispatch({ type: 'undoCheckIn', runId, date: today })
    await syncReminders()
    expect((await rows())[0].quiet_until).toBeNull()
  })

  it('takes the quiet date back later when the phone was offline, also if only the answer was lost', async () => {
    const runId = await running()
    await turnRemindersOn()
    const today = localDate(now())
    await dispatch({ type: 'checkIn', runId, date: today })
    server.online = false
    await syncReminders()
    server.online = true
    await syncReminders()
    expect((await rows())[0].quiet_until).toBe(addDays(today, 1))

    server.online = false
    await dispatch({ type: 'undoCheckIn', runId, date: today })
    await syncReminders()
    server.online = true
    server.seen.length = 0
    await syncReminders()
    expect(server.seen.map((s) => s.method)).toEqual(['PUT'])
    expect((await rows())[0].quiet_until).toBeNull()
  })

  it('works out the quiet date from every card, pause and start', async () => {
    await running()
    const state = await loadState()
    const run = state.runs[0]
    const at = now()
    const today = localDate(at)
    const checkIn = (runId: string) => ({ id: `${runId}:${today}`, updatedAt: 1, runId, date: today })
    const pause = (id: string, from: string, backOn?: string) => ({ id, updatedAt: 1, kind: 'holiday' as const, from, backOn })

    state.runs = [run, { ...run, id: 'b' }]
    state.checkIns = [checkIn(run.id)]
    expect(quietUntil(state, at)).toBeUndefined()
    // Any check-in record makes the day done, a rest day too (D50).
    state.checkIns.push(checkIn('b'))
    expect(quietUntil(state, at)).toBe(addDays(today, 1))

    // Done today and a pause from tomorrow: quiet through the pause, and the one right after it.
    state.pauses = [pause('p2', addDays(today, 5), addDays(today, 9)), pause('p1', addDays(today, 1), addDays(today, 5))]
    expect(quietUntil(state, at)).toBe(addDays(today, 9))
    // Not done yet: today’s reminder is still wanted.
    state.checkIns = []
    expect(quietUntil(state, at)).toBeUndefined()
  })

  it('gives no date that shows a health pause, also not as part of a longer one', async () => {
    await running()
    const state = await loadState()
    const today = localDate(now())
    const quiet = (...pauses: ['health' | 'holiday', number, number?][]) => {
      state.pauses = pauses.map(([kind, from, back], i) => ({
        id: `p${i}`, updatedAt: 1, kind, from: addDays(today, from), backOn: back === undefined ? undefined : addDays(today, back),
      }))
      return quietUntil(state, now())
    }
    expect(quiet(['health', 0, 14])).toBe(addDays(today, 14))
    expect(quiet(['health', 0, 15])).toBe(false)
    expect(quiet(['health', 0])).toBe(false)
    expect(quiet(['holiday', 0, 14], ['health', 14, 16])).toBe(false)
    expect(quiet(['health', 0, 5], ['holiday', 5, 19])).toBe(false)
    // One that has not begun says nothing yet.
    expect(quiet(['health', 2])).toBeUndefined()
    // A holiday that begins tomorrow, after a day that is done.
    state.checkIns = [{ id: 'c', updatedAt: 1, runId: state.runs[0].id, date: today }]
    expect(quiet(['holiday', 1, 15])).toBe(addDays(today, 15))
    expect(quiet(['health', 1])).toBe(false)
  })

  it('takes reminders off the lock screen when names are turned off', async () => {
    push.cleared = 0
    await setShowNames(true)
    expect(push.cleared).toBe(0)
    await setShowNames(false)
    expect(push.cleared).toBe(1)
    expect((await reminders()).showNames).toBe(false)
  })

  it('waits for the planned card while none runs, with its own time and through a pause', async () => {
    await setUpOnSunday()
    const week = '2027-01-04'
    await dispatch({ type: 'planCard', week, challengeId: 'lib:walk', level: 'standard', cue: { text: 'After breakfast', time: '08:00' } })
    const state = await loadState()
    expect(reminderTimes(state, now())).toEqual(['08:00'])
    expect(quietUntil(state, now())).toBe(week)
    state.pauses = [{ id: 'p', updatedAt: 1, kind: 'holiday', from: week, backOn: '2027-01-07' }]
    expect(quietUntil(state, now())).toBe('2027-01-07')
    // Every card is hidden, so none is left to plan.
    state.settings = { ...state.settings, hiddenChallenges: engine.allChallenges(state).map((c) => c.id) }
    expect(reminderTimes(state, now())).toEqual([])
    expect(quietUntil(state, now())).toBeUndefined()
  })

  describe('the morning after a “Go without” day (D58)', () => {
    /** No sugary drinks from Monday 4 January, and what the server gets at this moment. */
    const withoutSugar = async () => {
      await setUpOnSunday()
      const runId = await startCard('lib:sugary-drinks')
      const at = (day: string, time: string) => vi.setSystemTime(new Date(`${day}T${time}`))
      const quiet = async () => quietUntil(await loadState(), now())
      const done = async (date: string) => expect(await dispatch({ type: 'checkIn', runId, date })).toMatchObject({ ok: true })
      return { at, quiet, done }
    }

    it('asks once more if the evening is still open, and not after it was checked in', async () => {
      const { at, quiet, done } = await withoutSugar()
      at('2027-01-04', '07:00')
      // The first day has nothing before it.
      expect(await quiet()).toBe('2027-01-04T08:01')
      at('2027-01-04', '21:00')
      expect(asksNextMorning(await loadState(), now())).toBe(true)
      expect(await quiet()).toBeUndefined()
      await done('2027-01-04')
      expect(await quiet()).toBe('2027-01-05T08:01')
      at('2027-01-05', '00:30')
      expect(await quiet()).toBe('2027-01-05T08:01')
      at('2027-01-06', '00:30')
      expect(await quiet()).toBeUndefined()
      await done('2027-01-05')
      expect(await quiet()).toBe('2027-01-06T08:01')
    })

    it('sends four times at most, and the morning only for these cards', async () => {
      await withoutSugar()
      await turnRemindersOn()
      expect(await rows()).toMatchObject([{ times: '["08:00","20:00"]' }])
      const state = await loadState()
      const [run] = state.runs
      const other = (id: string, time: string) => ({ ...run, id, challengeId: 'lib:walk', cue: { text: 'x', time } })
      state.runs = [run, other('b', '12:00')]
      expect(asksNextMorning(state, now())).toBe(true)
      // A reminder that comes this early anyway is enough.
      state.runs = [run, other('b', '07:30')]
      expect(asksNextMorning(state, now())).toBe(false)
      state.runs = [other('b', '12:00')]
      expect(asksNextMorning(state, now())).toBe(false)
    })
  })

  it('reminds a card without a cue time at the evening time', async () => {
    await running()
    const state = await loadState()
    const run = state.runs[0]
    state.settings.eveningTime = '19:30'
    state.runs = [{ ...run, cue: undefined }, { ...run, id: 'b', cue: { text: 'After lunch' } }, { ...run, id: 'c' }]
    expect(reminderTimes(state, now())).toEqual(['08:00', '19:30'])
  })

  it('merges equal times and leaves finished cards out', async () => {
    await running()
    const state = await loadState()
    const run = state.runs[0]
    const today = localDate(now())
    const at = (id: string, time: string, extra = {}) => ({ ...run, id, cue: { text: 'x', time }, ...extra })
    state.runs = [
      at('a', '20:00'), at('b', '08:00'), at('c', '20:00'),
      at('d', '09:00', { state: 'finished' as const, endedOn: today }),
    ]
    expect(reminderTimes(state, now())).toEqual(['08:00', '20:00'])
    // A finished card still counts while its last week goes on (D52).
    state.runs = [at('f', '07:00', { state: 'finished' as const, endedOn: addDays(today, 7) })]
    expect(reminderTimes(state, now())).toEqual(['07:00'])
  })

  it('erases the server entry and the subscription before the data', async () => {
    await running()
    await turnRemindersOn()
    expect(await eraseWithReminders()).toBe(true)
    expect(await rows()).toEqual([])
    expect(push.endpoint).toBeUndefined()
    expect((await loadState()).runs).toEqual([])
    expect((await reminders()).on).toBe(false)
  })

  it('erases also when offline, and says that the entry is still there', async () => {
    await running()
    await turnRemindersOn()
    server.online = false
    expect(await eraseWithReminders()).toBe(false)
    expect(push.endpoint).toBeUndefined()
    expect((await loadState()).runs).toEqual([])
    server.online = true
    await syncReminders()
    expect(await rows()).toHaveLength(1)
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
