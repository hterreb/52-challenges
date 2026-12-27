/** The push subscription of this device. Sending it to the server is the job of src/net. */
import { getInstallState } from './install'

export type PushSupport = 'supported' | 'needsInstall' | 'denied' | 'unsupported'

export type SubscribeResult =
  | { ok: true; subscription: PushSubscription }
  /** 'dismissed': the question was closed without an answer and can be asked again. */
  | { ok: false; reason: 'denied' | 'dismissed' | 'unsupported' | 'failed' }

const hasPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export function pushSupport(): PushSupport {
  // On iPhone and iPad, push works only in the installed app.
  const install = getInstallState()
  if (install === 'iosSafari' || install === 'iosOther') return 'needsInstall'
  if (!hasPush()) return 'unsupported'
  return Notification.permission === 'denied' ? 'denied' : 'supported'
}

/** `ready` never settles without a registration (as in development), so look for one first. */
async function worker(): Promise<ServiceWorkerRegistration | undefined> {
  if (!hasPush() || !(await navigator.serviceWorker.getRegistration())) return
  return navigator.serviceWorker.ready
}

function decodeKey(base64url: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64url.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function sameKey(subscription: PushSubscription, key: Uint8Array): boolean {
  const old = new Uint8Array(subscription.options.applicationServerKey ?? new ArrayBuffer(0))
  return old.length === key.length && old.every((byte, i) => byte === key[i])
}

/** Call from a tap: it may ask for permission. */
export async function subscribePush(publicKey: string): Promise<SubscribeResult> {
  if (!hasPush()) return { ok: false, reason: 'unsupported' }
  try {
    // First, with nothing awaited before it, so the browser still sees the tap.
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return { ok: false, reason: permission === 'denied' ? 'denied' : 'dismissed' }
    const registration = await worker()
    if (!registration) return { ok: false, reason: 'unsupported' }
    const key = decodeKey(publicKey)
    let subscription = await registration.pushManager.getSubscription()
    // A subscription made with an older server key would never receive anything.
    if (subscription && !sameKey(subscription, key)) {
      await subscription.unsubscribe()
      subscription = null
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    return { ok: true, subscription }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  return (await (await worker())?.pushManager.getSubscription()) ?? null
}

/** Returns the address that was removed, so the server can be told. */
export async function unsubscribePush(): Promise<string | undefined> {
  const subscription = await currentSubscription()
  await subscription?.unsubscribe()
  return subscription?.endpoint
}
