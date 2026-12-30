// The Worker's own reports and the tunnel for the app's, through the real Worker and the real Sentry SDK (D56).
// In a file of its own: the SDK keeps one client per isolate, so the first request must already have the DSN.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker from './index'
import type { Env } from './http'
import { sealer } from './seal'
import { scrubEvent } from './sentry'
import { call, ctx, NO_LIMITS, ORIGIN } from './test-env'

const DSN = 'https://public@o1.ingest.de.sentry.io/2'
const sent: { url: string; headers: Headers; body: string }[] = []
let answer = 200

beforeEach(() => {
  sent.length = 0
  answer = 200
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    const body = typeof init?.body === 'string' ? init.body : new TextDecoder().decode(init?.body as Uint8Array)
    sent.push({ url, headers: new Headers(init?.headers), body })
    return new Response('{}', { status: answer })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const broken = () => {
  throw new TypeError('secret-push-address')
}
const env = (extra: Partial<Env> = {}) =>
  ({ DB: { prepare: broken }, ...NO_LIMITS, SENTRY_DSN: DSN, ...extra }) as unknown as Env

const events = () => sent.flatMap((s) => s.body.split('\n').map((l) => JSON.parse(l))).filter((l) => l.exception)

// First in this file: the SDK wraps the `fetch` that it finds at the first request, and later tests put in a new one.
it('sends push services no trace headers', async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
  const { d } = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey
  const endpoint = 'https://fcm.googleapis.com/fcm/send/a'
  const statement = { bind: () => statement, all: async () => ({ results: [row] }), run: async () => ({ meta: { changes: 1 } }) }
  const vapid = {
    VAPID_PUBLIC_KEY: Buffer.from((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer).toString('base64url'),
    VAPID_PRIVATE_KEY: d!, VAPID_SUBJECT: 'mailto:ops@example.com',
  }
  const sealed = await (await sealer(vapid)).seal('a', { endpoint, times: ['08:00'], timeZone: 'UTC' })
  const row = { id: 'a', sealed, next_send: 0, retry_slot: null, failed_days: 0 }
  await worker.scheduled({ scheduledTime: 0, cron: '* * * * *' } as ScheduledController, env({ DB: { prepare: () => statement } as never, ...vapid }), ctx)
  const [push] = sent.filter((s) => s.url === endpoint)
  expect([...push.headers.keys()].sort()).toEqual(['authorization', 'ttl', 'urgency'])
})

it('reports a fault with the API area only: no message, ID, query, header or address', async () => {
  const request = new Request(`${ORIGIN}/api/reminders/private-id-123?q=secret-query`, {
    method: 'DELETE',
    headers: { origin: ORIGIN, authorization: 'Bearer secret-token', 'cf-connecting-ip': '1.2.3.4' },
  })
  const response = await worker.fetch(request as Parameters<typeof worker.fetch>[0], env(), ctx)
  expect(response.status).toBe(500)
  await response.text()

  await vi.waitFor(() => expect(events()).toHaveLength(1))
  expect(events()[0]).toMatchObject({ release: 'test', request: { url: '/api/reminders', method: 'DELETE' } })
  expect(events()[0].exception.values[0].type).toBe('TypeError')
  expect(events()[0].sdk.settings).toEqual({ infer_ip: 'never' })
  expect(sent.map((s) => s.body).join()).not.toMatch(/secret|private-id|1\.2\.3\.4/)
  expect(Object.fromEntries(sent[0].headers)).toMatchObject({ 'cf-connecting-ip': '0.0.0.0', 'x-forwarded-for': '0.0.0.0' })
})

it('reports a fault of the cron job', async () => {
  const run = worker.scheduled(
    { scheduledTime: 0, cron: '* * * * *' } as ScheduledController,
    env({ VAPID_PUBLIC_KEY: 'a', VAPID_PRIVATE_KEY: 'b', VAPID_SUBJECT: 'c' }),
    ctx,
  )
  await expect(run).rejects.toThrow()
  await vi.waitFor(() => expect(events()).toHaveLength(1))
  expect(sent[0].body).not.toContain('secret')
})

it('does not report expected answers', async () => {
  expect((await call(env(), 'GET', '/api/nothing')).status).toBe(404)
  expect((await call(env({ VAPID_PUBLIC_KEY: 'a', VAPID_PRIVATE_KEY: 'b', VAPID_SUBJECT: 'c' }), 'POST', '/api/reminders', { body: 'no json' })).status).toBe(400)
  await new Promise((done) => setTimeout(done, 100))
  expect(sent).toEqual([])
})

const event = {
  event_id: '0123456789abcdef0123456789abcdef',
  message: 'secret-message',
  user: { ip_address: '1.2.3.4' },
  request: { url: 'https://app.example/?secret', headers: { 'User-Agent': 'Browser/1', Cookie: 'secret' } },
  exception: { values: [{ type: 'Error', value: 'secret' }] },
}
const envelope = (header: object = { dsn: DSN, secret: 1 }, item: object = { type: 'event' }, payload: object = event) =>
  [header, item, payload].map((l) => JSON.stringify(l)).join('\n')
const report = (body: string, options: Parameters<typeof call>[3] = {}, on = env()) =>
  call(on, 'POST', '/api/errors', { body, headers: { 'content-type': 'text/plain', 'cf-connecting-ip': '1.2.3.4' }, ...options })

it('passes a report of the app on to our own project, with nothing about the client', async () => {
  expect((await report(envelope())).status).toBe(200)
  expect(sent).toHaveLength(1)
  const [{ url, headers, body }] = sent
  expect(url).toBe('https://o1.ingest.de.sentry.io/api/2/envelope/')
  expect(Object.fromEntries(headers)).toEqual({
    'content-type': 'application/x-sentry-envelope',
    'cf-connecting-ip': '0.0.0.0',
    'x-forwarded-for': '0.0.0.0',
  })
  expect(body).not.toMatch(/secret|1\.2\.3\.4/)
  expect(body).toContain('Browser/1')
})

it('takes only the form of our own version, and sets the environment itself', async () => {
  const send = async (extra: object) => {
    sent.length = 0
    expect((await report(envelope(undefined, undefined, { ...event, ...extra }))).status).toBe(200)
    return events()[0]
  }
  expect(await send({ release: '2026.12.28-6db72ee', environment: 'staging' })).toMatchObject({ release: '2026.12.28-6db72ee', environment: 'production' })
  expect(await send({ release: 'visit-evil.example' })).not.toHaveProperty('release')
  const frame = (filename: string) => ({ exception: { values: [{ type: 'Error', stacktrace: { frames: [{ filename }] } }] } })
  expect((await send(frame(`${ORIGIN}/assets/a.js`))).exception.values[0].stacktrace.frames).toHaveLength(1)
  expect((await send(frame('https://evil.example/assets/a.js'))).exception.values[0].stacktrace.frames).toEqual([])
})

it('keeps places in the Worker’s own file, and no line of the message that looks like one', () => {
  const frames = [{ filename: 'index.js' }, { filename: 'file:///index.js' }, { filename: 'home with Anna' }, { filename: 'cardiology, 3 pm' }]
  const safe = scrubEvent({ type: undefined, exception: { values: [{ type: 'Error', stacktrace: { frames } }] } })
  expect(safe.exception!.values![0].stacktrace!.frames!.map((f) => f.filename)).toEqual(['index.js', 'file:///index.js'])
})

it('accepts nothing else', async () => {
  const refused = [
    envelope({ dsn: 'https://public@o1.ingest.de.sentry.io/3' }),
    envelope({}),
    envelope(undefined, { type: 'session' }),
    envelope(undefined, { type: 'transaction' }),
    envelope(undefined, undefined, { message: 'no exception' }),
    `${envelope()}\n{"type":"attachment"}\nsecret`,
    'not an envelope',
  ]
  for (const body of refused) expect((await report(body)).status).toBe(400)
  expect((await report('x'.repeat(65 * 1024))).status).toBe(413)
  expect((await report(envelope(), { origin: 'https://other.example' })).status).toBe(403)
  expect((await report(envelope(), {}, env({ REPORT_LIMIT: { limit: async () => ({ success: false }) } }))).status).toBe(429)
  expect((await report(envelope(), {}, env({ SENTRY_DSN: '' }))).status).toBe(503)
  expect(sent).toEqual([])
})

it('tells the app when Sentry does not take the report', async () => {
  answer = 429
  expect((await report(envelope())).status).toBe(429)
  answer = 500
  expect((await report(envelope())).status).toBe(500)
})
