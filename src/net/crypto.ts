/**
 * The sync code and the encryption (D14). The code is 256 random bits made on the phone.
 * Sync ID, access token and AES-GCM key are derived from it with HKDF, so the server cannot
 * get from one to another.
 */

/** Crockford base32: no I, L, O or U, so that a typed code is hard to get wrong. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const BODY = 52
const APP = 'fifty-two sync v1'
/** Sizes the content is padded to, so that its size says little. The last one stays within MAX_SYNC_DATA. */
const BUCKETS = [32, 64, 128, 256, 512, 730].map((kib) => kib * 1024)

export const utf8 = (text: string) => new TextEncoder().encode(text)

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))

export const base64url = (bytes: Uint8Array) => toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

/** Two check digits, modulo 97: they catch any one wrong character and any two swapped neighbours. */
const checkDigits = (value: bigint) => String(value % 97n).padStart(2, '0')

export function formatCode(bytes: Uint8Array): string {
  let value = bytes.reduce((sum, byte) => (sum << 8n) | BigInt(byte), 0n)
  const check = checkDigits(value)
  let body = ''
  for (let i = 0; i < BODY; i++, value >>= 5n) body = ALPHABET[Number(value & 31n)] + body
  return (body + check).match(/.{1,6}/g)!.join('-')
}

export const newCode = () => formatCode(crypto.getRandomValues(new Uint8Array(32)))

/** The 32 bytes behind a typed code, or `undefined` if it has a mistake. */
export function parseCode(text: string): Uint8Array<ArrayBuffer> | undefined {
  const clean = text.toUpperCase().replace(/[\s-]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1')
  if (clean.length !== BODY + 2) return
  let value = 0n
  for (const char of clean.slice(0, BODY)) {
    const digit = ALPHABET.indexOf(char)
    if (digit < 0) return
    value = (value << 5n) | BigInt(digit)
  }
  if (value >> 256n || clean.slice(BODY) !== checkDigits(value)) return
  return Uint8Array.from({ length: 32 }, (_, i) => Number((value >> BigInt(8 * (31 - i))) & 255n))
}

export interface SyncKeys {
  id: string
  token: string
  key: CryptoKey
}

export async function deriveKeys(code: string): Promise<SyncKeys> {
  const secret = parseCode(code)
  if (!secret) throw new Error('bad code')
  const master = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits', 'deriveKey'])
  const hkdf = (use: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: utf8(APP), info: utf8(use) })
  const bits = async (use: string) => base64url(new Uint8Array(await crypto.subtle.deriveBits(hkdf(use), master, 256)))
  return {
    id: await bits('id'),
    token: await bits('token'),
    key: await crypto.subtle.deriveKey(hkdf('key'), master, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  }
}

/** The version is part of the seal: a blob cannot be passed off as another version or for another ID. */
const aad = (id: string, version: number) => utf8(`${APP}:${id}:${version}`)

export async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Response(bytes).body!.pipeThrough(stream)).arrayBuffer())
}

export class TooLarge extends Error {}

/** base64 of a fresh IV and the ciphertext of: length, gzipped JSON, zeros up to the next size. */
export async function encrypt({ id, key }: SyncKeys, version: number, value: unknown): Promise<string> {
  const packed = await pipe(utf8(JSON.stringify(value)), new CompressionStream('gzip'))
  const size = BUCKETS.find((bucket) => bucket >= packed.length + 4)
  if (!size) throw new TooLarge()
  const plain = new Uint8Array(size)
  new DataView(plain.buffer).setUint32(0, packed.length)
  plain.set(packed, 4)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(id, version) }, key, plain)
  const out = new Uint8Array(12 + sealed.byteLength)
  out.set(iv)
  out.set(new Uint8Array(sealed), 12)
  return toBase64(out)
}

/** Throws if the code is wrong, the data was changed or the version does not match. */
export async function decrypt({ id, key }: SyncKeys, version: number, data: string): Promise<unknown> {
  const bytes = fromBase64(data)
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: aad(id, version) },
      key,
      bytes.subarray(12),
    ),
  )
  const length = new DataView(plain.buffer).getUint32(0)
  return JSON.parse(new TextDecoder().decode(await pipe(plain.slice(4, 4 + length), new DecompressionStream('gzip'))))
}
