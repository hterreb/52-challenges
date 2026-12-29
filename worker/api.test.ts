import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import config from '../wrangler.jsonc?raw'
import { PRIVATE_SYNC } from '../src/config'
import { MAX_SYNC_DATA, MAX_USAGE_ENTRIES, SYNC_ROOM, USAGE_COUNTERS, USAGE_KEYS } from '../src/net/contract'
import worker from './index'
import { network, type Env } from './http'
import { call, ctx, NO_LIMITS, testEnv } from './test-env'

let test: Awaited<ReturnType<typeof testEnv>>
let env: Env

beforeAll(async () => {
  test = await testEnv()
  env = { DB: test.DB, ...NO_LIMITS, SYNC_ENABLED: 'true' }
})
afterAll(() => test.proxy.dispose())
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-10T08:00:00Z') })
  await env.DB.batch([env.DB.prepare('DELETE FROM sync'), env.DB.prepare('DELETE FROM usage')])
})
afterEach(() => {
  vi.useRealTimers()
})

const ID = 'i'.repeat(32)
const TOKEN = 't'.repeat(43)
const put = (version: number, data = 'Y2lwaGVy', token = TOKEN) =>
  call(env, 'PUT', `/api/sync/${ID}`, { token, body: { version, data } })
const get = (token = TOKEN) => call(env, 'GET', `/api/sync/${ID}`, { token })

describe('sync', () => {
  it('stores a blob with a version and reports conflicts', async () => {
    expect((await get()).status).toBe(404)
    expect((await put(3)).body).toEqual({ error: 'conflict', version: 0 })
    expect((await put(0, 'b25l')).body).toEqual({ version: 1 })
    expect((await put(1, 'dHdv')).body).toEqual({ version: 2 })
    for (const stale of [await put(1, 'b2xk'), await put(0, 'b2xk')]) {
      expect(stale.status).toBe(409)
      expect(stale.body).toEqual({ error: 'conflict', version: 2 })
    }
    expect((await get()).body).toEqual({ version: 2, data: 'dHdv' })
  })

  it('needs the right token and stores only its hash', async () => {
    await put(0)
    const wrong = 'w'.repeat(43)
    for (const answer of [
      await get(wrong),
      await put(1, 'bmV3', wrong),
      await call(env, 'DELETE', `/api/sync/${ID}`, { token: wrong }),
    ]) {
      expect(answer.status).toBe(403)
    }
    expect((await get()).body.version).toBe(1)
    expect(JSON.stringify(await env.DB.prepare('SELECT * FROM sync').all())).not.toContain(TOKEN)
  })

  it('deletes', async () => {
    await put(0)
    expect((await call(env, 'DELETE', `/api/sync/${ID}`, { token: TOKEN })).status).toBe(200)
    expect((await get()).status).toBe(404)
  })

  it('limits the size and the form of what is stored', async () => {
    expect((await put(0, 'a'.repeat(MAX_SYNC_DATA + 1))).status).toBe(413)
    expect((await put(0, 'a'.repeat(MAX_SYNC_DATA + 500))).status).toBe(413)
    expect((await put(0, '{"name":"Sam"}')).status).toBe(400)
    expect((await put(-1)).status).toBe(400)
    expect((await call(env, 'PUT', `/api/sync/${ID}`, { token: TOKEN, body: { version: 0, data: 'YQ', name: 'Sam' } })).status).toBe(400)
    expect((await call(env, 'GET', '/api/sync/short', { token: TOKEN })).status).toBe(400)
    expect((await call(env, 'GET', `/api/sync/${ID}`)).status).toBe(400)
    expect((await put(0, 'a'.repeat(MAX_SYNC_DATA))).status).toBe(200)
  })

  it('is off unless SYNC_ENABLED is "true", but still deletes', async () => {
    for (const value of [undefined, 'false', 'TRUE', '1']) {
      const off = { ...env, SYNC_ENABLED: value }
      for (const method of ['GET', 'PUT']) {
        const answer = await call(off, method, `/api/sync/${ID}`, { token: TOKEN, body: method === 'PUT' ? { version: 0, data: 'YQ' } : undefined })
        expect(answer.status).toBe(503)
        expect(answer.body).toEqual({ error: 'sync_off' })
      }
      expect((await call(off, 'DELETE', `/api/sync/${ID}`, { token: TOKEN })).status).toBe(200)
    }
  })

  it('is on in the committed configuration, together with the switch of the app (D80)', () => {
    expect(PRIVATE_SYNC).toBe(true)
    expect(config).toContain('"SYNC_ENABLED": "true"')
  })

  it('keeps one copy for each person: a new one replaces the old one (D81)', async () => {
    for (let version = 0; version < 5; version++) await put(version, `YQ${version}`)
    expect(await env.DB.prepare('SELECT version, data FROM sync').all()).toMatchObject({ results: [{ version: 5, data: 'YQ4' }] })
  })

  it('takes no new copy when the database is nearly full, but changes to one that is there (D81)', async () => {
    const { create, change } = SYNC_ROOM
    const other = () => call(env, 'PUT', `/api/sync/${'o'.repeat(32)}`, { token: TOKEN, body: { version: 0, data: 'YQ' } })
    await put(0)
    try {
      // What the database reports is real: a few tables are more than no bytes at all.
      SYNC_ROOM.create = 0
      expect(await other()).toMatchObject({ status: 507, body: { error: 'full' } })
      expect((await put(1)).status).toBe(200)
      SYNC_ROOM.change = 0
      expect(await put(2)).toMatchObject({ status: 507, body: { error: 'full' } })
      expect((await get()).status).toBe(200)
    } finally {
      Object.assign(SYNC_ROOM, { create, change })
    }
    expect((await other()).status).toBe(200)
  })

  it('deletes blobs that were not used for twelve months', async () => {
    await put(0)
    const run = (iso: string) => worker.scheduled({ scheduledTime: Date.parse(iso) } as ScheduledController, env, ctx)
    vi.setSystemTime(Date.parse('2027-06-01T00:00:00Z'))
    await get() // reading counts as use
    await run('2028-05-31T00:00:00Z')
    expect((await get()).status).toBe(200)
    await run('2029-06-02T00:00:00Z')
    expect((await get()).status).toBe(404)
  })
})

