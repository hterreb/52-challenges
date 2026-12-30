/**
 * Encrypts what the database holds about a phone (D92). Someone who gets only the database can read no push address, time
 * or time zone. The server itself can, because it has to know where and when to send.
 */
import { base64url, fromBase64, toBase64, utf8 } from '../src/net/crypto'
import type { Vapid } from './push'

/**
 * Both keys come from the push key, which is a secret of the Worker and never in the database. Another push key makes every
 * entry unreadable, and that is right: the push services take no reminder for the old addresses with it either.
 */
export async function sealer(vapid: Vapid) {
  const master = await crypto.subtle.importKey('raw', fromBase64(vapid.VAPID_PRIVATE_KEY), 'HKDF', false, ['deriveKey'])
  const hkdf = (use: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: utf8(`52 reminders ${use}`) })
  const [lock, print] = await Promise.all([
    crypto.subtle.deriveKey(hkdf('entry'), master, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    crypto.subtle.deriveKey(hkdf('address'), master, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ])
  return {
    /** The same for the same address, and says nothing about it without the key. */
    fingerprint: async (address: string) => base64url(new Uint8Array(await crypto.subtle.sign('HMAC', print, utf8(address)))),
    /** The ID is part of the seal, so an entry cannot be passed off as another one. */
    async seal(id: string, value: unknown): Promise<string> {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(id) }, lock, utf8(JSON.stringify(value)))
      return `${toBase64(iv)}.${toBase64(new Uint8Array(data))}`
    },
    /** Throws if the key is another one or the entry was changed. */
    async open<T>(id: string, sealed: string): Promise<T> {
      const [iv, data] = sealed.split('.').map(fromBase64)
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: utf8(id) }, lock, data)))
    },
  }
}
