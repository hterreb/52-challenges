import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { App } from './App'
import { APP_NAME } from './config'

it('shows the app name as the heading', () => {
  render(<App />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(APP_NAME)
})
