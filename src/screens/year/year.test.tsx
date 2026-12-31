import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { library } from '../../domain/library'
import { dispatch, eraseEverything, loadState } from '../../store'
import { MONDAY, setClock } from '../../test/clock'
import { setUpOnSunday, startCard } from '../../test/plan'
import { check, day, goodWeeks, ok, on, week } from '../review/seed'

const user = userEvent.setup()
afterEach(() => vi.useRealTimers())

beforeEach(async () => {
  await eraseEverything()
  await setUpOnSunday()
  await startCard('lib:walk')
  const [run] = (await loadState()).runs
  await dispatch({ type: 'checkIn', runId: run!.id, date: MONDAY })
})

it('gives every week a text, and shows the one you tap', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  const weeks = await screen.findAllByRole('button', { name: /^Week \d+:/ })
  expect(weeks).toHaveLength(52)
  expect(weeks[0]!.getAttribute('aria-label')).toBe('Week 1: This week, Go for a walk, Body, 4 January to 10 January 2027')
  expect(weeks[1]!.getAttribute('aria-label')).toMatch(/^Week 2: Recommended, \S/)
  screen.getByText('51 weeks left in 2027.')
  // This week is shown at first.
  screen.getByRole('region', { name: 'Week 1: This week' })

  await user.click(weeks[0]!)
  expect(screen.getByRole('region', { name: 'Week 1: This week' }).textContent).toContain(
    '20 minutes. 1 of 7 days so far.',
  )
  await user.click(weeks[1]!)
  expect(screen.getByRole('region', { name: 'Week 2: Recommended' }).textContent).toContain('Change this week')
  await user.click(screen.getByRole('button', { name: 'Week before' }))
  screen.getByRole('region', { name: 'Week 1: This week' })
})

it('lists the challenges, and leaves the badges to the boons (D91)', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await screen.findByText('0 good weeks')
  expect(screen.queryByRole('heading', { name: /badge/ })).toBeNull()
})

it('says what is open, empty and waiting for its review', async () => {
  // Week 1 has one check-in, week 2 has none.
  setClock('2027-01-19')
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  const labels = (await screen.findAllByRole('button', { name: /^Week \d+:/ })).map((b) => b.getAttribute('aria-label'))
  expect(labels.slice(0, 4)).toEqual([
    'Week 1: Review waiting, Go for a walk, Body, 4 January to 10 January 2027',
    'Week 2: Not finished, Go for a walk, Body, 11 January to 17 January 2027',
    'Week 3: This week, Go for a walk, Body, 18 January to 24 January 2027',
    expect.stringMatching(/^Week 4: Recommended, /),
  ])
  await user.click(screen.getByRole('button', { name: /^Week 2:/ }))
  expect(screen.getByRole('region', { name: 'Week 2: Not finished' }).textContent).toContain('0 of 7 days')
})

it('lists the next coming cards, more with each tap until the year is complete, and a week is changed from there (D90)', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  const list = await screen.findByRole('region', { name: 'Coming cards' })
  const rows = within(list).getAllByRole('button')
  // Three weeks and “Show more weeks”.
  expect(rows).toHaveLength(4)
  expect(rows[0]!.textContent).toContain('Week 2 · 11 January')
  await user.click(rows[0]!)
  await screen.findByRole('dialog', { name: 'Week 2' })
  screen.getByRole('button', { name: 'Move to another week' })
  await user.click(screen.getByRole('button', { name: 'Done' }))

  await user.click(within(list).getByRole('button', { name: 'Show more weeks' }))
  expect(within(list).getAllByRole('button')).toHaveLength(14)
  for (let i = 0; i < 4; i++) await user.click(within(list).getByRole('button', { name: 'Show more weeks' }))
  // Weeks 2 to 52, and nothing of the next year.
  expect(within(list).getAllByRole('button')).toHaveLength(51)
  expect(within(list).queryByRole('button', { name: 'Show more weeks' })).toBeNull()
})

