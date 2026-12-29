/**
 * Request and response types of the Worker APIs, used by the app and by worker/.
 * All bodies are JSON. Writes must come from the app's own origin with
 * `content-type: application/json`. Secrets go in `authorization: Bearer <secret>`.
 */
import { library } from '../domain/library'
import { safetyChecks } from '../domain/safety/checks'
import type { SafetyKind } from '../domain/types'

export type ApiError =
  | 'not_found' | 'bad_request' | 'forbidden' | 'too_large' | 'rate_limited'
  | 'not_set_up' | 'server_error'

export interface ErrorResponse {
  error: ApiError
}

export interface OkResponse {
  ok: true
}

/* ---------- Reminders (D12, D41) ---------- */

/** One for each card, and one for the next morning (D58). */
export const MAX_REMINDER_TIMES = 4
/** The furthest a “quiet until” date may lie ahead. */
export const MAX_QUIET_DAYS = 400
/** An entry the app has not sent for this long is deleted. Longer than the longest quiet time. */
export const REMINDER_EXPIRY_MONTHS = 14

/** `GET /api/push-key`. 503 `not_set_up` when the server has no keys. */
export interface PushKeyResponse {
  /** VAPID public key, base64url, for `applicationServerKey`. */
  key: string
}

/** `POST /api/reminders` creates, `PUT /api/reminders/:id` replaces. `DELETE /api/reminders/:id` has no body. */
export interface ReminderRequest {
  /** Only `endpoint` is kept: the push is empty, so no keys are needed. */
  subscription: { endpoint: string; keys?: unknown; expirationTime?: unknown }
  /** 1 to 4 local times, 'HH:MM', no repeats. */
  times: string[]
  /** IANA name, such as 'Europe/London'. */
  timeZone: string
  /**
   * Local date in `timeZone`, or date and time ('2027-01-05T08:01', D58). No reminder is sent before it (D41). The
   * server never learns why.
   */
  quietUntil?: string
}

/**
 * Answer to `POST /api/reminders` (status 201). PUT and DELETE need the secret.
 * A new POST with the same push address replaces the old entry.
 * PUT and DELETE answer 404 `not_found` for an unknown ID or a wrong secret.
 */
export interface ReminderCreated {
  id: string
  secret: string
}

/* ---------- Backup to Google Drive (D87) ---------- */

/** The app sees only the files that it made itself. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

/**
 * `POST /api/drive/sign-in` turns the code from Google into a permission, `POST /api/drive/refresh` turns the permission
 * into new access. Our server adds the app’s secret, passes it on to Google and keeps nothing. 403 `forbidden`: Google says
 * no. 503 `not_set_up`: the server has no Google client.
 */
export interface DriveSignInRequest {
  code: string
  verifier: string
}

export interface DriveRefreshRequest {
  permission: string
}

export interface DriveAccess {
  /** For requests to Google Drive, for `seconds` from now. */
  access: string
  seconds: number
  /** Only after `sign-in`. */
  permission?: string
}

/* ---------- Usage counts (D13) ---------- */

/**
 * The counters behind the “Measures” section of the spec. Send only with consent.
 * A share of people is the second counter divided by the first, so each
 * “once” counter is sent only once from one phone.
 */
export const USAGE_COUNTERS = [
  /** Once: the first week was reviewed. The base for the shares below. */
  'week1.done',
  /** Once: that first week was a good week. */
  'week1.good',
  /** Once: a second week started. */
  'week2.started',
  /** Once: a challenge became steady. */
  'steady.first',
  /** Once: a challenge was kept. */
  'kept.first',
  /** Each missed day that a boon covered, and how many were followed by a check-in the next day. */
  'miss.covered',
  'miss.covered.next',
  /** The same for a missed day without a boon. */
  'miss.open',
  'miss.open.next',
] as const

/** A library challenge ID, or 'own' for any challenge the person wrote. */
export type UsageSubject = `lib:${string}` | 'own'

export type UsageKey = (typeof USAGE_COUNTERS)[number] | `hidden:${UsageSubject}` | `swapped:${UsageSubject}`

/** A card with a safety check that can put it away is never counted, or the count would give away an answer (D44). */
export const isCounted = (challenge: { safety?: SafetyKind }) => !(challenge.safety && safetyChecks[challenge.safety].blocks)

/** Every counter that can exist. The Worker takes no other. */
export const USAGE_KEYS: ReadonlySet<string> = new Set([
  ...USAGE_COUNTERS,
  ...[...library.filter(isCounted).map((c) => c.id), 'own'].flatMap((subject) => [`hidden:${subject}`, `swapped:${subject}`]),
])

export const MAX_USAGE_ENTRIES = 50
export const MAX_USAGE_N = 10

/** `POST /api/usage`. Each key at most once; `n` is 1 to 10. */
export interface UsageRequest {
  counts: { key: UsageKey; n: number }[]
}
