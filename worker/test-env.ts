/** A real local D1 with the migrations applied, from wrangler's local mode. For tests only. */
import { getPlatformProxy } from 'wrangler'
import worker from './index'
import type { Env } from './http'
import { vapidOf } from './push'
import { sealer } from './seal'

export const ORIGIN = 'https://app.example'

/** What the platform passes with every request and cron run. Sentry sends through it. */
export const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext

const open: RateLimit = { limit: async () => ({ success: true }) }
export const NO_LIMITS = { RATE_LIMIT: open, WRITE_LIMIT: open, REPORT_LIMIT: open }

export async function testEnv() {
  const proxy = await getPlatformProxy<Env>({ persist: false, remoteBindings: false })
  const { DB, RATE_LIMIT, WRITE_LIMIT, REPORT_LIMIT } = proxy.env
  const migrations = import.meta.glob<string>('./migrations/*.sql', { query: '?raw', import: 'default', eager: true })
  for (const file of Object.keys(migrations).sort()) {
    for (const statement of migrations[file].split(';')) {
      if (statement.trim()) await DB.prepare(statement).run()
    }
  }
  return { proxy, DB, platformLimits: { RATE_LIMIT, WRITE_LIMIT, REPORT_LIMIT } }
}

interface Options {
  body?: unknown
  token?: string
  /** `null` sends no origin. */
  origin?: string | null
  headers?: Record<string, string>
}

export async function call(env: Env, method: string, path: string, options: Options = {}) {
  const { body, token, origin = ORIGIN } = options
  const headers: Record<string, string> = {
    ...(origin === null ? {} : { origin }),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    ...options.headers,
  }
  const request = new Request(ORIGIN + path, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const response = await worker.fetch(request as Parameters<typeof worker.fetch>[0], env, ctx)
  return { status: response.status, body: (await response.json()) as any, headers: response.headers }
}

/** The reminder entries, opened. */
export async function entries(env: Env): Promise<Record<string, any>[]> {
  const { results } = await env.DB.prepare('SELECT * FROM entries').all<Record<string, any>>()
  if (!results.length) return []
  const { open } = await sealer(vapidOf(env)!)
  return Promise.all(results.map(async ({ sealed, ...row }) => ({ ...row, ...(await open<object>(row.id, sealed)) })))
}
