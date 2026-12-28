/** Usage counts (D13): off until agreed, plain counters, sent in batches. */
import { mondayOf } from '../domain/engine/dates'
import { weekMisses } from '../domain/engine/misses'
import { library } from '../domain/library'
import type { AppState, Challenge } from '../domain/types'
import { loadDevice, loadState, saveDevice } from '../store'
import { api, queue } from './api'
import { isCounted, MAX_USAGE_ENTRIES, MAX_USAGE_N, type UsageKey, type UsageRequest, type UsageSubject } from './contract'

/** Counted once from one phone. The last four are shares of the first, so they need it. */
const ONCE: UsageKey[] = ['week1.done', 'week1.good', 'week2.started', 'steady.first', 'kept.first']

const uncounted = new Set<string>()

/**
 * For a hide after a safety check that the card itself does not show, as when an own amount brought
 * it in. Kept in memory only: nothing about the reason is stored.
 */
export const leaveUncounted = (challengeId: string) => void uncounted.add(challengeId)

/** How a card is named in a count. Undefined: it is not counted at all (D44). */
function subject(challengeId: string, own: Challenge[]): UsageSubject | undefined {
  const listed = library.find((c) => c.id === challengeId)
  const challenge = listed ?? own.find((c) => c.id === challengeId)
  if (uncounted.has(challengeId) || (challenge && !isCounted(challenge))) return
  return listed ? (listed.id as UsageSubject) : 'own'
}

type Counts = Partial<Record<UsageKey, number>>

/** The counters that one change of the data stands for. Never a name, a text or an ID of the person’s own. */
export function countUsage(before: AppState, after: AppState, challenges: Challenge[] = library): UsageRequest['counts'] {
  const counts: Counts = {}
  const add = (key: UsageKey) => (counts[key] = (counts[key] ?? 0) + 1)
  const live = <T extends { deleted?: true }>(records: T[]) => records.filter((r) => !r.deleted)

  // The review writes down every card of the weeks it closes, so the first week is there once it counts.
  const [firstWeek] = live(after.runWeeks).map((rw) => rw.weekId).sort()
  const isClosed = (state: AppState, id: string) => live(state.weeks).some((w) => w.id === id)
  /** The first week is closed, and a later one has a check-in. */
  const goesOn = (state: AppState) =>
    isClosed(state, firstWeek) && live(state.checkIns).some((c) => mondayOf(c.date) > firstWeek)
  if (goesOn(after) && !goesOn(before)) add('week2.started')

  for (const week of live(after.weeks)) {
    if (isClosed(before, week.id)) continue
    if (week.id === firstWeek) {
      add('week1.done')
      const rows = live(after.runWeeks).filter((rw) => rw.weekId === week.id)
      if (rows.length && rows.every((rw) => rw.result === 'full' || rw.result === 'covered')) add('week1.good')
    }
    for (const miss of weekMisses(after, week.id, challenges)) {
      const key = miss.covered ? 'miss.covered' : 'miss.open'
      add(key)
      if (miss.nextDayDone) add(`${key}.next`)
    }
  }
  const earned = (state: AppState, id: string) => live(state.badges).some((b) => b.id === id)
  if (earned(after, 'steady') && !earned(before, 'steady')) add('steady.first')
  if (earned(after, 'kept') && !earned(before, 'kept')) add('kept.first')
  for (const id of after.settings.hiddenChallenges) {
    const as = before.settings.hiddenChallenges.includes(id) ? undefined : subject(id, after.own)
    if (as) add(`hidden:${as}`)
  }
  return Object.entries(counts).map(([key, n]) => ({ key: key as UsageKey, n: n! }))
}

const inOrder = queue()

/** Adds to what waits to be sent. Without consent nothing is even kept. */
export function record(counts: UsageRequest['counts']): Promise<void> {
  return inOrder(async () => {
    const { usageConsent, usage } = await loadDevice()
    if (!usageConsent || !counts.length) return
    const waiting = { ...usage?.queue }
    const once = new Set(usage?.once)
    const hasBase = once.has('week1.done') || counts.some((c) => c.key === 'week1.done')
    for (const { key, n } of counts) {
      if (ONCE.includes(key)) {
        if (!hasBase || once.has(key)) continue
        once.add(key)
      }
      waiting[key] = (waiting[key] ?? 0) + n
    }
    await saveDevice({ usage: { queue: waiting, once: [...once] } })
  })
}

/** A card that was swapped away. The swap is not saved data, so the choose screen calls this. */
export async function countSwap(challengeId: string): Promise<void> {
  const as = subject(challengeId, (await loadState()).own)
  if (as) await record([{ key: `swapped:${as}`, n: 1 }])
}

/** Sends what waits. One try: what does not arrive is tried again the next time. */
export function flushUsage(): Promise<void> {
  return inOrder(async () => {
    for (;;) {
      const { usageConsent, usage } = await loadDevice()
      const entries = Object.entries(usage?.queue ?? {}).slice(0, MAX_USAGE_ENTRIES)
      if (!usageConsent || !entries.length) return
      const counts = entries.map(([key, n]) => ({ key: key as UsageKey, n: Math.min(n, MAX_USAGE_N) }))
      const { status } = await api('POST', '/api/usage', { body: { counts } satisfies UsageRequest })
      // A batch the server refuses as wrong would be refused for ever, so it is dropped.
      if (status !== 200 && status !== 400) return
      // “Erase everything” does not wait for an answer that is on its way, and nothing may come back after it.
      if (!(await loadDevice()).usageConsent) return
      const waiting = { ...usage!.queue }
      for (const { key, n } of counts) {
        waiting[key] -= n
        if (waiting[key] <= 0) delete waiting[key]
      }
      await saveDevice({ usage: { queue: waiting, once: usage!.once } })
    }
  })
}

/** Turning it off also drops everything that has not been sent. */
export function setUsageConsent(on: boolean): Promise<void> {
  return inOrder(() => saveDevice(on ? { usageConsent: true } : { usageConsent: false, usage: undefined }))
}
