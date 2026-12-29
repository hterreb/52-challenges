/** Service worker: the app works offline, shows reminders and waits for a tap before it updates. */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { openApp, showReminder } from './reminder'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> }

/**
 * The version on this phone shows only an empty page: before D89, a phone could store the start page in place of the script, or
 * a start page that names a script it does not have. Such a page cannot offer the update, so the new version takes over at once.
 */
let stuck = false
async function repair() {
  const page = await caches.match('/index.html', { ignoreSearch: true })
  const script = (await page?.text())?.match(/src="([^"]+\.js)"/)?.[1]
  if (!script) return
  const stored = await caches.match(script)
  if (stored?.headers.get('content-type')?.includes('javascript')) return
  stuck = true
  // The new version keeps files that it finds here, so a wrong one must go.
  for (const name of await caches.keys()) await (await caches.open(name)).delete(script)
  await self.skipWaiting()
}
// Before the line that stores the new files, so that it sees the old ones.
self.addEventListener('install', (event) => event.waitUntil(repair()))
self.addEventListener('activate', (event) => {
  if (!stuck) return
  // Not waited for: the page loads only once this version is active.
  const reload = (pages: readonly WindowClient[]) => pages.forEach((page) => void page.navigate(page.url).catch(() => {}))
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(reload))
})

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
// Every page load gets the app shell. /api/* always goes to the network.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }))

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
})

// The message is empty (D12): the text is written here, from what is on this device.
self.addEventListener('push', (event) => event.waitUntil(showReminder(self.registration)))

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openApp(self.clients))
})
