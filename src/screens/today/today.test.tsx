import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { NavProvider } from '../../nav'
import { KeptChecks } from '.'
import { addToCalendar } from './calendar'
import type { CardSetup, Command, TodayView } from '../../domain/types'
import { engine } from '../../domain/engine'
import { localDate } from '../../domain/engine/dates'
import { countUsage } from '../../net/usage'
import { reminderTimes } from '../../net/reminders'
import { reminderText } from '../../pwa/reminder'
import { dispatch, eraseEverything, loadState, now } from '../../store'
import { setUpOnSunday, startCard } from '../../test/plan'

const reminders = vi.hoisted(() => vi.fn())
const uncounted = vi.hoisted(() => vi.fn())
vi.mock('../../net', async (original) => ({ ...(await original<object>()), useAskForReminders: () => reminders, leaveUncounted: uncounted }))

/** Monday 4 January 2027 is day 1. */
const at = (day: number, time = '20:00') => {
  const [h, m] = time.split(':').map(Number)
  vi.setSystemTime(new Date(2027, 0, 3 + day, h, m))
}
const date = (day: number) => new Date(Date.UTC(2027, 0, 3 + day)).toISOString().slice(0, 10)

async function ok(command: Command) {
  const result = await dispatch(command)
  expect(result, JSON.stringify(command)).toMatchObject({ ok: true })
}
async function take(challengeId: string, card?: Partial<CardSetup>) {
  // Set-up was on the Sunday before.
  if (localDate(now()) < date(1)) at(1)
  return startCard(challengeId, card)
}
const checkIns = async () => (await loadState()).checkIns.filter((c) => !c.deleted)

const button = (name: string | RegExp) => screen.findByRole('button', { name })
const press = async (name: string | RegExp) => fireEvent.click(await button(name))
const none = (name: string | RegExp) => expect(screen.queryByRole('button', { name })).toBeNull()
const says = (text: string | RegExp) => screen.findByText(text)

beforeEach(async () => {
  localStorage.clear()
  reminders.mockClear()
  await eraseEverything()
  await setUpOnSunday()
})
afterEach(() => vi.useRealTimers())

