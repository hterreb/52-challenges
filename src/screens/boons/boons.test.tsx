import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { NavProvider } from '../../nav'
import { safetyChecks } from '../../domain/safety'
import { eraseEverything, loadState } from '../../store'
import { begin, check, day, goodWeeks, ok, on, week } from '../review/seed'
import { BoonsSheet } from '.'

beforeEach(eraseEverything)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const show = () => render(<NavProvider><BoonsSheet /></NavProvider>)
const press = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const pick = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('radio', { name }))
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const balance = async () => (await loadState()).boons.reduce((sum, b) => sum + b.amount, 0)
const pauses = async () => (await loadState()).pauses.filter((p) => !p.deleted)

it('shows the badges, and how to earn the others (D91)', async () => {
  const walk = await begin()
  render(<App />)
  await press(/boons?\. Open boons and badges/)
  const badges = await screen.findByRole('region', { name: '0 badges' })
  expect(within(badges).getAllByRole('listitem')).toHaveLength(9)
  within(badges).getByText('Four good weeks with one card.')
  cleanup()

  await goodWeeks([walk], 1, 1)
  show()
  const earned = within(await screen.findByRole('region', { name: '1 badge' })).getAllByRole('listitem')
  expect(earned[0]!.textContent).toMatch(/^First full week.*January 2027$/)
  expect(earned).toHaveLength(9)
})

describe('swapping a card for a boon (D62)', () => {
  const sees = (text: string | RegExp) => screen.findByText(text)
  const open = async () => {
    render(<App />)
    await press(/boons?\. Open boons and badges/)
    await pick(/^Swap “Go for a walk”/)
    await press('Choose the new card')
    await sees(/The week still counts, but it earns no boon/)
  }

  it('brings the new card for the rest of the week and keeps the days', async () => {
    await check(await begin(), 1, 2)
    on(3)
    await open()
    await press(/^Morning stretch/)
    await press('Swap for 1 boon')
    await sees('Swapped. Your days so far stay.')
    expect(await balance()).toBe(0)
    const { runs } = await loadState()
    expect(runs.find((r) => r.state === 'active')).toMatchObject({ challengeId: 'lib:morning-stretch', takesOver: 'run:2027-01-04:lib:walk' })
  })

  it('asks the safety question before the boon is spent, and puts the card away if it does not fit', async () => {
    await check(await begin(), 1, 2)
    on(3)
    await open()
    await press(/^No alcohol/)
    await press('Swap for 1 boon')
    await screen.findByRole('dialog', { name: 'Before you swap' })
    expect(await balance()).toBe(1)
    await press(safetyChecks.alcohol.answers!.some)
    await screen.findByRole('dialog', { name: safetyChecks.alcohol.advice!.title })
    await waitFor(async () => expect((await loadState()).settings.hiddenChallenges).toEqual(['lib:alcohol']))
    expect(await balance()).toBe(1)
    await press('Choose another card')
    await sees(/The week still counts, but it earns no boon/)
    expect(screen.queryByRole('button', { name: /^No alcohol/ })).toBeNull()
  })

  it('swaps after the safety question was passed', async () => {
    await check(await begin(), 1, 2)
    on(3)
    await open()
    await press(/^No alcohol/)
    await press('Swap for 1 boon')
    await press(safetyChecks.alcohol.answers!.none)
    await sees('Swapped. Your days so far stay.')
    expect((await loadState()).runs.find((r) => r.state === 'active')).toMatchObject({ challengeId: 'lib:alcohol' })
  })

  it('says so when there is no boon', async () => {
    const run = await begin()
    await check(run, 2)
    on(3)
    await ok({ type: 'coverDay', runId: run, date: day(1) })
    show()
    await pick(/^Swap “Go for a walk”/)
    await sees('That needs 1 boon and you hold none. You earn one for every full week.')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Choose the new card' }).disabled).toBe(true)
  })
})

