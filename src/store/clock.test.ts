// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

const load = async (dev: boolean, e2e: string) => {
  vi.resetModules()
  vi.stubEnv('DEV', dev)
  vi.stubEnv('VITE_E2E', e2e)
  vi.stubGlobal('location', { search: '?now=2027-01-02T08:00' })
  return (await import('./clock')).now
}

describe('clock', () => {
  it('starts at ?now in development and in e2e builds', async () => {
    for (const [dev, e2e] of [[true, ''], [false, '1']] as const) {
      const now = await load(dev, e2e)
      expect(Math.abs(now().getTime() - new Date(2027, 0, 2, 8, 0).getTime())).toBeLessThan(1000)
    }
  })

  it('ignores ?now in a normal build', async () => {
    const now = await load(false, '')
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(1000)
  })

  it('leaves no trace of ?now in a normal bundle', async () => {
    const bundle = async (e2e?: string) => {
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('VITE_E2E', e2e)
      const result = await build({
        configFile: false,
        logLevel: 'silent',
        build: { write: false, lib: { entry: fileURLToPath(new URL('./clock.ts', import.meta.url)), formats: ['es'] } },
      })
      return (result as { output: { code: string }[] }[])[0].output[0].code
    }
    expect(await bundle('1')).toContain('URLSearchParams')
    expect(await bundle(undefined)).not.toContain('URLSearchParams')
  })
})