describe('Today', () => {
  it('checks in with one tap, offers undo and asks about reminders', async () => {
    await take('lib:walk')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Monday' })).toBeTruthy()
    await press('Done for today')
    await says('Done. 1 of 7.')
    await says('Done for today. See you tomorrow.')
    expect(await checkIns()).toHaveLength(1)
    expect(reminders).toHaveBeenCalled()
    await press('Undo')
    await button('Done for today')
    expect(await checkIns()).toHaveLength(0)
  })

  it('offers three things on “Not today”, and opening or going back changes no data (D36)', async () => {
    await take('lib:walk')
    const before = await loadState()
    render(<App />)
    await press('Not today')
    const sheet = within(await screen.findByRole('dialog', { name: 'Not today' }))
    await button(/^Go lighter/)
    expect(sheet.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Close',
      'Go lighter10 minutes. This week then earns no boon.',
      'PauseA holiday, illness or a hard time.',
      'Leave itToday stays open. You can still fill it in.',
      'Back',
    ])
    await press('Back')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await press('Not today')
    await press(/^Leave it/)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await button('Done for today')
    expect(await loadState()).toEqual(before)
  })

  it('goes lighter from “Not today”', async () => {
    await take('lib:walk')
    render(<App />)
    await press('Not today')
    await press(/^Go lighter/)
    await says('Light version it is.')
    expect((await loadState()).runWeeks[0]).toMatchObject({ level: 'light', switchedToLight: true })
  })

  it('does not warn about a boon that going lighter would not cost (D33)', async () => {
    await take('lib:walk')
    await ok({ type: 'startPause', kind: 'health', from: date(1), backOn: date(8) })
    at(8)
    render(<App />)
    await press('Not today')
    expect((await button(/^Go lighter/)).textContent).toBe('Go lighter10 minutes.')
  })

  it('leads from “Not today” to the pauses', async () => {
    await take('lib:walk')
    render(<App />)
    await press('Not today')
    await press(/^Pause/)
    expect(await screen.findByRole('dialog', { name: 'Boons and badges' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Not today' })).toBeNull()
  })

  it('announces a toast inside the sheet that is in front', async () => {
    await take('lib:walk')
    render(<App />)
    await press('Card details')
    await press('Switch to the light version')
    const said = await says('Light version it is.')
    expect(said.closest('dialog')).toBe(screen.getByRole('dialog'))
    expect(said.closest('[role="status"]')).toBeTruthy()
  })

  it('leaves no traces behind after “Erase everything”', async () => {
    await take('lib:meditate')
    at(2)
    render(<App />)
    await press('Leave it')
    await press(/^Start .* timer/)
    expect(localStorage.length).toBeGreaterThan(0)
    await act(() => eraseEverything())
    expect(localStorage.length).toBe(0)
  })

  it('opens the boons', async () => {
    await take('lib:walk')
    render(<App />)
    await press('1 boon. Open boons and badges')
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('says so when nothing could be saved', async () => {
    await take('lib:walk')
    render(<App />)
    await button('Done for today')
    const { db } = await import('../../store/db')
    const broken = vi.spyOn(db, 'transaction').mockRejectedValue(new Error('no'))
    await press('Done for today')
    await says('That wasn’t saved. Please try again.')
    expect(screen.queryByText(/^Done\. /)).toBeNull()
    broken.mockRestore()
  })
})

describe('check-in types', () => {
  it('reach a number: prefilled with the goal, and a miss is accepted kindly', async () => {
    await take('lib:sleep-enough')
    render(<App />)
    const input = await screen.findByRole<HTMLInputElement>('spinbutton')
    expect(input.value).toBe('8')
    await press('Less, How many today?')
    await press('Done for today')
    await says(/The goal is 8 hours or more, so today isn’t filled in/)
    expect(await checkIns()).toHaveLength(0)
    await press('More, How many today?')
    await press('Done for today')
    await says('Done for today. See you tomorrow.')
    expect((await checkIns())[0]!.value).toBe(8)
  })

  it('stay under a number: says when it opens, then takes one tap', async () => {
    await take('lib:social-media', { level: 'light' })
    at(1, '10:00')
    const first = render(<App />)
    await says('You can check in from 20:00, once the day is mostly over.')
    none('Done for today')
    first.unmount()
    at(1, '20:30')
    render(<App />)
    expect((await screen.findByRole<HTMLInputElement>('spinbutton')).value).toBe('30')
    await press('Done for today')
    await says('Done for today. See you tomorrow.')
    // One tap counts, and no number is made up for the person (D35).
    expect((await checkIns())[0]!.value).toBeUndefined()
  })

  it('timer: keeps its time over a reload and a pause, and keeps the screen on', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    await take('lib:meditate')
    const first = render(<App />)
    await press('Start 13-minute timer')
    expect(request).toHaveBeenCalledWith('screen')
    first.unmount()
    expect(release).toHaveBeenCalled()

    at(1, '20:05')
    render(<App />)
    expect((await screen.findByRole('timer')).textContent).toBe('5:00')
    await press('Pause')
    at(1, '20:30')
    await press('Carry on')
    at(1, '20:39')
    await says('That’s your 13 minutes.')
    await press('Finish')
    await says('Done for today. See you tomorrow.')
    expect((await checkIns())[0]!.value).toBe(14)
    Reflect.deleteProperty(navigator, 'wakeLock')
  })

  it('timer: one tap counts without it, and “Done already” ends a running one (D35)', async () => {
    await take('lib:meditate')
    const first = render(<App />)
    await press('Done for today')
    await says('Done for today. See you tomorrow.')
    expect(await checkIns()).toHaveLength(1)
    first.unmount()
    at(2)
    render(<App />)
    await press(/^Start .* timer/)
    await press('Done already')
    await says('Done for today. See you tomorrow.')
    expect(await checkIns()).toHaveLength(2)
  })

  it('an amount without a number asks for none', async () => {
    await take('lib:read', { level: 'light' })
    render(<App />)
    await button('Done for today')
    expect(screen.queryByRole('spinbutton')).toBeNull()
    none(/timer/)
  })

  it('write: the words can be read again on the card', async () => {
    await take('lib:journal')
    render(<App />)
    fireEvent.change(await screen.findByLabelText('Write it here'), { target: { value: 'A quiet walk' } })
    await press('Done for today')
    await says('A quiet walk')
    await press('Card details')
    const sheet = await screen.findByRole('dialog')
    expect((await within(sheet).findByRole('region', { name: 'Your notes' })).textContent).toContain('A quiet walk')
  })

  it('write and person may be left empty', async () => {
    await take('lib:friend')
    render(<App />)
    await press('Done for today')
    await says('Done for today. See you tomorrow.')
    expect((await checkIns())[0]!.person).toBeUndefined()
  })

  it('person: opens the phone and the messages, and asks for no name (D90)', async () => {
    await take('lib:friend')
    render(<App />)
    const href = async (name: string) => (await screen.findByRole('link', { name })).getAttribute('href')
    expect(await href('Call')).toBe('tel:')
    expect(await href('Text')).toBe('sms:')
    expect(screen.queryByRole('textbox')).toBeNull()
    await press('Done for today')
    await says('Done for today. See you tomorrow.')
  })
})

describe('“Plan an outing” (D90)', () => {
  const type = async (label: string, value: string) => fireEvent.change(await screen.findByLabelText(label), { target: { value } })
  const stepOn = async (day: number) => {
    cleanup()
    at(day)
    render(<App />)
  }

  it('fills in one part a day, and the last step hands the plan to the calendar', async () => {
    let file: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => ((file = blob as Blob), 'blob:x'))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await take('lib:book-outing')

    await stepOn(1)
    await says('Pick what you’d like to do.')
    await type('What', ' Cinema ')
    await press('Done for today')
    await says('Cinema')

    await stepOn(2)
    await says('Pick a date.')
    await type('Date', '2027-01-16')
    await type('Time (optional)', '19:30')
    await press('Done for today')
    await says('Saturday 16 January at 19:30')

    await stepOn(3)
    await says('Choose who to ask.')
    await press('Done for today')
    await stepOn(4)
    await says('Ask them.')
    screen.getByRole('link', { name: 'Call' })
    await press('Done for today')

    await stepOn(7)
    await says('Confirm the time and the place, and put it in your calendar.')
    await press('Add to calendar')
    const sheet = within(await screen.findByRole('dialog', { name: 'Add to calendar' }))
    expect(sheet.getByLabelText<HTMLInputElement>('What').value).toBe('Cinema')
    const before = await loadState()
    fireEvent.change(sheet.getByLabelText('Time (optional)'), { target: { value: '20:00' } })
    fireEvent.click(sheet.getByRole('button', { name: 'Add to calendar' }))
    await sheet.findByText(/Calendar file saved/)
    expect(click).toHaveBeenCalledOnce()
    const text = await file!.text()
    expect(text).toContain('DTSTART:20270116T200000\r\n')
    expect(text).toContain('SUMMARY:Cinema\r\n')
    // What is changed there goes to the calendar only.
    expect(await loadState()).toEqual(before)
    vi.restoreAllMocks()
  })

  it('can be left empty, and the calendar then asks for what is missing', async () => {
    await take('lib:book-outing')
    await stepOn(1)
    await press('Done for today')
    await says('Done for today. See you tomorrow.')
    expect((await checkIns())[0]).not.toHaveProperty('text', expect.anything())
    await press('Card details')
    await press('Add to calendar')
    const sheet = within(await screen.findByRole('dialog', { name: 'Add to calendar' }))
    const add = sheet.getByRole<HTMLButtonElement>('button', { name: 'Add to calendar' })
    expect(add.disabled).toBe(true)
    fireEvent.change(sheet.getByLabelText('What'), { target: { value: 'Zoo' } })
    fireEvent.change(sheet.getByLabelText('Date'), { target: { value: '2027-01-09' } })
    expect(add.disabled).toBe(false)
  })

  it('goes through the share sheet where it takes files, and downloads if sharing fails', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { share, canShare: () => true })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const outing = { id: 'x', what: 'Cinema', date: '2027-01-16' }
    await addToCalendar(outing, now())
    expect(share.mock.calls[0]![0].files[0].name).toBe('outing-2027-01-16.ics')
    share.mockRejectedValueOnce(new DOMException('', 'AbortError'))
    await addToCalendar(outing, now())
    expect(click).not.toHaveBeenCalled()
    share.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    await addToCalendar(outing, now())
    expect(click).toHaveBeenCalledOnce()
    delete (navigator as { share?: unknown }).share
    delete (navigator as { canShare?: unknown }).canShare
    vi.restoreAllMocks()
  })
})

