import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Challenge, SafetyKind } from '../../domain/types'
import { engine } from '../../domain/engine'
import { NavProvider, useNav } from '../../nav'
import { App } from '../../App'
import { library } from '../../domain/library'
import { safetyChecks } from '../../domain/safety'
import { countUsage } from '../../net/usage'
import { dispatch, eraseEverything, loadState, observeCommands, saveDevice } from '../../store'
import { MONDAY, setClock } from '../../test/clock'
import { setUpOnSunday, startCard } from '../../test/plan'
import { ChooseSheet, OwnSheet, WeekSheet } from '.'

const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const heading = (name: string | RegExp, level = 1) => screen.findByRole('heading', { level, name })
/** The card of the first week, as it is planned. */
const weekOf = async (monday: string) => (await loadState()).plan.find((w) => w.id === monday && !w.deleted)!
const planned = () => weekOf(MONDAY)
const isPlanned = (card: object, monday = MONDAY) => waitFor(async () => expect(await weekOf(monday)).toMatchObject(card))
/** The sheet of the first week, opened while it waits for its Monday. */
const openWeek = async () => {
  render(<App />)
  await tap('Change this card')
  await screen.findByRole('button', { name: 'Swap for another card' })
}
const shown = () => document.querySelector('dialog .ui-card-title')?.textContent
const rows = () => [...document.querySelectorAll('dialog .ch-pick b')].map((b) => b.textContent)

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
  await eraseEverything()
  await setUpOnSunday()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The amount step for a card in a week: picked from the card side, as in the Cards tab. */
const amountFor = async (id: string, week = 1) => {
  show(<ChooseSheet challengeId={id} />)
  await tap(new RegExp(`Week ${week} ·`))
  await screen.findByRole('button', { name: `Put it in week ${week}` })
}

