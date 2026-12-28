/**
 * What may leave in an error report (D56). A list of what stays, not of what goes: whatever the SDK adds in a later
 * version is dropped too. Pure, with no SDK import, so the Worker uses it as well.
 */
import type { ErrorEvent } from '@sentry/browser'

const noTail = (url?: string) => url?.replace(/[?#].*$/, '')

/** A text only if it has the expected form, because an error or a sender can put anything there. */
const only = (pattern: RegExp, text: unknown) => (typeof text === 'string' && pattern.test(text) ? text : undefined)
const yesNo = (value: unknown) => (typeof value === 'boolean' ? value : undefined)
/** Such as `new Card`, `Object.<anonymous>` or `t [as run]`. */
const FUNCTION = /^(?:(?:async|new|get|set) )*[\w$.<>#*/?]{1,100}(?: \[as [\w$]{1,60}\])?$/

/**
 * Kind of error, place in the code, app version. Never the message, breadcrumbs, extras or local variables.
 * `isOurs`: a file of our own code. The SDK also takes a line of the message for a place in the code if it starts with “at”.
 */
export function bare(event: ErrorEvent, isOurs: (file: string) => boolean): ErrorEvent {
  const { event_id, timestamp, platform, level, release, environment, sdk, debug_meta, exception } = event
  return {
    type: undefined,
    event_id: only(/^[\da-f]{32}$/, event_id),
    timestamp: typeof timestamp === 'number' ? timestamp : undefined,
    platform: only(/^\w{1,20}$/, platform),
    level: only(/^\w{1,20}$/, level) as ErrorEvent['level'],
    release: only(/^[\w.-]{1,40}$/, release),
    environment: only(/^\w{1,20}$/, environment),
    // 'never': Sentry must not fill in an address from the connection.
    sdk: { name: only(/^[\w.]{1,60}$/, sdk?.name), version: only(/^[\w.-]{1,40}$/, sdk?.version), settings: { infer_ip: 'never' } },
    debug_meta: debug_meta && {
      images: debug_meta.images?.flatMap((image) =>
        image.type === 'sourcemap' && isOurs(image.code_file) && only(/^[\da-f-]{36}$/i, image.debug_id)
          ? [{ type: image.type, code_file: image.code_file, debug_id: image.debug_id }]
          : [],
      ),
    },
    exception: exception && {
      values: exception.values?.map(({ type, mechanism, stacktrace }) => ({
        // Without a kind, Sentry would show nothing at all.
        type: only(/^[A-Za-z]{1,40}$/, type) ?? 'Error',
        mechanism: mechanism && { type: only(/^[\w.]{1,80}$/, mechanism.type) ?? 'generic', handled: yesNo(mechanism.handled) },
        stacktrace: stacktrace && {
          frames: stacktrace.frames
            ?.map((frame) => ({ ...frame, filename: noTail(frame.filename) }))
            .filter(({ filename }) => filename && isOurs(filename))
            .map(({ filename, function: name, lineno, colno, in_app }) => ({
              filename,
              function: only(FUNCTION, name),
              lineno: Number(lineno) || undefined,
              colno: Number(colno) || undefined,
              in_app: yesNo(in_app),
            })),
        },
      })),
    },
  }
}

/** A report of the app at this address: the bare report and the browser. */
export function scrubApp(event: ErrorEvent, userAgent: string | undefined, origin: string): ErrorEvent {
  const folder = `${origin}/assets/`
  const isOurs = (file: string) => file.startsWith(folder) && /^[\w.-]+\.js$/.test(file.slice(folder.length))
  return { ...bare(event, isOurs), request: { headers: userAgent ? { 'User-Agent': userAgent.slice(0, 300) } : {} } }
}