describe('rest days (D50)', () => {
  it('says “Rest day” for a workout instead of “Not today”, and fills the day with it', async () => {
    const workout = await take('lib:work-out')
    render(<App />)
    await button('Done for today')
    none('Not today')
    await press('Rest day')
    await says('Rest day. 1 of 7.')
    await says('Rest day. See you tomorrow.')
    expect(await checkIns()).toMatchObject([{ runId: workout, date: date(1), rest: true }])
    expect(document.querySelectorAll('.ui-card .ui-pip')).toHaveLength(7)
    expect(document.querySelectorAll('.ui-card .ui-pip--rest')).toHaveLength(1)
    await press('Undo')
    await button('Rest day')
    expect(await checkIns()).toHaveLength(0)
  })

  it('says “Day off” on other cards, and “Not today” again once none is left', async () => {
    const card = await take('lib:one-thing', { level: 'light' })
    for (const day of [1, 2]) {
      at(day)
      await ok({ type: 'checkIn', runId: card, date: date(day), rest: true })
    }
    const first = render(<App />)
    await says('Day off. See you tomorrow.')
    first.unmount()
    at(3)
    render(<App />)
    await button('Not today')
    none('Day off')
  })

  it('takes a day off in the morning, when the check-in is not open yet', async () => {
    await ok({
      type: 'saveOwn',
      challenge: {
        suit: 'without', name: 'Screens', title: 'No screens in bed', standard: { text: 'All night', activeDays: 5 }, light: { text: 'After ten', activeDays: 5 },
        checkType: 'tap', topics: [], food: false, workout: false, evening: true, boonCover: true,
      },
    })
    await take((await loadState()).own[0]!.id)
    at(1, '10:00')
    render(<App />)
    await says(/You can check in from 20:00/)
    none('Done for today')
    await press('Day off')
    await says('Day off. 1 of 7.')
  })
})