/** A finger that stays on it for longer than a tap. */
const hold = async (element: HTMLElement) => {
  await user.pointer({ keys: '[TouchA>]', target: element })
  await new Promise((done) => setTimeout(done, 600))
  await user.pointer({ keys: '[/TouchA]', target: element })
  // Just after the finger has gone, the app takes no second long press.
  await new Promise((done) => setTimeout(done, 120))
}

it('keeps, changes or removes a coming card with a long press (D90)', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  const week = (n: number) => screen.findByRole('button', { name: new RegExp(`^Week ${n}: `) })
  const title = async (n: number) => (await week(n)).getAttribute('aria-label')!.split(', ')[1]!

  const fifth = await title(5)
  await hold(await week(5))
  await user.click(within(await screen.findByRole('dialog', { name: fifth })).getByRole('button', { name: 'Keep this card' }))
  await screen.findByRole('region', { name: 'Week 5: Planned by you' })

  // A card the person keeps has nothing to confirm. What takes its place is a recommendation.
  await hold(await week(5))
  const menu = within(await screen.findByRole('dialog', { name: fifth }))
  expect(menu.queryByRole('button', { name: 'Keep this card' })).toBeNull()
  await user.click(menu.getByRole('button', { name: 'Recommend a random card' }))
  await screen.findByRole('region', { name: 'Week 5: Recommended' })
  expect(await title(5)).not.toBe(fifth)
  await screen.findByText(`${fifth} is out of week 5.`)

  // The rows below do the same, and so does the menu key.
  const list = await screen.findByRole('region', { name: 'Coming cards' })
  fireEvent.contextMenu(within(list).getAllByRole('button')[0]!)
  await user.click(within(await screen.findByRole('dialog', { name: await title(2) })).getByRole('button', { name: 'Change it' }))
  await screen.findByRole('dialog', { name: 'Week 2' })
})

