/**
 * What may leave in an error report (D56). A list of what stays, not of what goes: whatever the SDK adds in a later
 * version is dropped too. Pure, with no SDK import, so the Worker uses it as well.
 */
import type { ErrorEvent } from '@sentry/browser'

const noTail = (url?: string) => url?.replace(/[?#].*$/, '')

/** Kind of error, place in the code, app version. Never the message, breadcrumbs, extras or local variables. */
export function bare(event: ErrorEvent): ErrorEvent {
  const { event_id, timestamp, platform, level, release, environment, sdk, debug_meta, exception } = event
  return {
    type: undefined,
    event_id,
    timestamp,
    platform,
    level,
    release,
    environment,
    // 'never': Sentry must not fill in an address from the connection.
    sdk: { name: sdk?.name, version: sdk?.version, settings: { infer_ip: 'never' } },
    debug_meta,
    exception: exception && {
      values: exception.values?.map(({ type, mechanism, stacktrace }) => ({
        type,
        mechanism: mechanism && { type: mechanism.type, handled: mechanism.handled },
        stacktrace: stacktrace && {
          frames: stacktrace.frames?.map(({ filename, function: name, lineno, colno, in_app }) => ({
            filename: noTail(filename),
            function: name,
            lineno,
            colno,
            in_app,
          })),
        },
      })),
    },
  }
}

/** A report of the app: the bare report and the browser. */
export function scrubApp(event: ErrorEvent, userAgent: string | undefined): ErrorEvent {
  return { ...bare(event), request: { headers: userAgent ? { 'User-Agent': userAgent } : {} } }
}