describe('past days that are still open (D47)', () => {
  let walk: string
  beforeEach(async () => {
    walk = await take('lib:walk')
    at(2, '20:00')
  })

  it('offers “I did it” for yesterday at any time of the day, with undo', async () => {
    render(<App />)
    await says('Yesterday is open')
    // Today's check-in is not blocked.
    await button('Done for today')
    await press('I did it')
    await says('Yesterday is filled in')
    expect((await checkIns())[0]!.date).toBe(date(1))
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]!)
    await says('Yesterday is open')
    expect(await checkIns()).toHaveLength(0)
  })

  it('spends a boon', async () => {
    render(<App />)
    await press('Use a boon')
    await says('Covered. The day counts.')
    await button('0 boons. Open boons and badges')
    expect(screen.queryByText('Yesterday is open')).toBeNull()
  })

  it('can be left, and stays left', async () => {
    const first = render(<App />)
    await press('Leave it')
    expect(screen.queryByText('Yesterday is open')).toBeNull()
    first.unmount()
    render(<App />)
    await button('Done for today')
    expect(screen.queryByText('Yesterday is open')).toBeNull()
  })

  it('lists several days under one notice, and asks about each on a sheet of its own', async () => {
    at(4)
    render(<App />)
    await says('Three days are open')
    await press('Monday')
    const sheet = () => within(screen.getByRole('dialog'))
    await says('How was Monday?')
    expect(sheet().queryByRole('button', { name: /day off|Rest day/i })).toBeNull()
    await press('Back')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await press('Tuesday')
    await press('I did it')
    await says('Tuesday is filled in')
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await says('Monday and yesterday are open')
    none('Tuesday')
    expect((await checkIns()).map((c) => c.date)).toEqual([date(2)])
  })

  it('offers a rest day for a past day too', async () => {
    await ok({ type: 'stopRun', runId: walk })
    at(8)
    await take('lib:work-out')
    at(9)
    render(<App />)
    await says('Yesterday is open')
    const notice = within(screen.getByRole('region', { name: 'Yesterday is open' }))
    expect(notice.queryByRole('button', { name: 'Use a boon' })).toBeNull()
    fireEvent.click(notice.getByRole('button', { name: 'Rest day' }))
    await says('Yesterday is filled in')
    expect(await checkIns()).toMatchObject([{ date: date(8), rest: true }])
  })

  it('keeps a long list behind one button', async () => {
    at(7)
    render(<App />)
    await says('Six days are open')
    none('Monday')
    await press('Show the days')
    await button('Monday')
  })
})

