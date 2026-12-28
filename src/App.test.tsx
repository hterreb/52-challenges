import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { App } from './App'
import { dispatch, eraseEverything } from './store'

beforeEach(eraseEverything)

it('starts with set-up, without the bottom bar', async () => {
  render(<App />)
  expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
  expect(screen.queryByRole('navigation')).toBeNull()
})

it('shows the three tabs once set up', async () => {
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  render(<App />)
  const bar = await screen.findByRole('navigation')
  for (const name of ['Today', 'Cards', 'Year']) expect(bar.textContent).toContain(name)
})
