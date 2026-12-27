import { afterEach, expect, it, vi } from 'vitest'
import { setIconBadge } from './badge'

afterEach(() => vi.unstubAllGlobals())

it('does nothing where badges are not supported', async () => {
  vi.stubGlobal('navigator', {})
  await expect(setIconBadge(true)).resolves.toBeUndefined()
  await expect(setIconBadge(false)).resolves.toBeUndefined()
})

it('swallows a refusal', async () => {
  vi.stubGlobal('navigator', { setAppBadge: () => Promise.reject(new Error('NotAllowedError')) })
  await expect(setIconBadge(true)).resolves.toBeUndefined()
})
