import * as Sentry from '@sentry/cloudflare'
import { addDays, isDate, isTime } from '../src/domain/engine/dates'
import { MAX_QUIET_DAYS, MAX_REMINDER_TIMES, REMINDER_EXPIRY_MONTHS } from '../src/net/contract'
import { bearer, fail, hash, isObject, json, matches, randomId, readJson, type Env } from './http'
import { isPushAddress, PUSH_TTL_SECONDS, vapidAuthorization, vapidOf } from './push'
import { sealer } from './seal'
import { dayIn, isTimeZone, nextSend } from './time'

/**
 * Rows handled in one cron run. Each costs up to two D1 queries and one outgoing request,
 * and the free plan allows 50 of each per run.
 */
export const BATCH_SIZE = 20
const RETRY_AFTER_MS = 5 * 60_000
const DAY_MS = 86_400_000
/** Refused on this many days in a row, an address is given up. Not at once: a refusal can also mean that our own key is wrong. */
export const MAX_FAILED_DAYS = 3
/** Cloudflare’s own answer when a host name does not exist. Not a fault of a push service, so it counts as a failure. */
const NO_HOST = 530

/** What is encrypted in the database (D92). */
interface Entry {
  endpoint: string
  times: string[]
  timeZone: string
  quietUntil?: string
}

function parse(body: unknown): Entry | undefined {
  if (!isObject(body, ['subscription', 'times', 'timeZone', 'quietUntil'])) return
  const { subscription, times, timeZone, quietUntil } = body
  if (!isObject(subscription, ['endpoint', 'keys', 'expirationTime'])) return
  if (typeof subscription.endpoint !== 'string' || !isPushAddress(subscription.endpoint)) return
  if (!Array.isArray(times) || times.length < 1 || times.length > MAX_REMINDER_TIMES) return
  if (!times.every(isTime)) return
  if (new Set(times).size !== times.length) return
  if (typeof timeZone !== 'string' || timeZone.length > 64 || !isTimeZone(timeZone)) return
  if (quietUntil !== undefined) {
    // One day more than the limit: the phone’s day can be ahead of the server’s.
    const latest = addDays(new Date(Date.now()).toISOString().slice(0, 10), MAX_QUIET_DAYS + 1)
    if (typeof quietUntil !== 'string') return
    const [day, time, ...more] = quietUntil.split('T')
    if (!isDate(day) || day > latest || (time !== undefined && !isTime(time)) || more.length) return
  }
  return { endpoint: subscription.endpoint, times, timeZone, quietUntil }
}

/** `POST /api/reminders` (no ID), `PUT` and `DELETE /api/reminders/:id`. */
export async function reminders(request: Request, env: Env, id?: string): Promise<Response> {
  if (id ? !['PUT', 'DELETE'].includes(request.method) : request.method !== 'POST') return fail(404, 'not_found')

  if (id) {
    const secret = bearer(request)
    const row = await env.DB.prepare('SELECT secret_hash FROM entries WHERE id = ?').bind(id).first<{ secret_hash: string }>()
    if (!secret || !row || !(await matches(secret, row.secret_hash))) return fail(404, 'not_found')
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM entries WHERE id = ?').bind(id).run()
      return json({ ok: true })
    }
  }

  const vapid = vapidOf(env)
  if (!vapid) return fail(503, 'not_set_up')
  const read = await readJson(request, 4096)
  if (read instanceof Response) return read
  const entry = parse(read.body)
  if (!entry) return fail(400, 'bad_request')

  const { fingerprint, seal } = await sealer(vapid)
  const now = Date.now()
  const next = nextSend(entry.times, entry.timeZone, now, entry.quietUntil)
  const day = now - (now % DAY_MS)
  const address = await fingerprint(entry.endpoint)
  // One entry for each push address, so no phone is ever reminded twice.
  const dropOthers = env.DB.prepare('DELETE FROM entries WHERE address = ? AND id != ?').bind(address, id ?? '')

  if (id) {
    await env.DB.batch([
      dropOthers,
      env.DB.prepare(
        `UPDATE entries SET address = ?1, sealed = ?2, next_send = ?3, retry_slot = NULL, used_day = ?4,
         failed_days = iif(address = ?1, failed_days, 0) WHERE id = ?5`,
      ).bind(address, await seal(id, entry), next, day, id),
    ])
    return json({ ok: true })
  }

  const created = { id: randomId(16), secret: randomId(32) }
  await env.DB.batch([
    dropOthers,
    env.DB.prepare('INSERT INTO entries (id, secret_hash, address, sealed, next_send, used_day) VALUES (?, ?, ?, ?, ?, ?)').bind(
      created.id, await hash(created.secret), address, await seal(created.id, entry), next, day,
    ),
  ])
  return json(created, 201)
}

