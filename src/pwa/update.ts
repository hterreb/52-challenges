/**
 * Registers the service worker and offers updates. Written by hand because the plugin's
 * register script reloads every open tab when one of them updates.
 */
import { useSyncExternalStore } from 'react'

let registration: ServiceWorkerRegistration | undefined
let ready = false
const listeners = new Set<() => void>()

export function watchRegistration(found: ServiceWorkerRegistration): void {
  registration = found
  const check = () => {
    // Without an active worker this is the first install, not an update.
    if (ready || !found.waiting || !found.active) return
    ready = true
    listeners.forEach((listener) => listener())
  }
  const follow = () => found.installing?.addEventListener('statechange', check)
  found.addEventListener('updatefound', follow)
  follow()
  check()
}

/** Switches to the new version and reloads this page. Only ever called from a tap. */
export function applyUpdate(reload = () => window.location.reload()): void {
  const worker = registration?.waiting
  // No waiting worker: another tab has already switched, so a reload is enough.
  if (!worker) return reload()
  worker.addEventListener('statechange', () => {
    if (worker.state === 'activated') reload()
  })
  worker.postMessage({ type: 'SKIP_WAITING' })
}

/** Call once at start-up. There is no service worker in development. */
export function registerPwa(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  navigator.serviceWorker.register('/sw.js').then(
    (found) => {
      watchRegistration(found)
      // An installed app can stay open for days: look again when it comes back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') found.update().catch(() => {})
      })
    },
    (error: unknown) => console.warn('Offline use is not available:', error),
  )
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useUpdate(): { ready: boolean; apply(): void } {
  return { ready: useSyncExternalStore(subscribe, () => ready), apply: () => applyUpdate() }
}