describe('boons sheet', () => {
  it('covers any missed day, not only yesterday', async () => {
    const run = await begin()
    await goodWeeks([run], 1, 1)
    await check(run, 10)
    on(11)
    show()
    await pick('Cover Monday 11 January')
    await press('Cover for 1 boon')
    await waitFor(async () => expect((await loadState()).boons.map((b) => b.date)).toContain(day(8)))
    expect(await balance()).toBe(1)
    await waitFor(() => expect(screen.queryByRole('radio', { name: 'Cover Monday 11 January' })).toBeNull())
    expect(screen.getByRole('radio', { name: 'Cover Tuesday 12 January' })).toBeTruthy()
  })

  it('restarts the week of a card for one boon, however many days were missed (D67)', async () => {
    const run = await begin()
    on(4)
    show()
    await pick('Restart this week')
    await screen.findByText(/The missed days stop counting/)
    await press('Restart for 1 boon')
    await screen.findByText('Your week starts again today.')
    expect(await balance()).toBe(0)
    expect((await loadState()).boons.filter((b) => b.runId === run).map((b) => b.date)).toEqual([day(1), day(2), day(3)])
  })

  it('updates the holiday price with the dates and says when the balance is too low', async () => {
    await begin()
    on(2)
    show()
    await pick('Holiday pause')
    await screen.findByRole('button', { name: 'Pause for 1 boon' })
    set('Back on', day(12))
    await screen.findByText('That needs 2 boons and you hold 1. You earn one for every full week.')
    expect((screen.getByRole('button', { name: 'Pause for 2 boons' }) as HTMLButtonElement).disabled).toBe(true)
    set('Back on', day(18))
    await screen.findByText('A holiday pause can be 14 days at most.')
    set('Back on', day(9))
    await press('Pause for 1 boon')
    await waitFor(async () => expect(await pauses()).toMatchObject([{ kind: 'holiday', from: day(2), backOn: day(9) }]))
    expect(await balance()).toBe(0)
  })

  it('starts a health pause for free with no end, and ends it', async () => {
    await begin()
    on(2)
    show()
    await pick('Health pause')
    await press('Pause for free')
    await waitFor(async () => expect((await pauses())[0]).toMatchObject({ kind: 'health', from: day(2) }))
    expect((await pauses())[0]!.backOn).toBeUndefined()
    await press('Come back early')
    await waitFor(async () => expect((await pauses())[0]!.backOn).toBe(day(2)))
    expect(await balance()).toBe(1)
  })

  it('says when a pause starts tomorrow, and offers no second one', async () => {
    const run = await begin()
    await check(run, 2)
    show()
    await pick('Health pause')
    await screen.findByText('Today is already done, so the pause starts tomorrow.')
    await press('Pause for free')
    await screen.findByText('Planned from Wednesday 6 January.')
    expect(screen.queryByRole('radio', { name: /pause/ })).toBeNull()
  })

  it('says what comes back before a two-week holiday is ended early (D28)', async () => {
    const run = await begin()
    await goodWeeks([run], 1, 1)
    on(9)
    await ok({ type: 'startPause', kind: 'holiday', from: day(9), backOn: day(23) })
    on(10)
    show()
    await screen.findByText('Come back now and 1 boon comes back.')
    await press('Come back early')
    await screen.findByText('Pause ended. Good to have you back. 1 boon comes back.')
    expect(await balance()).toBe(1)
  })

  it('cancels a planned pause and gives the boon back', async () => {
    await begin()
    on(2)
    await ok({ type: 'startPause', kind: 'holiday', from: day(5), backOn: day(8) })
    show()
    await screen.findByText('Planned from Friday 8 January until Monday 11 January.')
    await press('Cancel this pause')
    await waitFor(async () => expect(await pauses()).toEqual([]))
    expect(await balance()).toBe(1)
  })

  it('covers a day of a week that waits for its review, and can pause meanwhile (D27, D47)', async () => {
    const run = await begin()
    await check(run, ...week(1, 6))
    on(9)
    show()
    await pick('Cover Sunday 10 January')
    await press('Cover for 1 boon')
    await waitFor(async () => expect(await balance()).toBe(0))
    await pick('Health pause')
    await press('Pause for free')
    await waitFor(async () => expect(await pauses()).toHaveLength(1))
  })
})