describe('a week that waits for its review (D27)', () => {
  it('does not stand in the way of today', async () => {
    const walk = await take('lib:walk')
    await ok({ type: 'checkIn', runId: walk, date: date(1) })
    at(8)
    render(<App />)
    await says('Last week is ready')
    await press('Done for today')
    await says('Good to have you back. Done. 1 of 7.')
    await says('Last week is ready')
    await press('Look back')
    await screen.findByRole('dialog', { name: 'Week not finished' })
  })

  it('shows as soon as the last open day is filled in, and that day can still be undone', async () => {
    await take('lib:walk')
    at(9)
    render(<App />)
    await says('Yesterday is open')
    expect(screen.queryByText('Last week is ready')).toBeNull()
    await press('I did it')
    await says('Yesterday is filled in')
    await button('Look back')
    await press('Undo')
    await says('Yesterday is open')
    none('Look back')
  })

  it('counts the weeks after a long absence', async () => {
    await take('lib:walk')
    at(23)
    render(<App />)
    // One notice at a time: the open days come first.
    await says('Yesterday is open')
    expect(screen.queryByText('Three weeks are ready')).toBeNull()
    await press('Leave it')
    await says('Three weeks are ready')
  })
})

describe('safety', () => {
  it('repeats the alcohol warning on days 1 to 3 only, with support', async () => {
    await take('lib:alcohol')
    at(3)
    const first = render(<App />)
    await says(/can be signs of withdrawal/)
    await press('Find support near me')
    expect(await screen.findByRole('dialog', { name: 'Support' })).toBeTruthy()
    first.unmount()
    at(4)
    render(<App />)
    await button('Done for today')
    expect(screen.queryByText(/withdrawal/)).toBeNull()
  })

  it('holds the warning back while its question is open, and makes support the way out', async () => {
    await take('lib:alcohol')
    await ok({ type: 'startPause', kind: 'health', from: date(2), backOn: date(3) })
    at(3)
    render(<App />)
    await press('Answer the safety question')
    expect(screen.queryByText('Please keep an eye out')).toBeNull()
    await press('Yes, or I’m not sure')
    const solid = () => [...document.querySelectorAll('dialog .ui-button--solid')].map((b) => b.textContent)
    expect(solid()).toEqual(['Find support near me'])
  })

  it('warns once the question is answered', async () => {
    await take('lib:alcohol')
    await ok({ type: 'startPause', kind: 'health', from: date(2), backOn: date(3) })
    at(3)
    render(<App />)
    await press('Answer the safety question')
    await press('None of these. I know the risk')
    await says('Please keep an eye out')
  })

  it('names the card that made room until “OK” is pressed (D54, D55)', async () => {
    const walk = await take('lib:walk')
    await ok({ type: 'planCard', week: date(8), challengeId: 'lib:alcohol' })
    for (let d = 1; d <= 7; d++) {
      at(d)
      await ok({ type: 'checkIn', runId: walk, date: date(d) })
    }
    await ok({ type: 'reviewWeek', weeks: [date(1)], decisions: [{ runId: walk, next: 'finish' }] })
    // Its safety question had no answer, so another card started.
    at(8)
    const first = render(<App />)
    // The question for its new week comes first.
    expect((await button('Answer the safety question')).closest('.ui-notice')?.textContent).toContain('No alcohol')
    await press('Answer the safety question')
    await press('None of these. I know the risk')
    await says(/^No alcohol waits until Monday/)
    await press('OK')
    expect(screen.queryByText(/waits until Monday/)).toBeNull()
    first.unmount()
    render(<App />)
    await button('Card details')
    expect(screen.queryByText(/waits until Monday/)).toBeNull()
  })

  it('does not say again what the review said about it', async () => {
    const walk = await take('lib:walk')
    await ok({ type: 'planCard', week: date(8), challengeId: 'lib:read' })
    for (let d = 1; d <= 7; d++) {
      at(d)
      await ok({ type: 'checkIn', runId: walk, date: date(d) })
    }
    await ok({ type: 'reviewWeek', weeks: [date(1)], decisions: [{ runId: walk, next: 'keepGoing' }] })
    at(8)
    render(<App />)
    await button('Done for today')
    expect(screen.queryByText(/waits until Monday/)).toBeNull()
  })

  it('says that stop-smoking medicines are fine', async () => {
    await take('lib:smoking')
    render(<App />)
    await says(/Patches, gum and other stop-smoking medicines are fine/)
  })
})

