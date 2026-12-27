/** Web Push without a payload: only the VAPID token (RFC 8292) is needed, no message encryption. */
import { base64url, type Env } from './http'

/** A reminder that cannot be delivered within this time is not worth showing. */
export const PUSH_TTL_SECONDS = 4 * 60 * 60

/** Only the known push services, so the Worker cannot be made to call other servers. */
export function isPushAddress(endpoint: string): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  const host = url.hostname
  return (
    endpoint.length <= 2000 &&
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    (host === 'fcm.googleapis.com' ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.push.services.mozilla.com') ||
      host.endsWith('.notify.windows.com'))
  )
}

export type Vapid = Required<Pick<Env, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>>

export function vapidOf(env: Env): Vapid | undefined {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env
  return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT ? { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } : undefined
}

const encode = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)))

/** The `authorization` header for one push service. */
export async function vapidAuthorization(vapid: Vapid, endpoint: string, now: number): Promise<string> {
  // The public key is the uncompressed point: 0x04, x (32 bytes), y (32 bytes).
  const point = Uint8Array.from(atob(vapid.VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: vapid.VAPID_PRIVATE_KEY, x: base64url(point.slice(1, 33)), y: base64url(point.slice(33)) },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: vapid.VAPID_SUBJECT }
  const unsigned = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode(claims)}`
  // Web Crypto gives r and s side by side, which is what ES256 wants.
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned))
  return `vapid t=${unsigned}.${base64url(signature)}, k=${vapid.VAPID_PUBLIC_KEY}`
}
