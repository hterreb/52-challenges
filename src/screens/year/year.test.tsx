import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it } from 'vitest'
import { App } from '../../App'
import { dispatch, eraseEverything, loadState, now } from '../../store'

const today = () => {
  const d = now()
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}
const user = userEvent.setup()

beforeEach(async () => {
  await eraseEverything()
  await dispatch({ type: 'completeSetup', hiddenTopics: [], startOn: today(), country: 'GB' })
  await dispatch({ type: 'takeCard', challengeId: 'lib:walk', level: 'standard' })
  const [run] = (await loadState()).runs
  await dispatch({ type: 'checkIn', runId: run!.id, date: today() })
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
