import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index'
import type { Env } from './http'
import { isPushAddress } from './push'
import { MAX_QUIET_DAYS } from '../src/net/contract'
import { BATCH_SIZE, MAX_FAILED_DAYS, sendDue } from './reminders'
import { call, ctx, entries, NO_LIMITS, testEnv } from './test-env'

let proxy: Awaited<ReturnType<typeof testEnv>>['proxy']
let env: Env
let publicKey: CryptoKey
let status = 201
let responseHeaders: Record<string, string> = {}
const push = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status, headers: responseHeaders }))

const at = (iso: string) => Date.parse(iso)
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'
const entry = (endpoint = ENDPOINT, times = ['12:30']) => ({ subscription: { endpoint }, times, timeZone: 'UTC' })
const rows = () => entries(env)
const stored = async () => (await env.DB.prepare('SELECT * FROM entries').all<Record<string, unknown>>()).results
const register = async (body: unknown = entry()) =>
  (await call(env, 'POST', '/api/reminders', { body })).body as { id: string; secret: string }
const cron = (iso: string) =>
  worker.scheduled({ scheduledTime: at(iso) } as ScheduledController, env, ctx)

beforeAll(async () => {
  const test = await testEnv()
  proxy = test.proxy
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  publicKey = pair.publicKey
  env = {
    DB: test.DB,
    ...NO_LIMITS,
    VAPID_PUBLIC_KEY: Buffer.from((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer).toString('base64url'),
    VAPID_PRIVATE_KEY: ((await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey).d,
    VAPID_SUBJECT: 'mailto:ops@example.com',
  }
})
afterAll(() => proxy.dispose())

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: at('2027-01-10T08:00:00Z') })
  vi.stubGlobal('fetch', push)
  push.mockClear()
  status = 201
  responseHeaders = {}
  await env.DB.prepare('DELETE FROM entries').run()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('push key', () => {
  it('gives the public key', async () => {
    expect((await call(env, 'GET', '/api/push-key')).body).toEqual({ key: env.VAPID_PUBLIC_KEY })
  })

  it('says when push is not set up, and then takes no registrations', async () => {
    const bare: Env = { ...env, VAPID_PRIVATE_KEY: '' }
    for (const answer of [await call(bare, 'GET', '/api/push-key'), await call(bare, 'POST', '/api/reminders', { body: entry() })]) {
      expect(answer.status).toBe(503)
      expect(answer.body).toEqual({ error: 'not_set_up' })
    }
  })
})