interface Row {
  id: string
  sealed: string
  next_send: number
  /** The slot being retried, if this is a retry. */
  retry_slot: number | null
  failed_days: number
}

/** Sends the reminders that are due. A slot is claimed before it is sent, so it is never sent twice. */
export async function sendDue(env: Env, now: number): Promise<void> {
  const vapid = vapidOf(env)
  if (!vapid) return
  const { open } = await sealer(vapid)
  // Addresses that failed before wait behind the others, so that made-up ones do not delay real ones day after day.
  const { results } = await env.DB.prepare('SELECT id, sealed, next_send, retry_slot, failed_days FROM entries WHERE next_send <= ? ORDER BY failed_days, next_send LIMIT ?')
    .bind(now, BATCH_SIZE)
    .all<Row>()

  const tokens = new Map<string, Promise<string>>()
  const statuses = await Promise.allSettled(
    results.map(async (row) => {
      const drop = () => env.DB.prepare('DELETE FROM entries WHERE id = ?').bind(row.id).run()
      const failedDay = (notBefore = 0) =>
        row.failed_days + 1 >= MAX_FAILED_DAYS
          ? drop()
          : env.DB.prepare('UPDATE entries SET failed_days = failed_days + 1, next_send = max(next_send, ?) WHERE id = ?').bind(notBefore, row.id).run()
      const { endpoint, times, timeZone, quietUntil } = await open<Entry>(row.id, row.sealed).catch(async (error) => {
        // Sealed with another push key, perhaps by mistake. So it is tried again the next day.
        await failedDay(now + DAY_MS)
        throw error
      })
      const slot = row.retry_slot ?? row.next_send
      const following = nextSend(times, timeZone, now, quietUntil)
      const countFailure = async () => {
        // Only the last reminder of a day counts, so that three times a day are one failed day.
        if (dayIn(timeZone, now) !== dayIn(timeZone, following)) await failedDay()
      }
      const claim = await env.DB.prepare(
        'UPDATE entries SET next_send = ?, retry_slot = NULL WHERE id = ? AND next_send = ?',
      )
        .bind(following, row.id, row.next_send)
        .run()
      if (!claim.meta.changes || now - slot >= PUSH_TTL_SECONDS * 1000) return

      const { origin } = new URL(endpoint)
      if (!tokens.has(origin)) tokens.set(origin, vapidAuthorization(vapid, endpoint, now))
      const authorization = await tokens.get(origin)!
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { authorization, ttl: String(PUSH_TTL_SECONDS), urgency: 'normal' },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      }).catch(async (error) => {
        await countFailure()
        throw error
      })

      if (response.ok) {
        if (row.failed_days) await env.DB.prepare('UPDATE entries SET failed_days = 0 WHERE id = ?').bind(row.id).run()
      } else if (response.status === 404 || response.status === 410) {
        await drop()
      } else if (response.status === 429 || (response.status >= 500 && response.status !== NO_HOST)) {
        const wait = Number(response.headers.get('retry-after')) * 1000 || 0
        const retryAt = now + Math.max(wait, RETRY_AFTER_MS)
        // Give up when the next slot comes first or the reminder would be too old.
        if (retryAt < following && retryAt - slot < PUSH_TTL_SECONDS * 1000) {
          await env.DB.prepare('UPDATE entries SET next_send = ?, retry_slot = ? WHERE id = ? AND next_send = ?')
            .bind(retryAt, slot, row.id, following)
            .run()
        }
      } else {
        await countFailure()
      }
      if (!response.ok) console.warn(`push refused with status ${response.status}`)
    }),
  )
  // Never log the reason: it can hold the push address.
  const errors = statuses.filter((s) => s.status === 'rejected')
  if (errors.length) {
    console.error(`${errors.length} reminders could not be sent`)
    // One report for the run is enough to find the fault. The message is dropped before it is sent.
    Sentry.captureException(errors[0].reason)
  }
}

/**
 * Entries of phones the server has not heard from for a long time. A dead address is normally dropped
 * sooner, when the push service refuses it.
 */
export async function deleteStale(env: Env, now: number): Promise<void> {
  const limit = new Date(now)
  limit.setUTCMonth(limit.getUTCMonth() - REMINDER_EXPIRY_MONTHS)
  await env.DB.prepare('DELETE FROM entries WHERE used_day < ?').bind(limit.getTime()).run()
}
