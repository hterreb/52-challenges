import { expect, it } from 'vitest'
import { APP_NAME } from './config'

it('has a name for the app', () => {
  expect(APP_NAME.trim()).not.toBe('')
})
