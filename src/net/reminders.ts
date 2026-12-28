/**
 * Reminders (D12, D41): the server gets a push address, up to three times, a time zone and a date
 * before which it stays quiet. It never learns why, and gets no date that only a health pause can have.
 */
import { engine } from '../domain/engine'
import { addDays, later, localDate } from '../domain/engine/dates'
import { inStack } from '../domain/engine/model'
import type { AppState, DeviceSettings, LocalDate, LocalTime } from '../domain/types'
import { clearShownReminders, currentSubscription, pushSupport, subscribePush, unsubscribePush, type PushSupport, type SubscribeResult } from '../pwa'
import { eraseEverything, loadDevice, loadState, now, saveDevice } from '../store'
import { api, queue } from './api'
import { MAX_QUIET_DAYS, MAX_REMINDER_TIMES, type PushKeyResponse, type ReminderCreated, type ReminderRequest } from './contract'

type Reminders = DeviceSettings['reminders']

/** The entry is sent again this often, in case the server has dropped it. */
const REFRESH_MS = 24 * 60 * 60_000
/** In days. A pause that has no end or is longer can only be a health pause (D28). */
export const LONGEST_HOLIDAY = 14
const inOrder = queue()

export const isPaused = (state: AppState, today: LocalDate) =>
  state.pauses.some((p) => !p.deleted && p.from <= today && (p.backOn === undefined || today < p.backOn))

/** The running cards, and while there are none, the planned card that starts next. */
function cards(state: AppState, at: Date) {
  const today = localDate(at)
  const running = state.runs.filter((run) => !run.deleted && run.startedOn <= today && inStack(run, today))
  const next = running.length ? undefined : engine.nextWeek(state, at)
  return { running, next: next?.what === 'nothing' ? undefined : next }
}

/** One time for each card, the evening time for a card without one (D39). The same time is one reminder. */
export function reminderTimes(state: AppState, at: Date): LocalTime[] {
  const { running, next } = cards(state, at)
  const times = (next ? [next.card] : running).map((card) => card?.cue?.time ?? state.settings.eveningTime)
  return [...new Set(times)].sort().slice(0, MAX_REMINDER_TIMES)
}

/**
 * The first day a reminder is wanted again, if that is not today (D41): after a day that is done,
 * after a pause, and not before the first card starts. `false`: the date would give a health pause
 * away, so the server must not hold an entry at all.
 */
export function quietUntil(state: AppState, at: Date): LocalDate | false | undefined {
  const today = localDate(at)
  const latest = addDays(today, MAX_QUIET_DAYS)
  const { running, next } = cards(state, at)
  // Every running card has a check-in today. A rest day is one too (D50).
  const done = running.length > 0 && running.every((run) => state.checkIns.some((c) => c.runId === run.id && c.date === today && !c.deleted))
  let day = done ? addDays(today, 1) : later(today, next?.week ?? today)
  let health = false
  // In date order, so that a pause which follows another is seen too.
  for (const pause of state.pauses.filter((p) => !p.deleted).sort((a, b) => a.from.localeCompare(b.from))) {
    if (pause.from > day || (pause.backOn !== undefined && day >= pause.backOn)) continue
    if (pause.backOn === undefined) return false
    day = pause.backOn
    health ||= pause.kind === 'health'
  }
  if (health && day > addDays(today, LONGEST_HOLIDAY)) return false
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
  if (status === 200 || status === 404) await update({ server: undefined, problem: undefined })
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
  const times = reminderTimes(state, now())
  const quiet = quietUntil(state, now())
  if (!times.length || quiet === false) {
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
    quietUntil: quiet,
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

export const setShowNames = (showNames: boolean) =>
  inOrder(async () => {
    await update({ showNames })
    // One that is on show may hold a name.
    if (!showNames) await clearShownReminders()
  })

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
