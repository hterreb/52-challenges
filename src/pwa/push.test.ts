import { afterEach, describe, expect, it, vi } from 'vitest'
import { subscribePush, unsubscribePush } from './push'

afterEach(() => vi.unstubAllGlobals())

/** 'AQID' is the key bytes 1, 2, 3. */
function browser(permission: NotificationPermission, oldKey?: number[]) {
  const old = oldKey && {
    endpoint: 'old',
    options: { applicationServerKey: new Uint8Array(oldKey).buffer },
    unsubscribe: vi.fn(async () => true),
  }
  const pushManager = {
    getSubscription: vi.fn(async () => old ?? null),
    subscribe: vi.fn(async () => ({ endpoint: 'new' })),
  }
  const registration = { pushManager }
  const Notification = { permission, requestPermission: vi.fn(async () => permission) }
  vi.stubGlobal('Notification', Notification)
  vi.stubGlobal('window', { Notification, PushManager: {} })
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: async () => registration, ready: Promise.resolve(registration) },
  })
  return { old, pushManager }
}

describe('subscribePush', () => {
  it('reports a refused permission and does not subscribe', async () => {
    const { pushManager } = browser('denied')
    expect(await subscribePush('AQID')).toEqual({ ok: false, reason: 'denied' })
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('keeps a subscription made with the same server key', async () => {
    const { old, pushManager } = browser('granted', [1, 2, 3])
    expect(await subscribePush('AQID')).toEqual({ ok: true, subscription: old })
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('subscribes again when the server key has changed', async () => {
    const { old, pushManager } = browser('granted', [9, 9, 9])
    expect(await subscribePush('AQID')).toEqual({ ok: true, subscription: { endpoint: 'new' } })
    expect(old!.unsubscribe).toHaveBeenCalledOnce()
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([1, 2, 3]),
    })
  })
})

it('unsubscribePush returns the address it removed', async () => {
  const { old } = browser('granted', [1, 2, 3])
  expect(await unsubscribePush()).toBe('old')
  expect(old!.unsubscribe).toHaveBeenCalledOnce()
})