/** Full weeks, each reviewed on the day after its last one. Returns the next week's day 1. */
async function goodWeeks(runId: string, weeks: number) {
  for (let w = 0; w < weeks; w++) {
    for (let d = 1; d <= 7; d++) {
      at(w * 7 + d)
      await ok({ type: 'checkIn', runId, date: today() })
    }
    at(w * 7 + 8)
    const habit = w === 9
    await ok({ type: 'reviewWeek', weeks: [date(w * 7 + 1)], decisions: [{ runId, next: habit ? 'keep' : 'keepGoing', ...(habit && { habitScore: 4 }) }] })
  }
  return weeks * 7 + 1
}
const today = () => {
  const d = new Date()
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}
describe('the stack', () => {
  it('leaves out how many good weeks are left: the window after a good week says it (D83)', async () => {
    await take('lib:walk')
    render(<App />)
    await screen.findByRole('button', { name: 'Done for today' })
    expect(screen.queryByText(/more good week/)).toBeNull()
  })

  it('puts the newest card in front and brings a strip forward with its own controls', async () => {
    const walk = await take('lib:walk')
    const next = await goodWeeks(walk, 4)
    await take('lib:journal')
    at(next)
    render(<App />)
    expect(await screen.findByLabelText('Write it here')).toBeTruthy()
    await press(/Go for a walk.*Show this card\./)
    expect(screen.queryByLabelText('Write it here')).toBeNull()
    // The older strip is now the journal, with its own check.
    await press('Done for today: Write a journal')
    await says('Done. 1 of 7.')
    expect((await checkIns()).filter((c) => c.date === today())).toHaveLength(1)
  })

  it('asks about a kept habit once a week', async () => {
    const walk = await take('lib:walk')
    await ok({ type: 'planCard', week: date(71), challengeId: 'lib:journal' })
    const next = await goodWeeks(walk, 10)
    // Walk is kept, so the planned card has started (D25).
    const journal = `run:${date(71)}:lib:journal`
    // Nothing is open, so no other news stands in the way.
    for (let d = next; d < next + 7; d++) {
      at(d)
      await ok({ type: 'checkIn', runId: journal, date: today() })
    }
    at(next + 7, '09:00')
    const first = render(<App />)
    await says('Last week is ready')
    none('Still doing it')
    first.unmount()
    await ok({ type: 'reviewWeek', weeks: [date(next)], decisions: [{ runId: journal, next: 'keepGoing' }] })
    render(<App />)
    await press('Still doing it')
    await says('Good to hear.')
    await vi.waitFor(() => expect(screen.queryByText('A kept habit')).toBeNull())
  }, 20_000)
})

describe('card details (D40)', () => {
  it('asks for the detail before the first check-in, and no reminder or count ever holds it', async () => {
    await take('lib:pray')
    render(<App />)
    const field = await screen.findByLabelText('Which prayer')
    await says('One thing first')
    await says('Which prayer, or what time? Only you see it.')
    none('Done for today')
    none('Not today')
    const before = await loadState()
    fireEvent.change(field, { target: { value: 'Compline' } })
    await press('Save')
    await press('Done for today')
    await says('Done for today. See you tomorrow.')
    const after = await loadState()
    expect(after.runs[0]!.detail).toBe('Compline')

    at(2)
    const today = engine.todayView(after, new Date())
    expect(
      JSON.stringify([reminderText(today, true), reminderTimes(after, now()), countUsage(before, after)]),
    ).not.toContain('Compline')
  })
})

