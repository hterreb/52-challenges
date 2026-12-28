/**
 * `POST /api/errors`: passes the app's error reports on to Sentry (D56), so the phone never contacts Sentry. Only error
 * events for our own DSN, cleaned once more, and nothing about the client: no IP address, no headers.
 */
import { scrubApp } from '../src/monitoring/scrub'
import { fail, json, readText, type Env } from './http'

const MAX_REPORT_BYTES = 64 * 1024

/** The three lines of an envelope with one error event, or nothing. */
function parse(text: string, dsn: string) {
  try {
    const lines = text.trimEnd().split('\n')
    if (lines.length !== 3) return
    const [header, item, event] = lines.map((line) => JSON.parse(line))
    if (header?.dsn !== dsn || item?.type !== 'event' || typeof event !== 'object' || !event?.exception) return
    const agent = event.request?.headers?.['User-Agent']
    return scrubApp(event, typeof agent === 'string' ? agent : undefined)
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
  const event = parse(text, dsn)
  if (!event) return fail(400, 'bad_request')

  // The target comes from our own DSN, never from what was sent.
  const { protocol, host, pathname } = new URL(dsn)
  const sent = await fetch(`${protocol}//${host}/api${pathname}/envelope/`, {
    method: 'POST',
    // Cloudflare lets a Worker set these for servers outside its network. Said outright, so no client address goes along.
    headers: { 'content-type': 'application/x-sentry-envelope', 'cf-connecting-ip': '0.0.0.0', 'x-forwarded-for': '0.0.0.0' },
    body: [{ event_id: event.event_id, dsn }, { type: 'event' }, event].map((line) => JSON.stringify(line)).join('\n'),
  })
  if (sent.ok) return json({ ok: true })
  return sent.status === 429 ? fail(429, 'rate_limited') : fail(500, 'server_error')
}
