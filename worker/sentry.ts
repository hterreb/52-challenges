// Sentry error reporting for the Worker (D56). Off while the SENTRY_DSN var is empty.
// A report holds the kind of error, the place in the code, the app version, the method and the API area. Never the error
// message, the rest of the path (it is a private ID), the query, other headers, the body or the client address.
import type { ErrorEvent } from '@sentry/cloudflare'
import { bare } from '../src/monitoring/scrub'
import { NO_ADDRESS, type Env } from './http'

declare const __APP_VERSION__: string

/** The bundle, as Cloudflare names it in a stack. */
const WORKER_FILE = /^(?:file:\/\/)?\/?(?:assets\/)?[\w-]+\.js$/
const HEADER_ALLOWLIST = new Set(['content-type', 'content-length'])

/** `/api/reminders/abc` becomes `/api/reminders`. */
function area(url: string | undefined): string | undefined {
  try {
    return new URL(url!).pathname.split('/').slice(0, 3).join('/')
  } catch {
    return undefined
  }
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const safe = bare(event, (file) => WORKER_FILE.test(file)) as ErrorEvent
  if (event.request) {
    const { url, method, headers } = event.request
    const kept = Object.entries(headers ?? {}).filter(([name]) => HEADER_ALLOWLIST.has(name.toLowerCase()))
    safe.request = { url: area(url), method, headers: Object.fromEntries(kept) }
  }
  return safe
}

// SDK v11 has no sendDefaultPii option; dataCollection replaces it. Everything personal is off.
const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [] as never[],
  urlQueryParams: false,
  stackFrameVariables: false,
  databaseQueryData: false,
  queues: false,
} as const

export function sentryOptions(env: Env) {
  return {
    dsn: env.SENTRY_DSN || undefined,
    release: __APP_VERSION__,
    dataCollection,
    sendClientReports: false,
    // No trace headers on our requests: a push service must not learn about our project.
    tracePropagationTargets: [],
    // Said outright, as in errors.ts, so that Cloudflare adds no client address.
    transportOptions: { headers: NO_ADDRESS },
    beforeSend: scrubEvent,
    beforeBreadcrumb: () => null,
  }
}
