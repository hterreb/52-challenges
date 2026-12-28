/**
 * `POST /api/errors`: passes the app's error reports on to Sentry (D56), so the phone never contacts Sentry. Only error
 * events for our own DSN, cleaned once more, and nothing about the client: no IP address, no headers.
 */
import { scrubApp } from '../src/monitoring/scrub'
import { fail, json, NO_ADDRESS, readText, type Env } from './http'

const MAX_REPORT_BYTES = 64 * 1024
/** As vite.config.ts writes it, for example 2026.12.28-6db72ee. */
const APP_VERSION = /^\d{4}\.\d{2}\.\d{2}-[\da-f]{7,40}$/

/** The three lines of an envelope with one error event, or nothing. */
function parse(text: string, dsn: string, origin: string) {
  try {
    const lines = text.trimEnd().split('\n')
    if (lines.length !== 3) return
    const [header, item, event] = lines.map((line) => JSON.parse(line))
    if (header?.dsn !== dsn || item?.type !== 'event' || typeof event !== 'object' || !event?.exception) return
    const agent = event.request?.headers?.['User-Agent']
    const safe = scrubApp(event, typeof agent === 'string' ? agent : undefined, origin)
    // Anybody can send a report, so the names that Sentry groups by are not taken on trust.
    return { ...safe, release: APP_VERSION.test(safe.release ?? '') ? safe.release : undefined, environment: 'production' }
  } catch {
    return
  }
}

export async function errors(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return fail(404, 'not_found')
  const dsn = env.SENTRY_DSN
  if (!dsn) return fail(503, 'not_set_up')
  const text = await readText(request, MAX_REPORT_BYTES)
  if (text instanceof Response) return text
  const event = parse(text, dsn, new URL(request.url).origin)
  if (!event) return fail(400, 'bad_request')

  // The target comes from our own DSN, never from what was sent.
  const { protocol, host, pathname } = new URL(dsn)
  const sent = await fetch(`${protocol}//${host}/api${pathname}/envelope/`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-sentry-envelope', ...NO_ADDRESS },
    body: [{ event_id: event.event_id, dsn }, { type: 'event' }, event].map((line) => JSON.stringify(line)).join('\n'),
  })
  if (sent.ok) return json({ ok: true })
  return sent.status === 429 ? fail(429, 'rate_limited') : fail(500, 'server_error')
}
