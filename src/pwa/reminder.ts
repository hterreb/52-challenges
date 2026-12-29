/** The reminder notification: what it says, showing it, and what a tap on it does. No React: the service worker uses it. */
import { APP_NAME } from '../config'
import { engine } from '../domain/engine'
import { addDays } from '../domain/engine/dates'
import type { CardView, DeviceSettings, TodayView } from '../domain/types'
import { loadDevice, loadState } from '../store/db'
import { setIconBadge } from './badge'
import { languageFor, setLanguage, t, tn, tr } from '../i18n'

/** A card that waits for the evening counts too, and one that waits for the safety answer: the reminder leads there. */
const openCards = (today: TodayView): CardView[] => today.cards.filter((card) => card.canCheckIn || card.opensAt || card.waitsForSafety)

/** True while today still wants a check-in. A rest day is one, and a waiting review has nothing to do with today. */
export function isTodayOpen(today: TodayView): boolean {
  return today.mode !== 'paused' && openCards(today).length > 0
}

const isYesterdayOpen = (today: TodayView, { challenge, pastDays }: CardView) =>
  challenge.evening && !challenge.morning && pastDays.some((d) => d.date === addDays(today.date, -1) && !d.can.includes('undo'))

/** Lock-screen text. It names a challenge only if the person turned that on. `today` is missing if reading failed. */
export function reminderText(today: TodayView | undefined, showNames: boolean, isMorning = false): string {
  if (today?.mode === 'paused' || today?.mode === 'waiting') return t('Nothing to do today.')
  if (today?.mode === 'running') {
    // The extra reminder in the morning, for a “Go without” day that was not checked in (D58).
    const forgotten = isMorning ? today.cards.filter((card) => isYesterdayOpen(today, card)).map((card) => tr(card.challenge.title)) : []
    if (forgotten.length) return showNames ? t('Yesterday is still open: {titles}.', { titles: forgotten.join(', ') }) : t('Yesterday is still open.')
    const titles = openCards(today).map((card) => tr(card.challenge.title))
    if (titles.length === 0) return t('Done for today.')
    if (showNames) {
      return tn(titles.length, 'Your card is waiting: {titles}.', 'Your cards are waiting: {titles}.', { titles: titles.join(', ') })
    }
  }
  return t('Your card is waiting.')
}

/**
 * iPhone needs a visible notification for every push, so this shows one whatever happens. If reminders are off here,
 * because the data was erased or replaced, it is the last one: the server drops an address that has ended.
 */
export async function showReminder(registration: ServiceWorkerRegistration): Promise<void> {
  const at = new Date()
  setLanguage(languageFor())
  let today: TodayView | undefined
  let reminders: DeviceSettings['reminders'] | undefined
  try {
    today = engine.todayView(await loadState(), at)
    const device = await loadDevice()
    reminders = device.reminders
    setLanguage(languageFor(device.language))
  } catch {
    // Show the general text.
  }
  // `renotify` is not in the TypeScript types. It lets a new reminder be noticed although it replaces the old one.
  const options = {
    body: reminderText(today, !!reminders?.showNames, at.getHours() < 12),
    tag: 'reminder',
    renotify: true,
    icon: '/pwa-192x192.png',
    badge: '/badge-96x96.png',
  }
  await registration.showNotification(APP_NAME, options)
  if (today) await setIconBadge(isTodayOpen(today))
  if (reminders && !reminders.on) await (await registration.pushManager.getSubscription())?.unsubscribe()
}

const OPEN_TODAY = 'OPEN_TODAY'

/** Focuses the open app and sends it to Today, or opens it, which starts on Today. */
export async function openApp(clients: {
  matchAll(options: { type: 'window'; includeUncontrolled: true }): Promise<
    ReadonlyArray<{ focus(): Promise<unknown>; postMessage(message: unknown): void }>
  >
  openWindow(url: string): Promise<unknown>
}): Promise<void> {
  const [open] = await clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (!open) return void (await clients.openWindow('/'))
  open.postMessage({ type: OPEN_TODAY })
  await open.focus()
}

/** The page’s side of a tap on a reminder. Returns a function that stops listening. */
export function onReminderTap(showToday: () => unknown): () => void {
  const worker = navigator.serviceWorker
  if (!worker) return () => {}
  const listen = (event: MessageEvent) => {
    if (event.data?.type === OPEN_TODAY) showToday()
  }
  worker.addEventListener('message', listen)
  // Messages are held back until this is called, unless `onmessage` is used.
  worker.startMessages?.()
  return () => worker.removeEventListener('message', listen)
}