describe('registration', () => {
  it('encrypts the address, the times, the zone and the quiet time, and keeps little else (D92)', async () => {
    const answer = await call(env, 'POST', '/api/reminders', {
      body: {
        ...entry(), timeZone: 'Europe/London', quietUntil: '2027-01-12',
        subscription: { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'x', auth: 'y' } },
      },
    })
    expect(answer.status).toBe(201)
    const [row] = await stored()
    expect(Object.keys(row).sort()).toEqual(['address', 'failed_days', 'id', 'next_send', 'retry_slot', 'sealed', 'secret_hash', 'used_day'])
    expect(row.next_send).toBe(at('2027-01-12T12:30:00Z'))
    expect(row.used_day).toBe(at('2027-01-10T00:00:00Z'))
    for (const text of [ENDPOINT, 'googleapis', '12:30', 'London', '2027-01-12', answer.body.secret]) {
      for (const seen of [text, btoa(text), Buffer.from(text).toString('base64url')]) expect(JSON.stringify(row)).not.toContain(seen)
    }
    expect((await rows())[0]).toMatchObject({ endpoint: ENDPOINT, times: ['12:30'], timeZone: 'Europe/London', quietUntil: '2027-01-12' })
  })

  it('sends nothing for an entry that it cannot open, tries again for three days, and then drops it', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await register()
    const right = env
    env = { ...env, VAPID_PRIVATE_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url') }
    await cron('2027-01-10T12:30:00Z')
    await cron('2027-01-10T12:31:00Z')
    expect(logged).toHaveBeenCalledTimes(1)
    expect(await stored()).toMatchObject([{ failed_days: 1, next_send: at('2027-01-11T12:30:00Z') }])
    // The key was a mistake and is right again.
    env = right
    await cron('2027-01-11T12:30:00Z')
    expect(push).toHaveBeenCalledTimes(1)
    expect(await stored()).toMatchObject([{ failed_days: 0 }])

    // The seal of one entry does not open another one.
    await env.DB.prepare("UPDATE entries SET id = 'other'").run()
    for (const day of ['12', '13']) await cron(`2027-01-${day}T12:30:00Z`)
    expect(await stored()).toHaveLength(1)
    await cron('2027-01-14T12:30:00Z')
    expect(await stored()).toEqual([])
    expect(push).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['five times', entry(ENDPOINT, ['08:00', '12:00', '14:00', '18:00', '20:00'])],
    ['no time', entry(ENDPOINT, [])],
    ['a repeated time', entry(ENDPOINT, ['08:00', '08:00'])],
    ['a time that does not exist', entry(ENDPOINT, ['24:00'])],
    ['an unknown zone', { ...entry(), timeZone: 'Nowhere/City' }],
    ['another field', { ...entry(), name: 'Sam' }],
    ['a foreign address', entry('https://internal.example/hook')],
    ['a quiet date that does not exist', { ...entry(), quietUntil: '2027-02-30' }],
    ['a quiet date that is not a date', { ...entry(), quietUntil: 'for ever' }],
    ['a quiet date too far ahead', { ...entry(), quietUntil: '2028-02-16' }],
    ['a quiet time that does not exist', { ...entry(), quietUntil: '2027-01-11T24:00' }],
    ['more behind the quiet time', { ...entry(), quietUntil: '2027-01-11T08:01T08:01' }],
    ['a quiet date with an open end', { ...entry(), quietUntil: '2027-01-11T' }],
  ])('refuses %s', async (_, body) => {
    expect((await call(env, 'POST', '/api/reminders', { body })).status).toBe(400)
    expect(await rows()).toEqual([])
  })

  it('accepts three times', async () => {
    expect((await call(env, 'POST', '/api/reminders', { body: entry(ENDPOINT, ['08:00', '12:00', '18:00']) })).status).toBe(201)
  })

  it('keeps one entry for each push address', async () => {
    await register()
    await register()
    expect(await rows()).toHaveLength(1)
  })

  it('lets the owner replace and delete the entry', async () => {
    const { id, secret } = await register()
    const put = await call(env, 'PUT', `/api/reminders/${id}`, { token: secret, body: entry(ENDPOINT, ['09:00']) })
    expect(put.status).toBe(200)
    expect((await rows())[0].next_send).toBe(at('2027-01-10T09:00:00Z'))
    expect((await call(env, 'DELETE', `/api/reminders/${id}`, { token: secret })).status).toBe(200)
    expect(await rows()).toEqual([])
  })

  it('refuses a wrong or missing secret and an unknown ID in the same way', async () => {
    const { id, secret } = await register()
    for (const answer of [
      await call(env, 'DELETE', `/api/reminders/${id}`, { token: `${secret}x` }),
      await call(env, 'PUT', `/api/reminders/${id}`, { body: entry(ENDPOINT, ['09:00']) }),
      await call(env, 'DELETE', '/api/reminders/unknown', { token: secret }),
    ]) {
      expect(answer.status).toBe(404)
      expect(answer.body).toEqual({ error: 'not_found' })
    }
    expect((await rows())[0].times).toEqual(['12:30'])
  })
})

describe('quiet until', () => {
  it('takes a date up to the limit', async () => {
    const latest = new Date(at('2027-01-10T00:00:00Z') + MAX_QUIET_DAYS * 86_400_000).toISOString().slice(0, 10)
    expect((await call(env, 'POST', '/api/reminders', { body: { ...entry(), quietUntil: latest } })).status).toBe(201)
    expect((await rows())[0].quietUntil).toBe(latest)
  })

  it('sends nothing before the date and starts again by itself', async () => {
    await call(env, 'POST', '/api/reminders', { body: { ...entry(), quietUntil: '2027-01-12' } })
    await cron('2027-01-10T12:30:00Z')
    await cron('2027-01-11T12:30:00Z')
    expect(push).not.toHaveBeenCalled()
    await cron('2027-01-12T12:30:00Z')
    await cron('2027-01-13T12:30:00Z')
    expect(push).toHaveBeenCalledTimes(2)
  })

  it('can leave out the morning of its day (D58)', async () => {
    await call(env, 'POST', '/api/reminders', { body: { ...entry(), times: ['08:00', '20:00'], quietUntil: '2027-01-11T08:01' } })
    expect(await rows()).toMatchObject([{ quietUntil: '2027-01-11T08:01', next_send: at('2027-01-11T20:00:00Z') }])
    await cron('2027-01-11T20:00:00Z')
    // Nobody opened the app, so the next morning asks about that evening.
    expect(await rows()).toMatchObject([{ next_send: at('2027-01-12T08:00:00Z') }])
  })

  it('is set and taken back by replacing the entry', async () => {
    const { id, secret } = await register()
    await call(env, 'PUT', `/api/reminders/${id}`, { token: secret, body: { ...entry(), quietUntil: '2027-01-11' } })
    expect((await rows())[0].next_send).toBe(at('2027-01-11T12:30:00Z'))
    await call(env, 'PUT', `/api/reminders/${id}`, { token: secret, body: entry() })
    expect(await rows()).toMatchObject([{ next_send: at('2027-01-10T12:30:00Z') }])
    expect((await rows())[0]).not.toHaveProperty('quietUntil')
  })
})

