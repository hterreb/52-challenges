import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CardView, TodayView } from '../domain/types'
import { engine } from '../domain/engine'
import { loadDevice, loadState } from '../store/db'
import { setLanguage } from '../i18n'
import { isTodayOpen, openApp, reminderText, showReminder } from './reminder'

vi.mock('../store/db', () => ({ loadState: vi.fn(), loadDevice: vi.fn() }))
vi.mock('../domain/engine', () => ({ engine: { todayView: vi.fn() } }))

const card = (title: string, patch: Partial<CardView> = {}) =>
  ({ challenge: { title }, canCheckIn: true, ...patch }) as CardView
const view = (mode: TodayView['mode'], cards: CardView[] = []) => ({ mode, cards }) as TodayView

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  setLanguage('en')
})

describe('reminderText', () => {
  const open = view('running', [card('No alcohol'), card('Walk', { canCheckIn: false })])

  it('never names a challenge unless that is turned on', () => {
    expect(reminderText(open, false)).toBe('Your card is waiting.')
  })

  it('names only what is still open when turned on', () => {
    expect(reminderText(open, true)).toBe('Your card is waiting: No alcohol.')
    expect(reminderText(view('running', [card('No alcohol'), card('Walk')]), true)).toBe(
      'Your cards are waiting: No alcohol, Walk.',
    )
  })

  it('is calm when everything is done today', () => {
    const done = view('running', [card('Walk', { canCheckIn: false }), card('Read', { canCheckIn: false })])
    expect(reminderText(done, true)).toBe('Done for today.')
    expect(isTodayOpen(done)).toBe(false)
  })

  it('counts a card that opens in the evening, and not a review that waits', () => {
    const evening = view('running', [card('No alcohol', { canCheckIn: false, opensAt: '18:00' })])
    expect(reminderText(evening, true)).toBe('Your card is waiting: No alcohol.')
    expect(isTodayOpen(evening)).toBe(true)
    const review = { weeks: [], items: [], newBadges: [] }
    // Done for today depends on the day’s check-in only, a rest day included.
    expect(isTodayOpen({ ...view('running', [card('Walk', { canCheckIn: false, doneToday: true })]), review })).toBe(false)
    expect(isTodayOpen({ ...view('paused'), review })).toBe(false)
  })

  it('says in the morning that the evening before is still open (D58)', () => {
    const alcohol = (can: string[]) =>
      ({ ...card('No alcohol', { canCheckIn: false, opensAt: '20:00' }), challenge: { title: 'No alcohol', evening: true }, pastDays: [{ date: '2027-01-04', can }] }) as unknown as CardView
    const walk = { ...card('Walk'), pastDays: [{ date: '2027-01-04', can: ['checkIn'] }] } as CardView
    const on = (...cards: CardView[]) => ({ ...view('running', cards), date: '2027-01-05' }) as TodayView
    expect(reminderText(on(alcohol(['checkIn'])), false, true)).toBe('Yesterday is still open.')
    expect(reminderText(on(alcohol(['checkIn']), walk), true, true)).toBe('Yesterday is still open: No alcohol.')
    expect(reminderText(on(alcohol(['checkIn'])), false, false)).toBe('Your card is waiting.')
    expect(reminderText(on(alcohol(['undo'])), false, true)).toBe('Your card is waiting.')
    expect(reminderText(on(walk), false, true)).toBe('Your card is waiting.')
  })

  it('does not call for a card during a pause or before the first week', () => {
    expect(reminderText(view('paused', [card('Walk')]), true)).toBe('Nothing to do today.')
    expect(reminderText(view('waiting'), true)).toBe('Nothing to do today.')
  })

  it('has a general text when nothing could be read', () => {
    expect(reminderText(undefined, true)).toBe('Your card is waiting.')
  })
})

describe('a card that waits for the safety answer', () => {
  it('still gets the reminder, which leads to the question (D32)', () => {
    const waiting = view('running', [card('No alcohol', { canCheckIn: false, waitsForSafety: true })])
    expect(reminderText(waiting, false)).toBe('Your card is waiting.')
    expect(isTodayOpen(waiting)).toBe(true)
  })
})