describe('a week of the plan', () => {
  it('waits for its Monday (D22)', async () => {
    render(<App />)
    await heading('Starts Monday')
    expect(screen.getByText(/Your first card starts on Monday 4 January\. There’s nothing to do until then/)).toBeTruthy()
    expect((await loadState()).runs).toEqual([])
  })

  it('says why no card starts when a pause covers the whole next week (D28)', async () => {
    await dispatch({ type: 'startPause', kind: 'holiday', from: MONDAY, backOn: '2027-01-11' })
    render(<App />)
    await heading('Your next week')
    expect(screen.getByText(/Your pause covers next week, so no card starts then/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Change this card' })).toBeNull()
  })

  it('takes the chosen level, cue and time', async () => {
    const { challengeId } = await planned()
    await openWeek()
    await tap('Amount and cue')
    fireEvent.click(await screen.findByRole('radio', { name: 'Light' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Something else' }))
    fireEvent.change(screen.getByLabelText('After what?'), { target: { value: 'after my coffee' } })
    fireEvent.change(screen.getByLabelText('Reminder time (optional)'), { target: { value: '08:15' } })
    await tap('Put it in week 1')
    await isPlanned({ challengeId, chosen: true, level: 'light', cue: { text: 'After my coffee', time: '08:15' } })
    // On Monday it starts by itself.
    setClock()
    expect((await loadState()).runs).toMatchObject([{ challengeId, level: 'light', cue: { text: 'After my coffee', time: '08:15' } }])
  })

  it('keeps what is planned for a card until it is changed', async () => {
    const card = { challengeId: 'lib:meditate', level: 'own' as const, ownAmount: { text: '7 minutes', target: 7, unit: 'minutes' }, cue: { text: 'At the bus stop' } }
    await dispatch({ type: 'planCard', week: MONDAY, ...card })
    await openWeek()
    await tap('Amount and cue')
    await screen.findByText('Your cue: At the bus stop.')
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('7')
    const before = (await planned()).updatedAt
    setClock('2027-01-03', '12:01')
    await tap('Put it in week 1')
    await waitFor(async () => expect((await planned()).updatedAt).toBeGreaterThan(before))
    expect(await planned()).toMatchObject(card)
  })

  it('swaps the planned card for another one', async () => {
    await openWeek()
    const first = shown()
    const { challengeId } = await planned()
    await tap('Swap for another card')
    await waitFor(() => expect(shown()).not.toBe(first))
    expect((await planned()).challengeId).not.toBe(challengeId)
  })

  describe('a swap that brings a safety check asks it at once (D82)', () => {
    const FAR = '2027-03-01'
    /** Swaps until chance brings a card with this check, and leaves its question open. */
    const swapUntil = async (monday: string, kind: SafetyKind) => {
      show(<WeekSheet week={monday} />)
      for (let n = 0; n < 90; n++) {
        const before = (await weekOf(monday)).challengeId
        await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Swap for another card' }).disabled).toBe(false))
        await tap('Swap for another card')
        await waitFor(async () => expect((await weekOf(monday)).challengeId).not.toBe(before))
        const { challengeId } = await weekOf(monday)
        const card = library.find((c) => c.id === challengeId)
        if (card?.safety) await screen.findByText(safetyChecks[card.safety].intro)
        if (card?.safety === kind) return card
      }
      throw new Error(`Chance never brought ${kind}.`)
    }

    it('keeps the card after “none of these”, and asks again in the week before', async () => {
      const card = await swapUntil(FAR, 'fasting')
      screen.getByRole('heading', { name: card.title })
      screen.getByText('We ask again in the week before it starts.')
      expect((await weekOf(FAR)).chosen).toBeUndefined()
      await tap('None of these. I know the risk')
      await isPlanned({ challengeId: card.id, chosen: true }, FAR)
      expect((await weekOf(FAR)).cleared).toBeUndefined()
      await screen.findByText('There’s a short safety check before its Monday.')
    })

    it('needs no second question in the week before it starts', async () => {
      const card = await swapUntil(MONDAY, 'fasting')
      expect(screen.queryByText(/We ask again/)).toBeNull()
      await tap('None of these. I know the risk')
      await isPlanned({ challengeId: card.id, chosen: true, cleared: true })
      await waitFor(() => expect(shown()).toBe(card.title))
      expect(screen.queryByText(/short question/)).toBeNull()
    })

    it('puts the card away after “yes”, gives the advice, and shows what came instead', async () => {
      const card = await swapUntil(FAR, 'alcohol')
      await tap('Yes, or I’m not sure')
      await heading('Talk to a doctor first', 2)
      await waitFor(async () => expect((await loadState()).settings.hiddenChallenges).toEqual([card.id]))
      await tap('Choose another card')
      const { challengeId } = await weekOf(FAR)
      const instead = library.find((c) => c.id === challengeId)
      if (instead?.safety) await screen.findByText(safetyChecks[instead.safety].intro)
      else await waitFor(() => expect(shown()).toBe(instead!.title))
    })

    it('only advises for a workout, and the card can still be kept', async () => {
      const card = await swapUntil(FAR, 'workout')
      await tap('Yes, or I’m not sure')
      await heading('Speak to a doctor first', 2)
      await tap('Take this card')
      await isPlanned({ challengeId: card.id, chosen: true }, FAR)
      expect((await loadState()).settings.hiddenChallenges).toEqual([])
    })
  })

  it('takes a card from the library for this week', async () => {
    await openWeek()
    await tap('Choose a card')
    await heading('Choose for week 1', 2)
    await tap(/Meditate/)
    await tap('Put it in week 1')
    await isPlanned({ challengeId: 'lib:meditate', chosen: true })
  })

  it('takes a chosen card in the running week, until its first check-in (D23)', async () => {
    setClock()
    show(<WeekSheet week={MONDAY} />)
    await screen.findByRole('button', { name: 'Swap for another card' })
    // Its place in the year is fixed now.
    expect(screen.queryByRole('button', { name: 'Move to another week' })).toBeNull()
    await tap('Choose a card')
    await tap(/Meditate/)
    await tap('Put it in week 1')
    await waitFor(() => expect(shown()).toBe('Meditate'))
    const running = (await loadState()).runs.filter((r) => r.state === 'active')
    expect(running).toMatchObject([{ challengeId: 'lib:meditate', startedOn: MONDAY }])
    screen.getByRole('button', { name: 'Choose a card' })
    await dispatch({ type: 'checkIn', runId: running[0]!.id, date: MONDAY })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Choose a card' })).toBeNull())
  })

  it('lists neither hidden topics nor hidden cards to choose from, and filters by suit', async () => {
    await dispatch({ type: 'updateSettings', patch: { hiddenTopics: ['money'] } })
    await dispatch({ type: 'hideChallenge', challengeId: 'lib:walk' })
    await openWeek()
    await tap('Choose a card')
    await heading('Choose for week 1', 2)
    expect(rows()).toContain('Meditate')
    expect(rows()).not.toContain('Go for a walk')
    expect(rows().join()).not.toMatch(/spending/i)
    fireEvent.click(screen.getByRole('radio', { name: 'Body' }))
    expect(rows()).not.toContain('Meditate')
  })

  it('moves a card by changing places with another week', async () => {
    const [first, second] = [(await planned()).challengeId, (await weekOf('2027-01-11')).challengeId]
    await openWeek()
    await tap('Move to another week')
    await screen.findByText('It changes places with the card in that week.')
    await tap(/Week 2 ·/)
    await isPlanned({ challengeId: second })
    await isPlanned({ challengeId: first }, '2027-01-11')
  })

  it('fills in the time of a ready-made cue, and never overwrites a typed one', async () => {
    await openWeek()
    await tap('Amount and cue')
    const time = () => screen.getByLabelText<HTMLInputElement>('Reminder time (optional)')
    for (const [place, at] of [['Breakfast', '08:00'], ['Lunch', '13:00'], ['Work', '18:00'], ['Dinner', '19:30'], ['Something else', '']] as const) {
      fireEvent.click(await screen.findByRole('radio', { name: place }))
      expect(time().value).toBe(at)
    }
    fireEvent.change(time(), { target: { value: '07:15' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }))
    expect(time().value).toBe('07:15')
    await tap('Put it in week 1')
    await isPlanned({ cue: { text: 'After lunch', time: '07:15' } })
    // Opened again, another cue still leaves it.
    await tap('Amount and cue')
    fireEvent.click(await screen.findByRole('radio', { name: 'Dinner' }))
    expect(time().value).toBe('07:15')
  })

  it('asks for the bedtime with a time field', async () => {
    await amountFor('lib:same-bedtime')
    expect(screen.getByLabelText<HTMLInputElement>('What time is your bedtime?').type).toBe('time')
  })

  it('asks no “after what?” for an own “go without” card (D39)', async () => {
    show(<OwnSheet />)
    await screen.findByRole('radio', { name: 'Breakfast' })
    fireEvent.click(screen.getByRole('radio', { name: 'Go without' }))
    expect(screen.queryByRole('radio', { name: 'Breakfast' })).toBeNull()
  })

  it('goes back from “Write your own” to the cards for that week', async () => {
    await openWeek()
    await tap('Choose a card')
    await tap('Write your own card')
    await tap('Back')
    await heading('Choose for week 1', 2)
  })

  it('offers to change a pause that covers next week', async () => {
    await dispatch({ type: 'startPause', kind: 'holiday', from: MONDAY, backOn: '2027-01-11' })
    render(<App />)
    await tap('Change the pause')
    await heading(/boon/i, 2)
  })

  it('says so when every card is hidden, and brings them back from there', async () => {
    for (const { id } of library) await dispatch({ type: 'hideChallenge', challengeId: id })
    show(<ChooseSheet />)
    await screen.findByText('Every card is hidden. Bring some back below.')
    await tap('Unhide Go for a walk')
    await waitFor(() => expect(rows()).toEqual(['Go for a walk']))
  })

  it('hides a card for good, and can undo it', async () => {
    const { challengeId } = await planned()
    await openWeek()
    const first = shown()
    await tap('Hide this card for good')
    expect(await screen.findByText(`${first} is hidden`)).toBeTruthy()
    await waitFor(() => expect(shown()).not.toBe(first))
    expect((await loadState()).settings.hiddenChallenges).toEqual([challengeId])
    await tap('Undo')
    await waitFor(() => expect(shown()).toBe(first))
    await isPlanned({ challengeId })
    expect((await loadState()).settings.hiddenChallenges).toEqual([])
  })

  it('shows seven days for every card, also with fewer active days (D50)', async () => {
    await dispatch({ type: 'planCard', week: MONDAY, challengeId: 'lib:work-out', level: 'standard' })
    await openWeek()
    expect(document.querySelectorAll('dialog .ui-pip')).toHaveLength(7)
  })

  it('does not show success when nothing is saved', async () => {
    await openWeek()
    await tap('Amount and cue')
    await screen.findByRole('button', { name: 'Put it in week 1' })
    vi.spyOn(await import('../../domain/engine').then((m) => m.engine), 'reduce').mockReturnValue({ ok: false, reason: 'invalidInput' })
    await tap('Put it in week 1')
    expect((await screen.findByRole('alert')).textContent).toContain('Please fill in')
    expect(screen.queryByText(/is in week 1/)).toBeNull()
  })
})

describe('planning a card', () => {
  it('asks for the week first, then puts the card there', async () => {
    await amountFor('lib:meditate', 3)
    screen.getByText('Week 3, from Monday 18 January')
    await tap('Put it in week 3')
    await isPlanned({ challengeId: 'lib:meditate', chosen: true }, '2027-01-18')
  })

  it('takes an own number', async () => {
    await amountFor('lib:meditate')
    fireEvent.click(screen.getByRole('radio', { name: /Your own number/ }))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '7' } })
    await tap('Put it in week 1')
    await isPlanned({ challengeId: 'lib:meditate', ownAmount: { target: 7, text: '7 minutes' } })
  })

  it('takes the detail a card asks for along with it (D40)', async () => {
    await amountFor('lib:pray')
    fireEvent.change(screen.getByLabelText('Which prayer'), { target: { value: 'Compline' } })
    await tap('Put it in week 1')
    await isPlanned({ challengeId: 'lib:pray', detail: 'Compline' })
  })

  it('suggests a limit for the spending card (D71)', async () => {
    await amountFor('lib:spending')
    expect(screen.getByText(/Easy: €20 or \$20 a day\. Hard: 10\. Extreme: 0\./)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Your limit'), { target: { value: '0' } })
    await tap('Put it in week 1')
    await isPlanned({ challengeId: 'lib:spending', detail: '0' })
  })

  it('asks no “after what?” for a card that is checked in the evening', async () => {
    await amountFor('lib:alcohol')
    expect(screen.queryByText('I’ll do it after…')).toBeNull()
  })

  it('offers no more than four days for an own workout (D30)', async () => {
    show(<OwnSheet />)
    fireEvent.change(await screen.findByLabelText('What will you do, or go without?'), { target: { value: 'Gym workout' } })
    expect(await screen.findByText('The other days are days off. Workouts: four at most.')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: '5' })).toBeNull()
  })

  it('does not offer a card that is running already', async () => {
    await startCard('lib:walk')
    show(<ChooseSheet />)
    await screen.findByRole('button', { name: 'Write your own card' })
    expect(rows()).not.toContain('Go for a walk')
  })
})

describe('safety checks for a planned card (D24)', () => {
  const plan = async (id: string) => {
    await amountFor(id)
    screen.getByText('There’s a short safety check before its Monday.')
    await tap('Put it in week 1')
    await isPlanned({ challengeId: id })
  }
  const askFromToday = async () => {
    cleanup()
    render(<App />)
    await tap('Answer the safety question')
  }

  it.each(['lib:alcohol', 'lib:overnight-fast'])('%s: asked from Today, and only that it is cleared is kept', async (id) => {
    await plan(id)
    expect((await planned()).cleared).toBeUndefined()
    await askFromToday()
    await heading('Before Monday', 2)
    expect(await screen.findByText(/Without an answer by Monday, another card takes the week/)).toBeTruthy()
    const answers = ['None of these. I know the risk', 'Yes, or I’m not sure'].map((name) => screen.getByRole('button', { name }))
    expect(new Set(answers.map((b) => b.className)).size).toBe(1)
    fireEvent.click(answers[0]!)
    await isPlanned({ challengeId: id, cleared: true })
    expect(JSON.stringify(await loadState())).not.toMatch(/none of these|not sure/i)
  })

  it('a card chosen in its own week runs, and can be checked in once the question is answered (D32)', async () => {
    setClock(MONDAY, '20:00')
    show(<WeekSheet week={MONDAY} />)
    await tap('Choose a card')
    await tap(/No alcohol/)
    await screen.findByText('There’s a short safety check before your first check-in.')
    await tap('Put it in week 1')
    await waitFor(() => expect(shown()).toBe('No alcohol'))
    cleanup()
    render(<App />)
    await screen.findByText('Answer the safety question first. Then you can check in.')
    expect(screen.queryByRole('button', { name: 'Done for today' })).toBeNull()
    await tap('Answer the safety question')
    await heading('Before you start', 2)
    screen.getByText('Your first check-in waits for the answer.')
    await tap('None of these. I know the risk')
    await screen.findByRole('button', { name: 'Done for today' })
  })

  it('“Ask me later” saves nothing', async () => {
    await plan('lib:alcohol')
    await askFromToday()
    const before = JSON.stringify(await loadState())
    await tap('Ask me later')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(JSON.stringify(await loadState())).toBe(before)
  })

  it('“yes” gives the doctor advice, the emergency number and support, and only hides the card', async () => {
    const log = vi.spyOn(console, 'log')
    await plan('lib:alcohol')
    await askFromToday()
    const before = location.href
    await tap('Yes, or I’m not sure')
    await heading('Talk to a doctor first', 2)
    expect(screen.getByRole('link', { name: 'Call 999' }).getAttribute('href')).toBe('tel:999')
    expect(screen.getByText('Drinkline')).toBeTruthy()
    await waitFor(async () => expect((await loadState()).settings.hiddenChallenges).toEqual(['lib:alcohol']))
    const instead = (await planned()).challengeId
    expect(instead).not.toBe('lib:alcohol')
    expect(JSON.stringify(await loadState())).not.toMatch(/answer|symptom|not sure/i)
    expect(location.href).toBe(before)
    expect(log).not.toHaveBeenCalled()
    // The week shows which card came instead, and lets the person choose another one.
    await tap('Choose another card')
    await heading('Week 1', 2)
    const { title } = engine.allChallenges(await loadState()).find((c) => c.id === instead)!
    expect(within(screen.getByRole('dialog')).getByRole('img', { name: new RegExp(title) })).toBeTruthy()
    screen.getByRole('button', { name: 'Choose a card' })
  })

  it('uses general advice and no number for other countries', async () => {
    await dispatch({ type: 'updateSettings', patch: { country: 'other' } })
    await plan('lib:alcohol')
    await askFromToday()
    await tap('Yes, or I’m not sure')
    expect(await screen.findByText('Call your local emergency number.')).toBeTruthy()
    expect(screen.getByText(/Talk to a doctor\. In an emergency/)).toBeTruthy()
  })

  it('workouts only advise', async () => {
    await plan('lib:work-out')
    await askFromToday()
    await tap('Yes, or I’m not sure')
    await heading('Speak to a doctor first', 2)
    await tap('Take this card')
    await isPlanned({ challengeId: 'lib:work-out', cleared: true })
    expect((await loadState()).settings.hiddenChallenges).toEqual([])
  })

  it('smoking shows the local service and what does not break the week', async () => {
    await plan('lib:smoking')
    await askFromToday()
    expect(await screen.findByText(/Patches, gum and other stop-smoking medicines are fine/)).toBeTruthy()
    expect(await screen.findByText(/NHS Local Stop Smoking Services/)).toBeTruthy()
    await tap('Take this card')
    await isPlanned({ challengeId: 'lib:smoking', cleared: true })
  })

  it('asks when an own amount brings in alcohol, and does not count the card that the check puts away (D44)', async () => {
    await saveDevice({ usageConsent: true })
    const counted: string[] = []
    observeCommands((before, after) => counted.push(...countUsage(before, after).map((c) => c.key)))
    await amountFor('lib:tidy')
    fireEvent.click(screen.getByRole('radio', { name: /Your own amount/ }))
    fireEvent.change(screen.getByLabelText('Your amount'), { target: { value: 'No wine' } })
    await tap('Put it in week 1')
    await isPlanned({ challengeId: 'lib:tidy', level: 'own' })
    await askFromToday()
    await heading(/^Next week: .*\. Going without alcohol$/, 3)
    counted.length = 0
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

  it('saves the card, then plans it in the chosen week with the cue', async () => {
    show(<OwnSheet />)
    fireEvent.click(await screen.findByRole('radio', { name: 'Dinner' }))
    await write('Practise guitar')
    await tap(/Week 2 ·/)
    await tap('Put it in week 2')
    await isPlanned({ cue: { text: 'After dinner' } }, '2027-01-11')
    expect((await loadState()).own[0]).toMatchObject({ title: 'Practise guitar', checkType: 'tap' })
  })

  it('asks the safety question for words about alcohol before the card starts', async () => {
    show(<OwnSheet />)
    await write('No beer')
    await tap(/Week 1 ·/)
    await tap('Put it in week 1')
    await isPlanned({ chosen: true })
    cleanup()
    render(<App />)
    await tap('Answer the safety question')
    expect(await screen.findByText(safetyChecks.alcohol.intro)).toBeTruthy()
    expect((await planned()).cleared).toBeUndefined()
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
    await startCard(id)
    show(<OwnSheet challengeId={id} />)
    await tap('Delete card')
    await tap('Yes, delete it')
    expect((await screen.findByRole('alert')).textContent).toContain('This card is running')
  })
})
