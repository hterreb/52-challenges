/**
 * `POST /api/drive/sign-in` and `/api/drive/refresh`: Google gives access to a person's Drive only to an app that knows its
 * secret, so this step cannot run on the phone (D87). Nothing is stored or logged. The backup itself never comes here.
 */
import { DRIVE_SCOPE, type DriveAccess } from '../src/net/contract'
import { fail, isObject, json, NO_ADDRESS, readJson, type Env } from './http'

const isToken = (value: unknown): value is string => typeof value === 'string' && /^[\x21-\x7e]{1,2048}$/.test(value)

export async function drive(request: Request, env: Env, job: string): Promise<Response> {
  if (request.method !== 'POST') return fail(404, 'not_found')
  const { GOOGLE_CLIENT_ID: client_id, GOOGLE_CLIENT_SECRET: client_secret } = env
  if (!client_id || !client_secret) return fail(503, 'not_set_up')
  const read = await readJson(request, 8192)
  if (read instanceof Response) return read
  const signIn = job === 'sign-in'
  const keys = signIn ? ['code', 'verifier'] : ['permission']
  const { body } = read
  if (!isObject(body, keys) || !keys.every((key) => isToken(body[key]))) return fail(400, 'bad_request')
  const { code, verifier, permission } = body as Record<string, string>

  const answer = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: NO_ADDRESS,
    body: new URLSearchParams({
      client_id,
      client_secret,
      ...(signIn
        ? { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: `${new URL(request.url).origin}/` }
        : { grant_type: 'refresh_token', refresh_token: permission }),
    }),
  })
  const got = (await answer.json()) as Record<string, unknown>
  // A used code, or a permission that the person took back.
  if (got.error === 'invalid_grant') return fail(403, 'forbidden')
  // Anything else is a fault in our set-up or at Google, and has to be seen.
  if (!answer.ok || !isToken(got.access_token) || (signIn && !isToken(got.refresh_token))) throw new Error('unexpected answer from Google')
  if (!String(got.scope).split(' ').includes(DRIVE_SCOPE)) return fail(403, 'forbidden')
  return json({
    access: got.access_token,
    seconds: Number(got.expires_in) || 0,
    ...(signIn && { permission: got.refresh_token as string }),
  } satisfies DriveAccess)
}
