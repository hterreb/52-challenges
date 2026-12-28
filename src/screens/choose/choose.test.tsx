import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Challenge } from '../../domain/types'
import { NavProvider, useNav } from '../../nav'
import { App } from '../../App'
import { safetyChecks } from '../../domain/safety'
import { countUsage } from '../../net/usage'
import { dispatch, eraseEverything, loadState, observeCommands, saveDevice } from '../../store'
import { setClock } from '../../test/clock'
import { ChooseSheet, OwnSheet } from '.'

const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const heading = (name: string | RegExp, level = 1) => screen.findByRole('heading', { level, name })
const setUp = () =>
  dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
const offered = () => document.querySelector('.ch-preview .ui-card-title')!.textContent!

function Show({ sheet }: { sheet: React.ReactNode }) {
  useNav()
  return sheet
}
const show = (sheet: React.ReactNode) =>
  render(
    <NavProvider>
      <Show sheet={sheet} />
    </NavProvider>,
  )

const own = (title: string): Omit<Challenge, 'id' | 'source'> => ({
  suit: 'body', name: title, title, standard: { text: '10 minutes', activeDays: 7 }, light: { text: '5 minutes', activeDays: 7 },
  checkType: 'tap', topics: [], food: false, workout: false, evening: false, boonCover: true,
})

beforeEach(async () => {
  setClock()
  await eraseEverything()
  await setUp()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('choosing a card', () => {
  it('takes the suggestion with the chosen level, cue and time', async () => {
    render(<App />)
    await heading('Your card this week')
    await screen.findByRole('button', { name: 'Take this card' })
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Something else' }))
    fireEvent.change(screen.getByLabelText('After what?'), { target: { value: 'after my coffee' } })
    fireEvent.change(screen.getByLabelText('Reminder time (optional)'), { target: { value: '08:15' } })
    await tap('Take this card')
    await waitFor(async () => expect((await loadState()).runs).toHaveLength(1))
    expect((await loadState()).runs[0]).toMatchObject({ level: 'light', cue: { text: 'After my coffee', time: '08:15' } })
  })

  it('takes an own number', async () => {
    show(<ChooseSheet challengeId="lib:meditate" />)
    fireEvent.click(await screen.findByRole('radio', { name: 'My own number' }))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '7' } })
    await tap('Take this card')
    await waitFor(async () => expect((await loadState()).runs[0]?.ownAmount).toMatchObject({ target: 7, text: '7 minutes' }))
  })

  it('takes the detail a card asks for along with it (D40)', async () => {
    show(<ChooseSheet challengeId="lib:pray" />)
    fireEvent.change(await screen.findByLabelText('Which prayer'), { target: { value: 'Compline' } })
    await tap('Take this card')
    await waitFor(async () => expect((await loadState()).runs[0]?.detail).toBe('Compline'))
  })

  it('offers no more than four days for an own workout (D30)', async () => {
    show(<OwnSheet />)
    fireEvent.change(await screen.findByLabelText('What will you do, or go without?'), { target: { value: 'Gym workout' } })
    expect(await screen.findByText('A workout card has four active days at most.')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: '5' })).toBeNull()
  })

  it('swaps to another card', async () => {
    render(<App />)
    await screen.findByRole('button', { name: 'Swap' })
    const first = offered()
    await tap('Swap')
    await waitFor(() => expect(offered()).not.toBe(first))
  })

  it('hides a card, and can undo it', async () => {
    render(<App />)
    await screen.findByRole('button', { name: 'Hide' })
    const first = offered()
    await tap('Hide')
    expect(await screen.findByText(`${first} is hidden`)).toBeTruthy()
    await waitFor(() => expect(offered()).not.toBe(first))
    expect((await loadState()).settings.hiddenChallenges).toHaveLength(1)
    await tap('Undo')
    await waitFor(() => expect(offered()).toBe(first))
    expect((await loadState()).settings.hiddenChallenges).toEqual([])
  })

  it('says why another card cannot be added yet, and offers something', async () => {
    await dispatch({ type: 'takeCard', challengeId: 'lib:walk', level: 'standard' })
    show(<ChooseSheet />)
    expect(await screen.findByText(/4 more good weeks/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Write my own' })).toBeTruthy()
  })

  it('says when the card starts', async () => {
    show(<ChooseSheet challengeId="lib:walk" />)
    expect(await screen.findByText('It starts today.')).toBeTruthy()
  })

  it('starts on the next Monday on every other day (D22), and waits until then', async () => {
    setClock('2027-01-05')
    render(<App />)
    expect(await screen.findByText('It starts on Monday 11 January.')).toBeTruthy()
    await tap('Take this card')
    await heading('Your next week')
    expect(screen.getByText(/It starts on Monday 11 January\. There’s nothing to check in until then/)).toBeTruthy()
    expect((await loadState()).runs[0]!.startedOn).toBe('2027-01-11')
  })

  it('shows seven days for every card, also with fewer active days (D50)', async () => {
    show(<ChooseSheet challengeId="lib:work-out" />)
    await screen.findByRole('button', { name: 'Take this card' })
    expect(document.querySelectorAll('.ch-preview .ui-pip')).toHaveLength(7)
  })

  it('does not show success when nothing is saved', async () => {
    render(<App />)
    await screen.findByRole('button', { name: 'Take this card' })
    vi.spyOn(await import('../../domain/engine').then((m) => m.engine), 'reduce').mockReturnValue({ ok: false, reason: 'invalidInput' })
    await tap('Take this card')
    expect((await screen.findByRole('alert')).textContent).toContain('Please fill in')
    expect(screen.queryByText(/Card taken/)).toBeNull()
  })
})