it('shows the safety question for next week as soon as the detail is saved', async () => {
  await take('lib:pray')
  await ok({ type: 'planCard', week: date(8), challengeId: 'lib:alcohol' })
  render(<App />)
  const field = await screen.findByLabelText('Which prayer')
  none('Answer the safety question')
  fireEvent.change(field, { target: { value: 'Compline' } })
  await press('Save')
  await button('Answer the safety question')
})

it('asks for a bedtime with a time field', async () => {
  await take('lib:same-bedtime')
  render(<App />)
  await says('One thing first')
  const field = await screen.findByLabelText<HTMLInputElement>('What time is your bedtime?')
  expect(field.type).toBe('time')
  fireEvent.change(field, { target: { value: '22:30' } })
  await press('Save time')
  await vi.waitFor(async () => expect((await loadState()).runs[0]!.detail).toBe('22:30'))
})

describe('a deleted own card', () => {
  it('stays in the year, with name and suit, after it is saved', async () => {
    const amount = { text: 'ten', activeDays: 7 as const }
    await ok({
      type: 'saveOwn',
      challenge: {
        suit: 'mind', name: 'Sketch', title: 'Sketch', standard: amount, light: amount, checkType: 'tap', topics: [],
        food: false, workout: false, evening: false, boonCover: true,
      },
    })
    const challengeId = (await loadState()).own[0]!.id
    const runId = await take(challengeId)
    await ok({ type: 'checkIn', runId, date: date(1) })
    await ok({ type: 'stopRun', runId })
    await ok({ type: 'deleteOwn', id: challengeId })
    const year = engine.yearView(await loadState(), new Date())
    expect(year.challenges).toMatchObject([{ challenge: { title: 'Sketch', suit: 'mind' } }])
    expect(year.details[0]!.cards).toMatchObject([{ challenge: { title: 'Sketch', suit: 'mind' }, count: 1 }])
  })
})

