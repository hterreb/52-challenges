import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DRIVE_SCOPE } from '../src/net/contract'
import type { Env } from './http'
import { call, NO_LIMITS, ORIGIN } from './test-env'

const env = { ...NO_LIMITS, GOOGLE_CLIENT_ID: 'our-id', GOOGLE_CLIENT_SECRET: 'our-secret' } as unknown as Env
const google = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const answer = (body: object, status = 200) => google.mockImplementation(async () => Response.json(body, { status }))
const GRANTED = { access_token: 'access', expires_in: 3599, scope: DRIVE_SCOPE, refresh_token: 'lasting' }

beforeEach(() => {
  google.mockReset()
  vi.stubGlobal('fetch', google)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const signIn = (body: unknown = { code: 'code', verifier: 'verifier' }, from = env) => call(from, 'POST', '/api/drive/sign-in', { body })
const refresh = () => call(env, 'POST', '/api/drive/refresh', { body: { permission: 'lasting' } })
const sent = () => Object.fromEntries(google.mock.calls[0]![1].body as URLSearchParams)

it('turns a code into a permission, and sends the secret only to Google', async () => {
  answer(GRANTED)
  const got = await signIn()
  expect(got.body).toEqual({ access: 'access', seconds: 3599, permission: 'lasting' })
  expect(google.mock.calls[0]![0]).toBe('https://oauth2.googleapis.com/token')
  expect(sent()).toEqual({
    client_id: 'our-id', client_secret: 'our-secret', grant_type: 'authorization_code', code: 'code', code_verifier: 'verifier',
    redirect_uri: `${ORIGIN}/`,
  })
  // No address of the person goes along.
  expect(google.mock.calls[0]![1].headers).toMatchObject({ 'cf-connecting-ip': '0.0.0.0' })
})

it('turns the permission into new access', async () => {
  const { refresh_token: _, ...renewed } = GRANTED
  answer(renewed)
  expect((await refresh()).body).toEqual({ access: 'access', seconds: 3599 })
  expect(sent()).toEqual({ client_id: 'our-id', client_secret: 'our-secret', grant_type: 'refresh_token', refresh_token: 'lasting' })
})

it('says no when Google does, or when the person left out the access to Drive', async () => {
  answer({ error: 'invalid_grant' }, 400)
  expect((await refresh()).status).toBe(403)
  answer({ ...GRANTED, scope: 'openid' })
  expect((await signIn()).status).toBe(403)
})

it('reports a fault in our set-up as a fault, without the answer from Google', async () => {
  for (const [body, status] of [[{ error: 'invalid_client', error_description: 'our-secret' }, 401], [{ scope: DRIVE_SCOPE }, 200]] as const) {
    answer(body, status)
    const got = await signIn()
    expect([got.status, got.body]).toEqual([500, { error: 'server_error' }])
  }
})

it('takes only its own requests, and asks Google nothing for others', async () => {
  for (const body of [{}, { code: 'code' }, { code: 'co de', verifier: 'v' }, { code: 1, verifier: 'v' }, { code: 'c', verifier: 'v', more: 'x' }, { code: 'c'.repeat(2049), verifier: 'v' }]) {
    expect((await signIn(body)).status).toBe(400)
  }
  expect((await signIn({ code: 'c'.repeat(9000), verifier: 'v' })).status).toBe(413)
  expect((await signIn(undefined, { ...env, GOOGLE_CLIENT_SECRET: undefined })).status).toBe(503)
  expect((await call(env, 'GET', '/api/drive/refresh')).status).toBe(404)
  expect((await call(env, 'POST', '/api/drive/other', { body: {} })).status).toBe(404)
  expect((await call(env, 'POST', '/api/drive/refresh', { body: { permission: 'x' }, origin: 'https://other.example' })).status).toBe(403)
  expect(google).not.toHaveBeenCalled()
})