describe('safety checks', () => {
  const take = async (id: string, light = false) => {
    show(<ChooseSheet challengeId={id} />)
    await screen.findByRole('button', { name: 'Take this card' })
    if (light) fireEvent.click(screen.getByRole('radio', { name: 'Light' }))
    await tap('Take this card')
  }

  it.each(['lib:alcohol', 'lib:overnight-fast'])('%s: asks before taking the light version too', async (id) => {
    await take(id, true)
    await heading('Before you start', 2)
    expect((await loadState()).runs).toEqual([])
    const answers = ['None of these', 'Yes, or I’m not sure'].map((name) => screen.getByRole('button', { name }))
    expect(new Set(answers.map((b) => b.className)).size).toBe(1)
    fireEvent.click(answers[0]!)
    await waitFor(async () => expect((await loadState()).runs[0]?.level).toBe('light'))
  })

  it('“yes” gives the doctor advice, the emergency number and support, and only hides the card', async () => {
    const log = vi.spyOn(console, 'log')
    await take('lib:alcohol')
    const before = location.href
    await tap('Yes, or I’m not sure')
    await heading('Talk to a doctor first', 2)
    expect(screen.getByRole('link', { name: 'Call 999' }).getAttribute('href')).toBe('tel:999')
    expect(screen.getByText('Drinkline')).toBeTruthy()
    await waitFor(async () => expect((await loadState()).settings.hiddenChallenges).toEqual(['lib:alcohol']))
    const state = await loadState()
    expect(state.runs).toEqual([])
    expect(JSON.stringify(state)).not.toMatch(/answer|symptom|not sure/i)
    expect(location.href).toBe(before)
    expect(log).not.toHaveBeenCalled()

    await tap('Choose another card')
    await screen.findByRole('button', { name: 'Take this card' })
    expect(offered()).not.toBe('No alcohol')
  })

  it('uses general advice and no number for other countries', async () => {
    await dispatch({ type: 'updateSettings', patch: { country: 'other' } })
    await take('lib:alcohol')
    await tap('Yes, or I’m not sure')
    expect(await screen.findByText('Call your local emergency number.')).toBeTruthy()
    expect(screen.getByText(/Talk to a doctor\. In an emergency/)).toBeTruthy()
  })

  it('workouts only advise', async () => {
    await take('lib:work-out')
    await tap('Yes, or I’m not sure')
    await heading('Speak to a doctor first', 2)
    expect((await loadState()).settings.hiddenChallenges).toEqual([])
    await tap('Take this card')
    await waitFor(async () => expect((await loadState()).runs).toHaveLength(1))
  })

  it('smoking shows the local service and what does not break the week', async () => {
    await take('lib:smoking')
    expect(await screen.findByText(/Patches, gum and other stop-smoking medicines are fine/)).toBeTruthy()
    expect(screen.getByText(/NHS Local Stop Smoking Services/)).toBeTruthy()
    expect((await loadState()).runs).toEqual([])
    await tap('Take this card')
    await waitFor(async () => expect((await loadState()).runs).toHaveLength(1))
  })

  it('asks when an own amount brings in alcohol', async () => {
    show(<ChooseSheet challengeId="lib:tidy" />)
    fireEvent.click(await screen.findByRole('radio', { name: 'My own amount' }))
    fireEvent.change(screen.getByLabelText('My amount'), { target: { value: 'No wine' } })
    await tap('Take this card')
    expect(await screen.findByRole('heading', { name: 'Going without alcohol' })).toBeTruthy()
  })

  it('does not count the card that such a check puts away (D44)', async () => {
    await saveDevice({ usageConsent: true })
    const counted: string[] = []
    observeCommands((before, after) => counted.push(...countUsage(before, after).map((c) => c.key)))
    show(<ChooseSheet challengeId="lib:tidy" />)
    fireEvent.click(await screen.findByRole('radio', { name: 'My own amount' }))
    fireEvent.change(screen.getByLabelText('My amount'), { target: { value: 'No wine' } })
    await tap('Take this card')
    await tap(safetyChecks.alcohol.answers!.some)
    await waitFor(async () => expect((await loadState()).settings.hiddenChallenges).toEqual(['lib:tidy']))
    expect(counted).toEqual([])
    observeCommands(undefined)
  })
})

