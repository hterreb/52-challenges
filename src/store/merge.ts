import type { AppState, BoonEntry, Synced } from '../domain/types'
import { TABLES } from './db'

const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0)

/** JSON with sorted keys, so that equal records give equal text. */
const stable = (value: unknown) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => compare(a, b))) : v,
  )

/** The later `updatedAt` wins. On a tie a delete wins, then the larger text. */
const winner = <T extends Synced>(a: T, b: T): T =>
  (a.updatedAt - b.updatedAt || Number(!!a.deleted) - Number(!!b.deleted) || compare(stable(a), stable(b))) >= 0 ? a : b

/**
 * Two phones can spend the same boon, or both earn a fourth one. The ledger is read in the order
 * it was written. Each entry that takes the balance out of 0 to 4 gets an 'adjust' entry.
 * Nothing is taken back: a day covered on either phone stays covered.
 * 'adjust' entries are derived, so they are dropped and built again at every merge.
 */
function rebalance(entries: BoonEntry[]): BoonEntry[] {
  const base = entries.filter((entry) => entry.kind !== 'adjust')
  const ordered = base
    .filter((entry) => !entry.deleted)
    .sort((a, b) => a.updatedAt - b.updatedAt || b.amount - a.amount || compare(a.id, b.id))
  const fixes: BoonEntry[] = []
  let balance = 0
  for (const { id, amount, date, updatedAt } of ordered) {
    const held = Math.min(4, Math.max(0, balance + amount))
    if (held !== balance + amount) {
      fixes.push({ id: `adjust:${id}`, kind: 'adjust', amount: held - balance - amount, date, updatedAt })
    }
    balance = held
  }
  return [...base, ...fixes].sort((a, b) => compare(a.id, b.id))
}

/** Record by record. Commutative, associative and idempotent. */
export function mergeStates(local: AppState, remote: AppState): AppState {
  const merged = { settings: winner(local.settings, remote.settings) } as AppState
  for (const name of TABLES) {
    if (name === 'settings') continue
    const byId = new Map<string, Synced>()
    for (const record of [...local[name], ...remote[name]]) {
      const other = byId.get(record.id)
      byId.set(record.id, other ? winner(other, record) : record)
    }
    ;(merged[name] as Synced[]) = [...byId.values()].sort((a, b) => compare(a.id, b.id))
  }
  merged.boons = rebalance(merged.boons)
  return merged
}
