import * as Sentry from '@sentry/cloudflare'
import { errors } from './errors'
import { fail, json, type Env } from './http'
import { vapidOf } from './push'
import { deleteStale, reminders, sendDue } from './reminders'
import { deleteUnused, sync } from './sync'
import { sentryOptions } from './sentry'
import { usage } from './usage'

export type { Env }

/** One connection has billions of IPv6 addresses, which share the first 64 bits. An IPv4 address stays as it is. */
export function network(address: string): string {
  if (!address.includes(':')) return address
  const [head, tail = []] = address.split('::').map((part) => (part ? part.split(':') : []))
  const zeros = Array<string>(8 - head.length - tail.length).fill('0')
  return [...head, ...zeros, ...tail].slice(0, 4).join(':')
}

async function api(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const [, , area, id, ...rest] = url.pathname.split('/')
  if (url.pathname === '/api/health') return json({ ok: true })

  const known =
    !rest.length &&
    ((area === 'push-key' && !id && request.method === 'GET') ||
      (area === 'usage' && !id) ||
      (area === 'errors' && !id) ||
      (area === 'reminders' && id !== '') ||
      (area === 'sync' && !!id))
  if (!known) return fail(404, 'not_found')

  // Writes only from the app itself. There are no CORS headers, so other sites cannot read either.
  if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return fail(403, 'forbidden')
  // Deleting has the wide limit, so that nobody is kept from erasing their entry.
  const limit = area === 'errors' ? env.REPORT_LIMIT : ['POST', 'PUT'].includes(request.method) ? env.WRITE_LIMIT : env.RATE_LIMIT
  // The address is only the key of the platform's counter. It is not stored or logged.
  const client = network(request.headers.get('cf-connecting-ip') ?? 'local')
  if (!(await limit.limit({ key: `${area}:${client}` })).success) return fail(429, 'rate_limited')

  if (area === 'push-key') {
    const vapid = vapidOf(env)
    return vapid ? json({ key: vapid.VAPID_PUBLIC_KEY }) : fail(503, 'not_set_up')
  }
  if (area === 'usage') return usage(request, env)
  if (area === 'errors') return errors(request, env)
  if (area === 'reminders') return reminders(request, env, id)
  return sync(request, env, id)
}

// The cron job needs no code of its own: withSentry reports what it throws.
export default Sentry.withSentry((env: Env) => sentryOptions(env), {
  async fetch(request, env) {
    try {
      return await api(request, env)
    } catch (error) {
      // Only the kind of error: a message can hold a push address or other input.
      console.error('request failed', error instanceof Error ? error.name : 'unknown')
      Sentry.captureException(error)
      return fail(500, 'server_error')
    }
  },
  async scheduled(controller, env) {
    await sendDue(env, controller.scheduledTime)
    await deleteUnused(env, controller.scheduledTime)
    await deleteStale(env, controller.scheduledTime)
  },
} satisfies ExportedHandler<Env> as Required<Pick<ExportedHandler<Env>, 'fetch' | 'scheduled'>>)
