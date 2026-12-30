/*
 * The real Worker handler with a local D1, in place of `fetch`. For tests only.
 * The path is in a variable, so that the app’s typecheck does not pull in the Worker’s types.
 */
import { vi } from 'vitest'

const WORKER_TEST_ENV = '../../worker/test-env'

interface Seen {
  method: string
  path: string
  body?: string
}

export async function fakeServer(vars: Record<string, string> = {}) {
  const { testEnv, call, entries, NO_LIMITS } = await import(/* @vite-ignore */ WORKER_TEST_ENV)
  const { proxy, DB } = await testEnv()
  const env = { DB, ...NO_LIMITS, ...vars }
  const seen: Seen[] = []
  const server = {
    env: env as Record<string, unknown>,
    DB,
    seen,
    online: true,
    /** The reminder entries, opened. */
    entries: () => entries(env) as Promise<Record<string, unknown>[]>,
    /** Runs once before the next request with this method, to stage a race. */
    before: undefined as undefined | { method: string; run: () => Promise<unknown> },
    stop: () => proxy.dispose() as Promise<void>,
  }
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const method = init.method!
    if (server.before?.method === method) {
      const { run } = server.before
      server.before = undefined
      await run()
    }
    if (!server.online) throw new TypeError('offline')
    seen.push({ method, path, body: init.body as string | undefined })
    const headers = init.headers as Record<string, string>
    const response = await call(env, method, path, { body: init.body, headers })
    return new Response(JSON.stringify(response.body), { status: response.status })
  })
  return server
}