describe('old entries', () => {
  it('are deleted 14 months after the app last sent them, and not before', async () => {
    const { id, secret } = await register()
    vi.setSystemTime(at('2027-03-01T08:00:00Z'))
    await call(env, 'PUT', `/api/reminders/${id}`, { token: secret, body: { ...entry(), quietUntil: '2028-04-01' } })
    await cron('2028-04-25T00:00:00Z')
    expect(await rows()).toHaveLength(1)
    await cron('2028-05-05T00:00:00Z')
    expect(await rows()).toEqual([])
  })
})

describe('push addresses', () => {
  it('accepts the four push services', () => {
    for (const url of [
      ENDPOINT,
      'https://web.push.apple.com/QGf',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
      'https://wns2-by3p.notify.windows.com/w/?token=a',
    ]) {
      expect(isPushAddress(url), url).toBe(true)
    }
  })

  it('refuses everything else', () => {
    for (const url of [
      'http://fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user@fcm.googleapis.com/x',
      'https://fcm.googleapis.com.example.com/x',
      'https://evilpush.apple.com/x',
      'https://push.apple.com.example.com/x',
      'https://127.0.0.1/x',
      'https://example.com/?u=https://web.push.apple.com',
      `https://fcm.googleapis.com/${'a'.repeat(2000)}`,
      'not a url',
    ]) {
      expect(isPushAddress(url), url).toBe(false)
    }
  })
})