describe('usage counts', () => {
  const send = (counts: unknown) => call(env, 'POST', '/api/usage', { body: { counts } })
  const stored = async () => (await env.DB.prepare('SELECT * FROM usage ORDER BY day, key').all()).results

  it('adds to one row for each day and key, and keeps nothing else', async () => {
    const counts = [
      { key: 'week1.done', n: 1 },
      { key: 'swapped:lib:sugary-drinks', n: 2 },
      { key: 'hidden:own', n: 1 },
    ]
    expect((await call(env, 'POST', '/api/usage', { body: { counts }, headers: { 'cf-connecting-ip': '192.0.2.1', 'user-agent': 'X' } })).status).toBe(200)
    await send([{ key: 'week1.done', n: 1 }])
    vi.setSystemTime(Date.parse('2027-01-11T00:00:00Z'))
    await send([{ key: 'week1.done', n: 1 }])
    expect(await stored()).toEqual([
      { day: '2027-01-10', key: 'hidden:own', count: 1 },
      { day: '2027-01-10', key: 'swapped:lib:sugary-drinks', count: 2 },
      { day: '2027-01-10', key: 'week1.done', count: 2 },
      { day: '2027-01-11', key: 'week1.done', count: 1 },
    ])
  })

  it('writes at most as many rows as there are counters', async () => {
    const counts = [...USAGE_KEYS].slice(0, MAX_USAGE_ENTRIES).map((key) => ({ key, n: 1 }))
    let written = 0
    const prepare = (sql: string) => ({
      bind: (...values: unknown[]) => ({
        run: async () => (written = (await env.DB.prepare(sql).bind(...values).run()).meta.rows_written),
      }),
    })
    // The first batch of a day writes most, because each new row has an index entry too.
    expect((await call({ ...env, DB: { prepare } as unknown as D1Database }, 'POST', '/api/usage', { body: { counts } })).status).toBe(200)
    expect(written).toBeGreaterThanOrEqual(MAX_USAGE_ENTRIES)
    expect(written).toBeLessThanOrEqual(USAGE_KEYS.size)
  })

  it('accepts every counter of the contract', async () => {
    expect((await send(USAGE_COUNTERS.map((key) => ({ key, n: 1 })))).status).toBe(200)
  })

  it('takes a count for every library card that can be counted', async () => {
    const keys = [...USAGE_KEYS].filter((key) => key.includes(':'))
    expect(keys).toContain('hidden:lib:walk')
    expect(keys).toContain('swapped:lib:smoking')
    for (let i = 0; i < keys.length; i += 50) {
      expect((await send(keys.slice(i, i + 50).map((key) => ({ key, n: 1 })))).status).toBe(200)
    }
  })

  it.each([
    ['an unknown key', [{ key: 'name', n: 1 }]],
    ['an own challenge by ID', [{ key: 'hidden:own:1234', n: 1 }]],
    ['free text', [{ key: 'hidden:lib:My secret', n: 1 }]],
    ['a challenge that is not in the library', [{ key: 'hidden:lib:my-secret', n: 1 }]],
    ['a hidden card with a safety check', [{ key: 'hidden:lib:alcohol', n: 1 }]],
    ['a swapped card with a safety check', [{ key: 'swapped:lib:overnight-fast', n: 1 }]],
    ['a large number', [{ key: 'week1.done', n: 11 }]],
    ['a negative number', [{ key: 'week1.done', n: -1 }]],
    ['a fraction', [{ key: 'week1.done', n: 1.5 }]],
    ['a repeated key', [{ key: 'week1.done', n: 1 }, { key: 'week1.done', n: 1 }]],
    ['another field', [{ key: 'week1.done', n: 1, id: 'abc' }]],
    ['too many entries', [...USAGE_KEYS].slice(0, 51).map((key) => ({ key, n: 1 }))],
    ['nothing', []],
  ])('refuses %s', async (_, counts) => {
    expect((await send(counts)).status).toBe(400)
    expect(await stored()).toEqual([])
  })
})