describe('KeptChecks', () => {
  it('offers to bring a kept habit back, until “Not now”', () => {
    const today = {
      keptDue: [], weekIndex: 3, bringBack: [{ runId: 'r', challengeId: 'lib:walk', title: 'Go for a walk' }],
    } as unknown as TodayView
    render(
      <NavProvider>
        <KeptChecks today={today} />
      </NavProvider>,
    )
    expect(screen.getByText('You said not really, and that happens. Want the card back from Monday? It stays kept until you say yes.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Bring it back' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText(/can have its card again/)).toBeNull()
  })

  it('renders nothing when nothing is due', () => {
    const { container } = render(
      <NavProvider>
        <KeptChecks today={{ keptDue: [], bringBack: [] } as unknown as TodayView} />
      </NavProvider>,
    )
    expect(container.querySelector('.td-kept')).toBeNull()
  })
})

describe('pause', () => {
  it('shows the paused card and comes back early', async () => {
    await take('lib:walk')
    await ok({ type: 'startPause', kind: 'holiday', from: date(1), backOn: date(6) })
    render(<App />)
    await says(/Paused until Saturday 9 January/)
    none('Done for today')
    await press('Come back early')
    await button('Done for today')
  })
})

describe('card details', () => {
  it('switches to light now, says what changes and keeps the days done', async () => {
    const walk = await take('lib:walk')
    await ok({ type: 'checkIn', runId: walk, date: date(1) })
    at(2)
    render(<App />)
    await press('Card details')
    await says(/earns no boon/)
    await press('Switch to the light version')
    await says('Light version it is.')
    const state = await loadState()
    expect(state.runWeeks[0]).toMatchObject({ level: 'light', switchedToLight: true })
    expect(await checkIns()).toHaveLength(1)
  })

  it('saves another amount for next week and the cue with its time', async () => {
    await take('lib:walk')
    render(<App />)
    await press('Card details')
    fireEvent.click(await screen.findByRole('radio', { name: 'My own' }))
    fireEvent.change(screen.getByLabelText('Your amount, in words'), { target: { value: '45 minutes' } })
    await press('Save the amount')
    await says(/From next week: My own, 45 minutes/)
    fireEvent.change(screen.getByLabelText('I’ll do it after…'), { target: { value: 'After lunch' } })
    fireEvent.change(screen.getByLabelText('Reminder time'), { target: { value: '13:00' } })
    await press('Save the cue')
    await act(() => vi.waitFor(async () => expect((await loadState()).runs[0]!.cue).toEqual({ text: 'After lunch', time: '13:00' })))
  })

  it('swaps the card of this week, until its first check-in (D23)', async () => {
    const walk = await take('lib:walk')
    const first = render(<App />)
    await press('Card details')
    await press('Swap for another card')
    await says('Here’s another card.')
    const [run] = (await loadState()).runs.filter((r) => r.state === 'active')
    expect(run!.id).not.toBe(walk)
    expect(run!.startedOn).toBe(date(1))
    first.unmount()

    at(1, '23:00')
    await ok({ type: 'checkIn', runId: run!.id, date: date(1) })
    render(<App />)
    await press('Card details')
    await button('Stop this card')
    none('Swap for another card')
  })

  it('stops a card only after asking', async () => {
    await take('lib:walk')
    render(<App />)
    await press('Card details')
    await press('Stop this card')
    await press('Keep it')
    expect((await loadState()).runs[0]!.state).toBe('active')
    await press('Stop this card')
    await press('Stop it')
    await says('Card stopped.')
    expect((await loadState()).runs[0]!.state).toBe('finished')
  })
})

describe('the safety question after a pause', () => {
  /** A card taken on Monday, a pause on Tuesday, and now it is Wednesday. */
  async function afterPause(challengeId: string) {
    const runId = await take(challengeId)
    at(2)
    await ok({ type: 'startPause', kind: 'health', from: date(2), backOn: date(3) })
    at(3)
    render(<App />)
    return runId
  }

  it('waits for the answer before the card goes on', async () => {
    await afterPause('lib:overnight-fast')
    await says('Answer the safety question first. Then you can check in.')
    none('Done for today')
    await press('Answer the safety question')
    await press('None of these. I know the risk')
    await button('Done for today')
    none('Answer the safety question')
    expect((await loadState()).clearances).toHaveLength(1)
  })

  it('stops and hides a card that is not suitable, and keeps the advice on screen', async () => {
    const fast = await afterPause('lib:overnight-fast')
    await press('Answer the safety question')
    await press('Yes, or I’m not sure')
    await screen.findByRole('heading', { name: 'This one isn’t for you' })
    await says('Please don’t fast. A doctor can tell you what is safe for you.')
    await vi.waitFor(async () => expect((await loadState()).settings.hiddenChallenges).toEqual(['lib:overnight-fast']))
    const { runs } = await loadState()
    expect(runs.find((r) => r.id === fast)!.state).toBe('finished')
    // Nothing was checked in, so another card takes the week (D52).
    expect(runs.filter((r) => r.state === 'active')).toHaveLength(1)
    expect(uncounted).toHaveBeenCalledWith('lib:overnight-fast')
    await says('Please don’t fast. A doctor can tell you what is safe for you.')
    await press('Back to today')
  })

  it('names the card, says why it asks again, and can be answered later (D32)', async () => {
    await afterPause('lib:overnight-fast')
    await press('Answer the safety question')
    await screen.findByRole('dialog', { name: 'Welcome back' })
    await says(/^Before .* carries on$/)
    await says('Much can change during a pause, so we ask again. Your answer isn’t saved.')
    await press('Ask me later')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await button('Answer the safety question')
    expect((await loadState()).clearances).toHaveLength(0)
  })
})

describe('after a pause (D33)', () => {
  it('suggests the light version, and keeping it as it is holds over the Monday', async () => {
    await take('lib:walk')
    at(5)
    await ok({ type: 'startPause', kind: 'health', from: date(5), backOn: date(6) })
    at(6)
    const first = render(<App />)
    // The open days of the week come first.
    await press('Leave them')
    await says('A lighter first week helps: 10 minutes. This week then earns no boon.')
    await button('Go lighter')
    await press('Keep it as it is')
    first.unmount()
    at(8)
    render(<App />)
    await says('Last week is ready')
    expect(screen.queryByText('Good to have you back')).toBeNull()
  })
})
