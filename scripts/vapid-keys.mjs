// Prints a new VAPID key pair. Run: node scripts/vapid-keys.mjs
// Keep the private key secret. A new pair ends every existing reminder.
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])
const raw = await crypto.subtle.exportKey('raw', publicKey)
const { d } = await crypto.subtle.exportKey('jwk', privateKey)
console.log(`VAPID_PUBLIC_KEY=${Buffer.from(raw).toString('base64url')}`)
console.log(`VAPID_PRIVATE_KEY=${d}`)