describe('every API', () => {
  const count = { counts: [{ key: 'week1.done', n: 1 }] }

  it('takes writes only from the app’s own origin', async () => {
    for (const origin of ['https://other.example', 'null', null]) {
      expect((await call(env, 'POST', '/api/usage', { body: count, origin })).status).toBe(403)
      expect((await call(env, 'DELETE', `/api/sync/${ID}`, { token: TOKEN, origin })).status).toBe(403)
    }
  })

  it('takes only JSON of a limited size', async () => {
    expect((await call(env, 'POST', '/api/usage', { body: count, headers: { 'content-type': 'text/plain' } })).status).toBe(400)
    expect((await call(env, 'POST', '/api/usage', { body: '{' })).status).toBe(400)
    expect((await call(env, 'POST', '/api/usage', { body: ' '.repeat(5000) })).status).toBe(413)
    expect((await call(env, 'POST', '/api/reminders', { body: ' '.repeat(5000) })).status).not.toBe(200)
  })

  it('answers unknown paths and methods with a JSON 404 and no CORS', async () => {
    for (const [method, path] of [
      ['GET', '/api'],
      ['GET', '/api/nothing'],
      ['GET', '/api/usage'],
      ['GET', '/api/sync'],
      ['GET', '/api/reminders'],
      ['POST', '/api/push-key'],
      ['POST', '/api/reminders/'],
      ['GET', `/api/sync/${ID}/more`],
      ['OPTIONS', '/api/usage'],
    ]) {
      const answer = await call(env, method, path)
      expect(answer.status, `${method} ${path}`).toBe(404)
      expect(answer.body).toEqual({ error: 'not_found' })
      expect(answer.headers.get('access-control-allow-origin')).toBeNull()
    }
  })

  it('sends security headers', async () => {
    const { headers } = await call(env, 'GET', '/api/health')
    expect(headers.get('cache-control')).toBe('no-store')
    expect(headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(headers.get('referrer-policy')).toBe('no-referrer')
    expect(headers.get('strict-transport-security')).toContain('max-age=')
  })

  it.each([
    ['reads', 60, 'GET', '/api/push-key'],
    ['writes', 10, 'POST', '/api/usage'],
    ['error reports', 5, 'POST', '/api/errors'],
  ])('limits %s to %i a minute for each client, through the platform binding', async (_, limit, method, path) => {
    const limited = { ...env, ...test.platformLimits }
    const from = async (ip: string) =>
      // Nothing that is stored: the database would only slow this down.
      (await call(limited, method, path, { body: method === 'POST' ? {} : undefined, headers: { 'cf-connecting-ip': ip } })).status
    // The limit is for a clock minute, so a run that crosses into the next one gets up to twice as many through.
    let passed = 0
    while (passed <= 2 * limit && (await from('192.0.2.7')) !== 429) passed++
    expect(passed).toBeGreaterThanOrEqual(limit)
    expect(passed).toBeLessThanOrEqual(2 * limit)
    expect(await from('192.0.2.7')).toBe(429)
    expect(await from('192.0.2.8')).not.toBe(429)
  })

  it('never holds back deleting because of too many writes', async () => {
    const full = { ...env, WRITE_LIMIT: { limit: async () => ({ success: false }) } }
    expect((await call(full, 'POST', '/api/usage', { body: count })).status).toBe(429)
    expect((await call(full, 'PUT', `/api/sync/${ID}`, { token: TOKEN, body: { version: 0, data: 'YQ' } })).status).toBe(429)
    expect((await call(full, 'DELETE', `/api/sync/${ID}`, { token: TOKEN })).status).toBe(200)
  })

  it('counts all IPv6 addresses of one network as one client', () => {
    expect(network('192.0.2.7')).toBe('192.0.2.7')
    expect(network('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2')
    expect(network('2001:db8:1:2::1')).toBe('2001:db8:1:2')
    expect(network('2001:db8::1')).toBe('2001:db8:0:0')
    expect(network('2001:db8::2:0:0:0:1')).toBe('2001:db8:0:2')
    expect(network('::1')).toBe('0:0:0:0')
  })

  it('answers a fault without details', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = { ...env, DB: undefined as unknown as D1Database }
    const answer = await call(broken, 'GET', `/api/sync/${ID}`, { token: TOKEN })
    expect(answer.status).toBe(500)
    expect(answer.body).toEqual({ error: 'server_error' })
    expect(logged).toHaveBeenCalledWith('request failed', 'TypeError')
    logged.mockRestore()
  })
})
