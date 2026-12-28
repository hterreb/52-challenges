/** The Sentry SDK of the app. Loaded with `import()` after consent only, never in the first bundle. */
import * as Sentry from '@sentry/browser'
import { loadDevice } from '../store'
import { scrubApp } from './scrub'

export function init(): void {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    // Through our own server, so the phone never contacts Sentry.
    tunnel: '/api/errors',
    release: __APP_VERSION__,
    environment: import.meta.env.MODE,
    // Only what finds uncaught errors. No breadcrumbs, sessions, tracing or replay.
    defaultIntegrations: false,
    integrations: [
      Sentry.globalHandlersIntegration(),
      Sentry.browserApiErrorsIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
    ],
    maxBreadcrumbs: 0,
    // Nothing about the person. `userInfo` also tells Sentry not to take the address from the connection.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    sendClientReports: false,
    // Asked for each report, so that turning reports off (or erasing everything) stops them at once.
    beforeSend: async (event) => ((await loadDevice()).errorReports ? scrubApp(event, navigator.userAgent, location.origin) : null),
  })
}

export const report = (error: unknown) => void Sentry.captureException(error)