it('only shows a week that cannot change any more after a long press (D90)', async () => {
  setClock('2027-01-19')
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await hold(await screen.findByRole('button', { name: /^Week 2: / }))
  await screen.findByRole('region', { name: 'Week 2: Not finished' })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('shows a past week with its result and its seven days', async () => {
  setClock('2027-01-11')
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await user.click(await screen.findByRole('button', { name: /^Week 1:/ }))
  const week = screen.getByRole('region', { name: /^Week 1:/ })
  expect(week.querySelectorAll('.ui-pip')).toHaveLength(7)
  expect(week.querySelectorAll('.ui-pip--done')).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Change this week' })).toBeNull()
})

it('says which card became a habit in the week you tap (D70)', async () => {
  const [run] = (await loadState()).runs
  await check(run!.id, ...week(1).slice(1))
  await ok({ type: 'reviewWeek', weeks: [day(1)], decisions: [{ runId: run!.id, next: 'keepGoing' }] })
  await goodWeeks([run!.id], 2, 9)
  await check(run!.id, ...week(10))
  await ok({ type: 'reviewWeek', weeks: [day(64)], decisions: [{ runId: run!.id, next: 'keep', habitScore: 4 }] })
  on(71)
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await user.click(await screen.findByRole('button', { name: /^Week 10: Full week, Go for a walk, Body, Kept as a habit: Go for a walk, / }))
  expect(screen.getByRole('region', { name: 'Week 10: Full week' }).textContent).toContain('Kept as a habit: Go for a walk.')
  expect(document.querySelectorAll('.ui-year .ui-mini-ribbon')).toHaveLength(1)
})

it('plans next year at any time, and says which year a week is in (D63)', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await user.click(await screen.findByRole('radio', { name: '2028' }))
  // It is empty until eight weeks before it starts, and says so (D93).
  await user.click(await screen.findByRole('button', { name: /^Week 3: Nothing planned, / }))
  screen.getByText('52 weeks to plan.')
  screen.getByText(/^Your recommendations for 2028 come on 8 November 2027, eight weeks before it starts\./)
  expect(screen.queryByRole('button', { name: /: Recommended, / })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Choose a card' }))
  await user.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Choose a card' }))
  await user.click(await within(screen.getByRole('dialog')).findByRole('button', { name: /Meditate/ }))
  await user.click(await screen.findByRole('button', { name: 'Put it in week 3 of 2028' }))
  await screen.findByRole('button', { name: /^Week 3: Planned by you, Meditate, / })

  // A long press on an empty week also brings a random recommendation.
  await hold(screen.getByRole('button', { name: /^Week 5: Nothing planned, / }))
  await user.click(within(await screen.findByRole('dialog', { name: 'Week 5 of 2028' })).getByRole('button', { name: 'Recommend a random card' }))
  await screen.findByText('Week 5 of 2028 has a recommended card now.')
  await screen.findByRole('button', { name: /^Week 5: Recommended, / })
})

it('says how many weeks have no card because of the topics, in the year and in Settings, and lets the person fill them (D93)', async () => {
  const left = library.filter((c) => !c.topics.length).length
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await screen.findByRole('button', { name: /^Week 52: Recommended, / })
  expect(screen.queryByText(/have no card$/)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Settings' }))
  for (const name of ['Alcohol', 'Smoking and vaping', 'Fasting', 'Food', 'Workouts', 'Prayer', 'Money', 'Phones and screens', 'Calls and outings']) {
    await user.click(await screen.findByRole('checkbox', { name }))
    await vi.waitFor(() => expect(screen.getByRole<HTMLInputElement>('checkbox', { name }).checked).toBe(false))
  }
  // “Go for a walk” runs in week 1, and it is one of the cards that are left.
  const text = `${52 - left} weeks of 2027 have no card`
  await screen.findByText(text)
  await user.click(screen.getByRole('button', { name: 'Year' }))
  await screen.findByText(text)
  const empty = await screen.findByRole('button', { name: /^Week 52: Nothing planned, / })
  fireEvent.contextMenu(empty)
  await user.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Choose a card' }))
  await user.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Choose a card' }))
  await user.click(await within(screen.getByRole('dialog')).findByRole('button', { name: /Meditate/ }))
  await user.click(await screen.findByRole('button', { name: 'Put it in week 52' }))
  await screen.findByRole('button', { name: /^Week 52: Planned by you, Meditate, / })

  // A random card is there on request, but it comes a second time, and the menu says so.
  fireEvent.contextMenu(screen.getByRole('button', { name: /^Week 51: Nothing planned, / }))
  const menu = within(await screen.findByRole('dialog', { name: 'Week 51' }))
  menu.getByText('No new card is left for 2027, so one comes a second time.')
  await user.click(menu.getByRole('button', { name: 'Recommend a random card' }))
  await screen.findByRole('button', { name: /^Week 51: Recommended, / })
})

it('opens on next year once this one has no week left to plan (D63)', async () => {
  setClock('2027-12-27')
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await screen.findByRole('button', { name: /^Week 1: Recommended, / })
  await user.click(screen.getByRole('radio', { name: '2027' }))
  await screen.findByText('This is the last week of 2027.')
})

it('keeps a recommended card with one tap, and a swapped one counts as planned too (D74)', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await user.click(await screen.findByRole('button', { name: /^Week 5: Recommended, / }))
  await user.click(screen.getByRole('button', { name: 'Keep this card' }))
  await screen.findByRole('region', { name: 'Week 5: Planned by you' })
  expect(screen.queryByRole('button', { name: 'Keep this card' })).toBeNull()

  await user.click(screen.getByRole('button', { name: /^Week 6: Recommended, / }))
  await user.click(screen.getByRole('button', { name: 'Change this week' }))
  await user.click(await screen.findByRole('button', { name: 'Swap for another card' }))
  await screen.findByRole('region', { name: 'Week 6: Planned by you' })
})

it('shows an empty box for every week before the first one (D74)', async () => {
  await eraseEverything()
  setClock('2026-12-29')
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await user.click(await screen.findByRole('radio', { name: '2026' }))
  await screen.findByText('This is the last week of 2026.')
  expect(document.querySelectorAll('.ui-year .ui-mini--before .ui-mini-card')).toHaveLength(53)
})