describe('showReminder', () => {
  const setup = () => {
    const badge = { setAppBadge: vi.fn(async () => {}), clearAppBadge: vi.fn(async () => {}) }
    vi.stubGlobal('navigator', badge)
    const showNotification = vi.fn(async (_title: string, _options: object) => {})
    return { badge, showNotification, registration: { showNotification } as unknown as ServiceWorkerRegistration }
  }

  it('shows a notification even when reading fails, without touching the badge', async () => {
    const { badge, showNotification, registration } = setup()
    vi.mocked(loadState).mockRejectedValue(new Error('no database'))
    await showReminder(registration)
    expect(showNotification).toHaveBeenCalledOnce()
    expect(showNotification.mock.calls[0]![1]).toMatchObject({ body: 'Your card is waiting.', tag: 'reminder' })
    expect(badge.setAppBadge).not.toHaveBeenCalled()
    expect(badge.clearAppBadge).not.toHaveBeenCalled()
  })

  it('keeps names hidden if the setting cannot be read', async () => {
    const { showNotification, registration } = setup()
    vi.mocked(engine.todayView).mockReturnValue(view('running', [card('No alcohol')]))
    vi.mocked(loadDevice).mockRejectedValue(new Error('no database'))
    await showReminder(registration)
    expect(showNotification.mock.calls[0]![1]).toMatchObject({ body: 'Your card is waiting.' })
  })

  it('speaks the language of the app, also when nothing can be read (D79)', async () => {
    const { showNotification, registration } = setup()
    const body = () => (showNotification.mock.lastCall![1] as { body: string }).body
    vi.mocked(engine.todayView).mockReturnValue(view('running', [card('Go for a walk')]))
    vi.mocked(loadDevice).mockResolvedValueOnce({ theme: 'system', language: 'de', reminders: { asked: true, on: true, showNames: true } })
    await showReminder(registration)
    expect(body()).toBe('Deine Karte wartet: Spazieren gehen.')
    vi.stubGlobal('navigator', { languages: ['de-DE'] })
    vi.mocked(loadState).mockRejectedValue(new Error('no database'))
    await showReminder(registration)
    expect(body()).toBe('Deine Karte wartet.')
  })

  it('ends the subscription after the notification if reminders are off on this phone, and only then', async () => {
    const { showNotification, registration } = setup()
    const unsubscribe = vi.fn(async () => true)
    Object.assign(registration, { pushManager: { getSubscription: async () => ({ unsubscribe }) } })
    vi.mocked(engine.todayView).mockReturnValue(view('setup', []))
    const reminders = { asked: true, showNames: false }
    vi.mocked(loadDevice).mockResolvedValueOnce({ theme: 'system', reminders: { ...reminders, on: true } })
    await showReminder(registration)
    // Not when the setting cannot be read.
    vi.mocked(loadDevice).mockRejectedValueOnce(new Error('no database'))
    await showReminder(registration)
    expect(unsubscribe).not.toHaveBeenCalled()
    vi.mocked(loadDevice).mockResolvedValueOnce({ theme: 'system', reminders: { ...reminders, on: false } })
    await showReminder(registration)
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(showNotification).toHaveBeenCalledTimes(3)
  })

  it('sets the badge while today is open and clears it when done', async () => {
    const { badge, registration } = setup()
    vi.mocked(loadDevice).mockResolvedValue({ theme: 'system', reminders: { on: true, asked: true, showNames: false } })
    vi.mocked(engine.todayView).mockReturnValue(view('running', [card('Walk')]))
    await showReminder(registration)
    expect(badge.setAppBadge).toHaveBeenCalledWith(1)
    vi.mocked(engine.todayView).mockReturnValue(view('running', [card('Walk', { canCheckIn: false })]))
    await showReminder(registration)
    expect(badge.clearAppBadge).toHaveBeenCalledOnce()
  })
})

describe('a tap on the reminder', () => {
  it('sends the open app to Today and focuses it, or opens it', async () => {
    const focus = vi.fn(async () => {})
    const postMessage = vi.fn()
    const openWindow = vi.fn(async () => {})
    await openApp({ matchAll: async () => [{ focus, postMessage }], openWindow })
    expect(focus).toHaveBeenCalledOnce()
    expect(postMessage).toHaveBeenCalledWith({ type: 'OPEN_TODAY' })
    expect(openWindow).not.toHaveBeenCalled()
    await openApp({ matchAll: async () => [], openWindow })
    expect(openWindow).toHaveBeenCalledWith('/')
  })
})
