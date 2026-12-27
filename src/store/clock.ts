/* No React here: the service worker may use it too. */

let offset: number | undefined

/** `?now=2027-01-02T08:00` sets the start time. Development and e2e builds only. */
function startOffset(): number {
  if (import.meta.env.DEV || import.meta.env.VITE_E2E === '1') {
    const text = new URLSearchParams(globalThis.location?.search).get('now')
    const start = text ? new Date(text).getTime() : NaN
    if (!Number.isNaN(start)) return start - Date.now()
  }
  return 0
}

/** The only place the app reads the time. */
export function now(): Date {
  offset ??= startOffset()
  return new Date(Date.now() + offset)
}
