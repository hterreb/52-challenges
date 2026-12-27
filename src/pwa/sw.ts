/** Service worker: the app works offline, shows reminders and waits for a tap before it updates. */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { openApp, showReminder } from './reminder'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> }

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
