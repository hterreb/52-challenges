import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { library } from '../../domain/library'
import { TIPS } from '../../domain/library/tips'
import { dispatch, eraseEverything, loadState } from '../../store'
import { setClock } from '../../test/clock'
import { setUpOnSunday, startCard } from '../../test/plan'

const user = userEvent.setup()
const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
const openCards = async () => {
  render(<App />)
  await click('Cards')
}
const own = {
  suit: 'mind' as const, name: 'Guitar', title: 'Practise guitar', standard: { text: '15 minutes', activeDays: 4 as const },
  light: { text: '5 minutes', activeDays: 4 as const }, checkType: 'tap' as const, topics: [], food: false, workout: false,
  evening: false, boonCover: true,
}

beforeEach(async () => {
  await eraseEverything()
  await setUpOnSunday(['money'])
})
afterEach(() => vi.useRealTimers())

it('lists the library by suit, with both versions and a safety mark, and leaves out left-out topics', async () => {
  await openCards()
  const walk = await screen.findByRole('button', { name: /Go for a walk/ })
  expect(walk.textContent).toContain('20 minutes, every day')
  expect(walk.textContent).toContain('Light: 10 minutes, 5 days a week')
  expect(walk.textContent).not.toContain('Safety check')
  expect(screen.getByRole('button', { name: /No alcohol/ }).textContent).toContain('Safety check')
  for (const suit of ['Body', 'Go without', 'Mind', 'People and plans']) screen.getByRole('heading', { level: 2, name: suit })
  expect(screen.queryByRole('button', { name: /spending limit/ })).toBeNull()
  screen.getByText(/2 cards are left out/)
})

it('shows a tip with steps, and a link that opens outside the app (D65)', async () => {
  await openCards()
  await click(/Morning stretch/)
  const tip = within(await screen.findByRole('region', { name: 'Tip' }))
  expect(tip.getAllByRole('listitem')).toHaveLength(4)
  const link = tip.getByRole('link', { name: 'See the exercises at the NHS' })
  expect(link.getAttribute('target')).toBe('_blank')
  expect(link.getAttribute('rel')).toContain('noreferrer')
  await click('Close')
  await click(/No alcohol/)
  await screen.findByRole('dialog', { name: 'No alcohol' })
  expect(screen.queryByRole('region', { name: 'Tip' })).toBeNull()
})

it('marks a partner link, and says that we may earn money (D65)', async () => {
  const link = TIPS['lib:learn']!.link!
  link.ad = true
  try {
    await openCards()
    await click(/Learn something/)
    const tip = within(await screen.findByRole('region', { name: 'Tip' }))
    expect(tip.getByRole('link', { name: 'Open Blinkist Ad' }).getAttribute('rel')).toContain('sponsored')
    tip.getByText(/We may earn money/)
  } finally {
    delete link.ad
  }
})

it('searches', async () => {
  await openCards()
  await user.type(await screen.findByLabelText('Search the cards'), 'medit')
  screen.getByRole('button', { name: /Meditate/ })
  expect(screen.queryByRole('button', { name: /Go for a walk/ })).toBeNull()
})

it('hides a card and brings it back', async () => {
  await openCards()
  await click(/Go for a walk/)
  await click('Hide this card')
  await screen.findByRole('button', { name: 'Unhide this card' })
  expect(screen.queryByRole('button', { name: 'Plan this card' })).toBeNull()
  await click('Close')
  await waitFor(() => expect(screen.queryByRole('button', { name: /^.*Go for a walk.*Light/ })).toBeNull())
  await click('Unhide Go for a walk')
  await screen.findByRole('button', { name: /Go for a walk.*Light/ })
  expect((await loadState()).settings.hiddenChallenges).toEqual([])
})

it('says so when every card is hidden', async () => {
  for (const { id } of library) await dispatch({ type: 'hideChallenge', challengeId: id })
  await openCards()
  await screen.findByText('Every card is hidden. Bring some back below.')
})

it('plans a card into a chosen week, and says why where the engine does not allow it', async () => {
  await startCard('lib:meditate')
  await openCards()
  await click(/Go for a walk/)
  await click('Plan this card')
  await click(/Week 3 ·/)
  await click('Put it in week 3')
  await screen.findByText('Go for a walk is in week 3.')
  const { plan } = await loadState()
  expect(plan.find((w) => w.id === '2027-01-18')).toMatchObject({ challengeId: 'lib:walk', chosen: true })
  await click('Close')
  await click(/Meditate/)
  await screen.findByText('This card is in your stack now. Finish it first.')
  expect(screen.queryByRole('button', { name: 'Plan this card' })).toBeNull()
})

it('has a place for the cards that are saved for later', async () => {
  // Meditate goes on, so the card of next week makes room.
  await startCard('lib:meditate')
  setClock('2027-01-18')
  await openCards()
  await click(/Saved for later/)
  await screen.findByText(/These made room for something else/)
  await click(/Put in a week/)
  await screen.findByText('Which week?')
})

it('edits and deletes your own card, after asking', async () => {
  await dispatch({ type: 'saveOwn', challenge: own })
  await openCards()
  const section = await screen.findByRole('region', { name: 'Your own cards' })
  await user.click(within(section).getByRole('button', { name: /Practise guitar/ }))
  await screen.findByRole('button', { name: 'Edit' })
  await click('Delete this card')
  expect((await loadState()).own).toHaveLength(1)
  await click('Yes, delete it')
  await waitFor(async () => expect((await loadState()).own).toHaveLength(0))
})

it('says why a running card of your own cannot be deleted', async () => {
  await dispatch({ type: 'saveOwn', challenge: own })
  const { id } = (await loadState()).own[0]!
  await startCard(id)
  await openCards()
  await click(/Practise guitar/)
  await click('Delete this card')
  await click('Yes, delete it')
  expect((await screen.findByRole('alert')).textContent).toBe('This card is in your stack now. Finish it first.')
})

it('filters by category, days, difficulty and who made the card (D75)', async () => {
  await dispatch({ type: 'saveOwn', challenge: own })
  await dispatch({ type: 'planCard', week: '2027-02-01', challengeId: 'lib:read', level: 'own', ownAmount: { text: '45 minutes', target: 45, unit: 'minutes' } })
  await openCards()
  const pick = async (group: string, name: string) =>
    user.click(within(await screen.findByRole('group', { name: group })).getByRole('radio', { name }))
  const shown = () => [...document.querySelectorAll('.cd-row b')].map((b) => b.textContent)

  await user.click(await screen.findByText('Filter'))
  await pick('Category', 'Mind')
  await pick('Difficulty', 'Hard')
  expect(shown()).toEqual(['Prayer session', 'More quiet time outside'])
  screen.getByText('2 cards found')
  screen.getByText('Filter (2 on)')
  // Both filters and the search count.
  await user.type(screen.getByLabelText('Search the cards'), 'prayer')
  expect(shown()).toEqual(['Prayer session'])
  await user.clear(screen.getByLabelText('Search the cards'))

  await click('Clear the filter')
  await pick('Days', '4 days a week')
  expect(shown()).toEqual(['Practise guitar', 'Work out', 'Strength training'])
  await pick('Made by', 'You')
  expect(shown()).toEqual(['Practise guitar'])
  await click('Clear the filter')
  await pick('Made by', 'Adapted by you')
  expect(shown()).toEqual(['Read'])
  await pick('Difficulty', 'Hard')
  screen.getByText('No card matches. Clear the filter, or write your own.')
})
