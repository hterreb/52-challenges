import type { ApiError } from '../src/net/contract'

export interface Env {
  DB: D1Database
  RATE_LIMIT: RateLimit
  WRITE_LIMIT: RateLimit
  REPORT_LIMIT: RateLimit
  SYNC_ENABLED?: string
  SENTRY_DSN?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

/** Headers of every API answer. The app's pages get theirs from public/_headers. */
const HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
}

/** Cloudflare lets a Worker set these for servers outside its network. Said outright, so no client address goes along. */
export const NO_ADDRESS = { 'cf-connecting-ip': '0.0.0.0', 'x-forwarded-for': '0.0.0.0' }

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS })

export const fail = (status: number, error: ApiError) => json({ error }, status)

/** One connection has billions of IPv6 addresses, which share the first 64 bits. An IPv4 address stays as it is. */
export function network(address: string): string {
  if (!address.includes(':')) return address
  const [head, tail = []] = address.split('::').map((part) => (part ? part.split(':') : []))
  const zeros = Array<string>(8 - head.length - tail.length).fill('0')
  return [...head, ...zeros, ...tail].slice(0, 4).join(':')
}

/** The body as text, or the error answer. The limit counts bytes as they arrive, not what the sender claims. */
export async function readText(request: Request, maxBytes: number): Promise<string | Response> {
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = request.body?.getReader()
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength
    if (size > maxBytes) {
      await reader!.cancel()
      return fail(413, 'too_large')
    }
    chunks.push(part.value)
  }
  return new Blob(chunks).text()
}

/** The body as JSON, or the error answer. */
export async function readJson(request: Request, maxBytes: number): Promise<{ body: unknown } | Response> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return fail(400, 'bad_request')
  const text = await readText(request, maxBytes)
  if (text instanceof Response) return text
  try {
    return { body: JSON.parse(text) }
  } catch {
    return fail(400, 'bad_request')
  }
}

/** A plain object with no other keys than these. */
export function isObject(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).every((k) => keys.includes(k))
}

export const bearer = (request: Request) => request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{1,128})$/)?.[1]

export const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const randomId = (bytes: number) => base64url(crypto.getRandomValues(new Uint8Array(bytes)))

export const hash = async (secret: string) => base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)))

/** Compares a secret with a stored hash in a time that does not depend on where they differ. */
export async function matches(secret: string, storedHash: string): Promise<boolean> {
  const actual = await hash(secret)
  let difference = actual.length ^ storedHash.length
  for (let i = 0; i < actual.length; i++) difference |= actual.charCodeAt(i) ^ storedHash.charCodeAt(i)
  return difference === 0
}
