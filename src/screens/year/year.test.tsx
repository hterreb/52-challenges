import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { dispatch, eraseEverything, loadState } from '../../store'
import { MONDAY, setClock } from '../../test/clock'

const user = userEvent.setup()
afterEach(() => vi.useRealTimers())

beforeEach(async () => {
  setClock()
  await eraseEverything()
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  await dispatch({ type: 'takeCard', challengeId: 'lib:walk', level: 'standard' })
  const [run] = (await loadState()).runs
  await dispatch({ type: 'checkIn', runId: run!.id, date: MONDAY })
})

it('gives all 52 weeks a text, and shows the one you tap', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  const weeks = await screen.findAllByRole('button', { name: /^Week \d+:/ })
  expect(weeks).toHaveLength(52)
  expect(weeks[0]!.getAttribute('aria-label')).toMatch(/^Week 1: This week, Body, from \d/)
  expect(weeks[1]!.getAttribute('aria-label')).toBe('Week 2: To come')

  await user.click(weeks[0]!)
  expect(screen.getByRole('region', { name: 'Week 1: This week' }).textContent).toContain(
    'Go for a walk, 20 minutes. 1 of 7 days so far.',
  )
  await user.click(weeks[1]!)
  expect(screen.getByRole('region', { name: 'Week 2: To come' }).textContent).toContain('Nothing here yet.')
})

it('lists the challenges and the badges still to come, with how to earn them', async () => {
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await screen.findByText('0 good weeks')
  screen.getByRole('heading', { name: '0 badges' })
  screen.getByText('Four good weeks with one card.')
  screen.getByRole('button', { name: 'Settings' })
})

it('says what is open, empty and waiting for its review', async () => {
  // Week 1 has one check-in, week 2 has none.
  setClock('2027-01-19')
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  const labels = (await screen.findAllByRole('button', { name: /^Week \d+:/ })).map((b) => b.getAttribute('aria-label'))
  expect(labels.slice(0, 4)).toEqual([
    'Week 1: To look back on, Body, from 4 January 2027',
    'Week 2: Empty, Body, from 11 January 2027',
    'Week 3: This week, Body, from 18 January 2027',
    'Week 4: To come',
  ])
  await user.click(screen.getByRole('button', { name: /^Week 2:/ }))
  expect(screen.getByRole('region', { name: 'Week 2: Empty' }).textContent).toContain('0 of 7 days')
})
