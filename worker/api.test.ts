import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { network, type Env } from './http'
import { call, NO_LIMITS, testEnv } from './test-env'

let test: Awaited<ReturnType<typeof testEnv>>
let env: Env

beforeAll(async () => {
  test = await testEnv()
  // Only there or not there: no test here gets as far as using them.
  env = { DB: test.DB, ...NO_LIMITS, VAPID_PUBLIC_KEY: 'a', VAPID_PRIVATE_KEY: 'b', VAPID_SUBJECT: 'c' }
})
afterAll(() => test.proxy.dispose())
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-10T08:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('every API', () => {
  it('takes writes only from the app’s own origin', async () => {
    for (const origin of ['https://other.example', 'null', null]) {
      expect((await call(env, 'POST', '/api/reminders', { body: {}, origin })).status).toBe(403)
      expect((await call(env, 'DELETE', '/api/reminders/some-id', { token: 'x', origin })).status).toBe(403)
    }
  })

  it('takes only JSON of a limited size', async () => {
    expect((await call(env, 'POST', '/api/reminders', { body: {}, headers: { 'content-type': 'text/plain' } })).status).toBe(400)
    expect((await call(env, 'POST', '/api/reminders', { body: '{' })).status).toBe(400)
    expect((await call(env, 'POST', '/api/reminders', { body: ' '.repeat(5000) })).status).toBe(413)
  })

  it('answers unknown paths and methods with a JSON 404 and no CORS', async () => {
    for (const [method, path] of [
      ['GET', '/api'],
      ['GET', '/api/nothing'],
      ['GET', '/api/reminders'],
      ['POST', '/api/push-key'],
      ['POST', '/api/reminders/'],
      ['GET', '/api/reminders/some-id/more'],
      // An app from before D91 still asks for its copy.
      ['GET', `/api/sync/${'i'.repeat(32)}`],
      ['PUT', `/api/sync/${'i'.repeat(32)}`],
      // And one from before D92 may still send its counts.
      ['POST', '/api/usage'],
      ['OPTIONS', '/api/reminders'],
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
    ['writes', 10, 'POST', '/api/reminders'],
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
    expect((await call(full, 'POST', '/api/reminders', { body: {} })).status).toBe(429)
    // Nothing is stored under this ID, and the answer says so.
    expect((await call(full, 'DELETE', '/api/reminders/some-id', { token: 'x' })).status).toBe(404)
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
    const answer = await call(broken, 'DELETE', '/api/reminders/some-id', { token: 'x' })
    expect(answer.status).toBe(500)
    expect(answer.body).toEqual({ error: 'server_error' })
    expect(logged).toHaveBeenCalledWith('request failed', 'TypeError')
    logged.mockRestore()
  })
})