describe('sending', () => {
  it('sends an empty push with a valid VAPID token and moves on to the next day', async () => {
    await register()
    await cron('2027-01-10T12:29:00Z')
    expect(push).not.toHaveBeenCalled()
    await cron('2027-01-10T12:30:00Z')

    expect(push).toHaveBeenCalledTimes(1)
    const [url, init] = push.mock.calls[0]
    expect(url).toBe(ENDPOINT)
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
    expect(init.redirect).toBe('manual')
    const headers = init.headers as Record<string, string>
    expect(headers.ttl).toBe('14400')

    const [, jwt, k] = headers.authorization.match(/^vapid t=([^,]+), k=(.+)$/)!
    expect(k).toBe(env.VAPID_PUBLIC_KEY)
    const [header, claims, signature] = jwt.split('.')
    const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString())
    expect(decode(header)).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(decode(claims)).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: at('2027-01-11T00:30:00Z') / 1000,
      sub: 'mailto:ops@example.com',
    })
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      Buffer.from(signature, 'base64url'),
      new TextEncoder().encode(`${header}.${claims}`),
    )
    expect(valid).toBe(true)
    expect((await rows())[0].next_send).toBe(at('2027-01-11T12:30:00Z'))
  })

  it('never sends a slot twice, also when two runs overlap', async () => {
    await register()
    const now = at('2027-01-10T12:30:00Z')
    await Promise.all([sendDue(env, now), sendDue(env, now)])
    await cron('2027-01-10T12:31:00Z')
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('sends a limited batch and the rest in the next run', async () => {
    for (let i = 0; i <= BATCH_SIZE; i++) await register(entry(`${ENDPOINT}${i}`))
    await cron('2027-01-10T12:30:00Z')
    expect(push).toHaveBeenCalledTimes(BATCH_SIZE)
    await cron('2027-01-10T12:31:00Z')
    expect(push).toHaveBeenCalledTimes(BATCH_SIZE + 1)
  })

  it('takes addresses that work before those that fail', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    status = 400
    for (let i = 0; i < BATCH_SIZE; i++) await register(entry(`${ENDPOINT}-made-up-${i}`, ['12:00']))
    await cron('2027-01-10T12:00:00Z')
    push.mockClear()
    vi.setSystemTime(at('2027-01-11T08:00:00Z'))
    await register(entry(`${ENDPOINT}-real`, ['12:01']))
    await cron('2027-01-11T12:01:00Z')
    expect(push.mock.calls.map(([url]) => url)).toContain(`${ENDPOINT}-real`)
  })

  it.each([404, 410])('deletes the entry on %i', async (code) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await register()
    status = code
    await cron('2027-01-10T12:30:00Z')
    expect(await rows()).toEqual([])
  })

  it.each([429, 503])('tries again later on %i', async (code) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await register()
    status = code
    await cron('2027-01-10T12:30:00Z')
    await cron('2027-01-10T12:31:00Z')
    expect(push).toHaveBeenCalledTimes(1)
    status = 201
    await cron('2027-01-10T12:35:00Z')
    expect(push).toHaveBeenCalledTimes(2)
    expect(await rows()).toMatchObject([{ next_send: at('2027-01-11T12:30:00Z'), retry_slot: null }])
  })

  /** 530: Cloudflare found no such host. `undefined`: no answer at all. */
  const fails = (code: number | undefined) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    if (code) status = code
    else push.mockImplementation(async () => Promise.reject(new TypeError('no network')))
  }
  afterEach(() => void push.mockImplementation(async () => new Response(null, { status, headers: responseHeaders })))

  it.each([400, 401, 403, 530, undefined])('deletes the entry after three failed days in a row, not before (%s)', async (code) => {
    await register(entry(ENDPOINT, ['08:30', '12:30', '18:30']))
    fails(code)
    for (const day of ['10', '11']) for (const time of ['08:30', '12:30', '18:30']) await cron(`2027-01-${day}T${time}:00Z`)
    expect(push).toHaveBeenCalledTimes(6)
    expect(await rows()).toMatchObject([{ failed_days: MAX_FAILED_DAYS - 1 }])
    for (const time of ['08:30', '12:30']) await cron(`2027-01-12T${time}:00Z`)
    expect(await rows()).toHaveLength(1)
    await cron('2027-01-12T18:30:00Z')
    expect(await rows()).toEqual([])
  })

  it('counts days in the time zone of the phone', async () => {
    // 08:00 and 14:00 in Auckland are on two days in UTC.
    await register({ ...entry(ENDPOINT, ['08:00', '14:00']), timeZone: 'Pacific/Auckland' })
    fails(403)
    await cron('2027-01-10T19:00:00Z')
    await cron('2027-01-11T01:00:00Z')
    expect(await rows()).toMatchObject([{ failed_days: 1 }])
  })

  it('starts counting again after a success', async () => {
    await register()
    fails(403)
    for (const day of ['10', '11']) await cron(`2027-01-${day}T12:30:00Z`)
    status = 201
    await cron('2027-01-12T12:30:00Z')
    expect(await rows()).toMatchObject([{ failed_days: 0 }])
    status = 403
    for (const day of ['13', '14']) await cron(`2027-01-${day}T12:30:00Z`)
    expect(await rows()).toHaveLength(1)
  })

  it.each([429, 500, 503])('never counts %i as a failed day', async (code) => {
    await register()
    fails(code)
    for (const day of ['10', '11', '12', '13']) await cron(`2027-01-${day}T12:30:00Z`)
    expect(await rows()).toMatchObject([{ failed_days: 0 }])
  })

  it('starts counting again for a new push address, but not for the same one', async () => {
    const { id, secret } = await register()
    const replace = (endpoint: string) => call(env, 'PUT', `/api/reminders/${id}`, { token: secret, body: entry(endpoint) })
    fails(403)
    await cron('2027-01-10T12:30:00Z')
    await replace(ENDPOINT)
    expect(await rows()).toMatchObject([{ failed_days: 1 }])
    await replace(`${ENDPOINT}-new`)
    expect(await rows()).toMatchObject([{ endpoint: `${ENDPOINT}-new`, failed_days: 0 }])
  })

  it('waits as long as the push service asks, and gives up when the reminder is too old', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await register()
    status = 429
    responseHeaders = { 'retry-after': '3600' }
    await cron('2027-01-10T12:30:00Z')
    expect((await rows())[0].next_send).toBe(at('2027-01-10T13:30:00Z'))
    for (const time of ['13:30', '14:30', '15:30']) await cron(`2027-01-10T${time}:00Z`)
    expect(push).toHaveBeenCalledTimes(4)
    expect(await rows()).toMatchObject([{ next_send: at('2027-01-11T12:30:00Z'), retry_slot: null }])
  })

  it('skips a reminder that is hours late', async () => {
    await register()
    await cron('2027-01-10T17:00:00Z')
    expect(push).not.toHaveBeenCalled()
    expect((await rows())[0].next_send).toBe(at('2027-01-11T12:30:00Z'))
  })

  it('does not log the push address when sending fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await register()
    push.mockRejectedValueOnce(new Error(`cannot reach ${ENDPOINT}`))
    await cron('2027-01-10T12:30:00Z')
    expect(logged).toHaveBeenCalled()
    expect(JSON.stringify(logged.mock.calls)).not.toContain('googleapis')
  })
})