describe('write your own', () => {
  const write = async (title: string) => {
    fireEvent.change(await screen.findByLabelText('What will you do, or go without?'), { target: { value: title } })
    fireEvent.change(screen.getByLabelText('Standard'), { target: { value: '15 minutes' } })
    fireEvent.change(screen.getByLabelText('Light'), { target: { value: '5 minutes' } })
    await tap('Save card')
  }

  it('saves the card, then offers it with the cue', async () => {
    show(<OwnSheet />)
    fireEvent.click(await screen.findByRole('radio', { name: 'Dinner' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Go without' }))
    await write('Practise guitar')
    await tap('Take this card')
    await waitFor(async () => expect((await loadState()).runs[0]?.cue).toEqual({ text: 'After dinner' }))
    expect((await loadState()).own[0]).toMatchObject({ title: 'Practise guitar', suit: 'without', evening: true, checkType: 'tap' })
  })

  it('shows the safety check for words about alcohol', async () => {
    show(<OwnSheet />)
    await write('No beer')
    await tap('Take this card')
    expect(await screen.findByRole('heading', { name: 'Going without alcohol' })).toBeTruthy()
    expect((await loadState()).runs).toEqual([])
  })

  it.each([
    ['Lose weight', 'We can’t save this one'],
    ['Fast for 16 hours', '12 hours is the most'],
  ])('explains kindly why “%s” cannot be saved', async (title, explanation) => {
    show(<OwnSheet />)
    await write(title)
    const box = await screen.findByRole('alert')
    expect(box.textContent).toContain(explanation)
    expect(within(box).getByText('Beat helpline, England')).toBeTruthy()
    expect((await loadState()).own).toEqual([])
  })

  it('saves a card with a number to reach', async () => {
    show(<OwnSheet />)
    fireEvent.change(await screen.findByLabelText('What will you do, or go without?'), { target: { value: 'Drink water' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Reach a number' }))
    fireEvent.change(screen.getByLabelText('What are you counting?'), { target: { value: 'glasses' } })
    await tap('Save card')
    await waitFor(async () => expect((await loadState()).own[0]?.standard).toEqual({ text: '20 glasses', activeDays: 7, target: 20, unit: 'glasses' }))
  })

  const made = async () => {
    await dispatch({ type: 'saveOwn', challenge: own('Practise guitar') })
    return (await loadState()).own[0]!.id
  }

  it('edits a card', async () => {
    show(<OwnSheet challengeId={await made()} />)
    fireEvent.change(await screen.findByDisplayValue('Practise guitar'), { target: { value: 'Practise piano' } })
    await tap('Save card')
    await waitFor(async () => expect((await loadState()).own.map((c) => c.title)).toEqual(['Practise piano']))
  })

  it('deletes a card after asking', async () => {
    show(<OwnSheet challengeId={await made()} />)
    await tap('Delete card')
    await tap('Yes, delete it')
    await waitFor(async () => expect((await loadState()).own).toEqual([]))
  })

  it('says why a running card cannot be deleted', async () => {
    const id = await made()
    await dispatch({ type: 'takeCard', challengeId: id, level: 'standard' })
    show(<OwnSheet challengeId={id} />)
    await tap('Delete card')
    await tap('Yes, delete it')
    expect((await screen.findByRole('alert')).textContent).toContain('This card is running')
  })
})
