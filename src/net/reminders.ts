/**
 * Reminders (D12, D41): the server gets a push address, up to three times, a time zone and a date
 * before which it stays quiet. It never learns why.
 */
import { addDays, localDate } from '../domain/engine/dates'
import { inStack } from '../domain/engine/model'
import type { AppState, DeviceSettings, LocalDate, LocalTime } from '../domain/types'
import { currentSubscription, pushSupport, subscribePush, unsubscribePush, type PushSupport, type SubscribeResult } from '../pwa'
import { eraseEverything, loadDevice, loadState, now, saveDevice } from '../store'
import { api, queue } from './api'
import { MAX_QUIET_DAYS, MAX_REMINDER_TIMES, type PushKeyResponse, type ReminderCreated, type ReminderRequest } from './contract'

type Reminders = DeviceSettings['reminders']

/** The entry is sent again this often, in case the server has dropped it. */
const REFRESH_MS = 24 * 60 * 60_000
const inOrder = queue()

export const isPaused = (state: AppState, today: LocalDate) =>
  state.pauses.some((p) => !p.deleted && p.from <= today && (p.backOn === undefined || today < p.backOn))

const activeRuns = (state: AppState, today: LocalDate) => state.runs.filter((run) => !run.deleted && inStack(run, today))

/**
 * One time for each card, the evening time for a card without one (D39). The same time is one reminder.
 * A card that has not started counts only while no card has.
 */
export function reminderTimes(state: AppState, today: LocalDate): LocalTime[] {
  const active = activeRuns(state, today)
  const started = active.filter((run) => run.startedOn <= today)
  const times = (started.length ? started : active).map((run) => run.cue?.time ?? state.settings.eveningTime)
  return [...new Set(times)].sort().slice(0, MAX_REMINDER_TIMES)
}

/** Every running card has a check-in today. A rest day is one too (D50). */
function dayDone(state: AppState, today: LocalDate): boolean {
  const running = activeRuns(state, today).filter((run) => run.startedOn <= today)
  return running.length > 0 && running.every((run) => state.checkIns.some((c) => c.runId === run.id && c.date === today && !c.deleted))
}

/**
 * The first day a reminder is wanted again, if that is not today (D41): after a day that is done,
 * after a pause, and not before the first card starts. An open pause gets the longest time the
 * server takes, renewed whenever the app is used.
 */
export function quietUntil(state: AppState, at: Date): LocalDate | undefined {
  const today = localDate(at)
  const latest = addDays(today, MAX_QUIET_DAYS)
  let day = dayDone(state, today) ? addDays(today, 1) : today
  // In date order, so that a pause which follows another is seen too.
  for (const pause of state.pauses.filter((p) => !p.deleted).sort((a, b) => a.from.localeCompare(b.from))) {
    if (pause.from <= day && (pause.backOn === undefined || day < pause.backOn)) day = pause.backOn ?? latest
  }
  const [firstStart] = activeRuns(state, today).map((run) => run.startedOn).sort()
  if (firstStart && firstStart > day) day = firstStart
  if (day > today) return day < latest ? day : latest
}

async function update(patch: Partial<Reminders>) {
  const { reminders } = await loadDevice()
  await saveDevice({ reminders: { ...reminders, ...patch } })
}

async function subscribe(): Promise<PushSubscription | undefined> {
  const key = await api<PushKeyResponse>('GET', '/api/push-key')
  if (key.status !== 200) {
    await update({ problem: key.status === 503 ? 'notSetUp' : 'unreachable' })
    return
  }
  const result = await subscribePush(key.body!.key)
  return result.ok ? result.subscription : undefined
}

async function forget(server: NonNullable<Reminders['server']>) {
  const { status } = await api('DELETE', `/api/reminders/${server.id}`, { token: server.secret })
  // Kept after a failure, so that it is tried again.
  if (status === 200 || status === 404) await update({ server: undefined })
}

/** Makes the server match what is on this phone. */
async function run() {
  const { reminders } = await loadDevice()
  const { server } = reminders
  if (!reminders.on) {
    if (server) await forget(server)
    // Also a subscription left over from before the data was erased.
    if (await currentSubscription()) await unsubscribePush()
    return
  }
  const state = await loadState()
  const times = reminderTimes(state, localDate(now()))
  if (!times.length) {
    if (server) await forget(server)
    return
  }
  if (pushSupport() !== 'supported' || Notification.permission !== 'granted') return
  // A lost subscription is made again here.
  const subscription = (await currentSubscription()) ?? (await subscribe())
  if (!subscription) return

  const body: ReminderRequest = {
    subscription: { endpoint: subscription.endpoint },
    times,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    quietUntil: quietUntil(state, now()),
  }
  const sent = JSON.stringify(body)
  const at = now().getTime()
  if (server?.sent === sent && at - server.at < REFRESH_MS) return update({ problem: undefined })

  let status = 0
  if (server) {
    status = (await api('PUT', `/api/reminders/${server.id}`, { token: server.secret, body })).status
    if (status === 200) return update({ server: { ...server, sent, at }, problem: undefined })
    // The server may have taken it and only the answer was lost, so nothing counts as sent.
    await update({ server: { ...server, sent: '' } })
  }
  // New, or the server no longer knows the old entry.
  if (!server || status === 404) {
    const created = await api<ReminderCreated>('POST', '/api/reminders', { body })
    if (created.status === 201) {
      return update({ server: { id: created.body!.id, secret: created.body!.secret, sent, at }, problem: undefined })
    }
    status = created.status
  }
  await update({ problem: status === 503 ? 'notSetUp' : 'unreachable' })
}

export const syncReminders = () => inOrder(run)

export type TurnOnResult = 'ok' | Exclude<PushSupport, 'supported'> | Extract<SubscribeResult, { ok: false }>['reason']

/** Call from a tap: it may ask for permission. */
export async function turnRemindersOn(): Promise<TurnOnResult> {
  const support = pushSupport()
  if (support !== 'supported') return support
  // First, with nothing awaited before it, so that the browser still sees the tap.
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'dismissed'
  return inOrder(async () => {
    await update({ on: true, asked: true, problem: undefined })
    if (!(await currentSubscription())) await subscribe()
    await run()
    return 'ok' as const
  })
}

export function turnRemindersOff() {
  return inOrder(async () => {
    await update({ on: false, problem: undefined })
    await run()
  })
}

/**
 * “Erase everything”: the server entry and the push subscription go first. The data is erased in any
 * case. False: the server could not be reached, so its entry is still there.
 */
export function eraseWithReminders(): Promise<boolean> {
  return inOrder(async () => {
    const { server } = (await loadDevice()).reminders
    let removed = true
    if (server) {
      const { status } = await api('DELETE', `/api/reminders/${server.id}`, { token: server.secret })
      removed = status === 200 || status === 404
    }
    await unsubscribePush().catch(() => {})
    await eraseEverything()
    return removed
  })
}

export const setShowNames = (showNames: boolean) => inOrder(() => update({ showNames }))

/** True the one time reminders may be offered. After that they are never offered again. */
export function takeOffer(): Promise<boolean> {
  return inOrder(async () => {
    const { reminders } = await loadDevice()
    // Not where they cannot work yet, such as an iPhone before the app is installed.
    if (reminders.asked || reminders.on || pushSupport() !== 'supported') return false
    await update({ asked: true })
    return true
  })
}
