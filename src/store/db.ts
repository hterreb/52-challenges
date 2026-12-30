import Dexie from 'dexie'
import { engine } from '../domain/engine'
import type { AppState, Change, DeviceSettings, Settings, Synced, TableName } from '../domain/types'
import { now } from './clock'
import { renewCards, renewEvening } from './renew'

/* No React in this file: the service worker imports it too. */

const tableNames: Record<TableName, true> = {
  settings: true, own: true, plan: true, saved: true, runs: true, weeks: true, runWeeks: true, checkIns: true,
  boons: true, pauses: true, badges: true, keptChecks: true, clearances: true,
}

/** The tables of a backup. `device` is not one of them. */
export const TABLES = Object.keys(tableNames) as TableName[]

export const db = new Dexie('fifty-two')
const FIRST = [...TABLES, 'people', 'outings', 'device']
// Data from before the year plan does not fit the new rules: version 1 is the preview (D53), version 2 was never released.
db.version(3)
  .stores(Object.fromEntries(FIRST.map((name) => [name, 'id'])))
  .upgrade((tx) => Promise.all(FIRST.map((name) => tx.table(name).clear())))
// People have used version 3, so nothing is cleared any more.
db.version(4).upgrade(async (tx) => {
  const rows = await Promise.all(TABLES.map((name) => tx.table(name).toArray()))
  const { settings, ...state } = renewCards(Object.fromEntries(TABLES.map((name, i) => [name, rows[i]])) as unknown as AppState)
  // One record, or none before set-up.
  await tx.table('settings').bulkPut((settings as unknown as Settings[]).map(renewEvening))
  for (const [name, records] of Object.entries(state)) await tx.table(name).bulkPut(records)
  // The only table where the card is the ID.
  await tx.table('saved').delete('lib:go-on-outing')
})
// The people list, the outing list and private sync are gone, and with them what they kept (D91).
db.version(5)
  .stores({ people: null, outings: null })
  .upgrade((tx) => tx.table('device').toCollection().modify((device) => void delete device.sync))

// The usage counts are gone (D92).
db.version(6).upgrade((tx) =>
  tx.table('device').toCollection().modify((device) => {
    delete device.usage
    delete device.usageConsent
  }),
)

/** Everything, tombstones included. For a backup. */
export function loadStored(): Promise<AppState> {
  return db.transaction('r', TABLES, async () => {
    const rows = await Promise.all(TABLES.map((name) => db.table(name).toArray()))
    const state = Object.fromEntries(TABLES.map((name, i) => [name, rows[i]])) as unknown as AppState
    // Defaults that were never saved get time 0, so that they never win a merge.
    state.settings = rows[TABLES.indexOf('settings')][0] ?? { ...engine.initialState(now()).settings, updatedAt: 0 }
    return state
  })
}

/** Replaces all tables of a backup. Call it inside a read-write transaction over `TABLES`. */
export async function replaceStored(state: AppState): Promise<void> {
  for (const name of TABLES) {
    await db.table(name).clear()
    await db.table(name).bulkPut(name === 'settings' ? [state.settings] : state[name])
  }
}

/** Writes the engine’s changes. Call it inside a read-write transaction over `TABLES`. */
export async function writeChanges(changes: Change[]): Promise<void> {
  for (const { table, record } of changes) {
    const old: Synced | undefined = await db.table(table).get(record.id)
    // A newer write must also win a merge, even if the clock went back.
    const updatedAt = old ? Math.max(record.updatedAt, old.updatedAt + 1) : record.updatedAt
    // A deleted record keeps no content, such as a name or a journal text.
    await db.table(table).put(record.deleted ? { id: record.id, updatedAt, deleted: true } : { ...record, updatedAt })
  }
}

const liveRecords = (stored: AppState): AppState => {
  const state = { ...stored }
  for (const name of TABLES) {
    if (name !== 'settings') (state[name] as Synced[]) = stored[name].filter((record) => !record.deleted)
  }
  return state
}

/** The live records, with what time has done to the plan since the last command. */
export const currentState = (stored: AppState): AppState => engine.catchUp(liveRecords(stored), now())

/** The live records, as the last command left them. */
export async function loadRecords(): Promise<AppState> {
  return liveRecords(await loadStored())
}

export async function loadState(): Promise<AppState> {
  return currentState(await loadStored())
}

export async function loadDevice(): Promise<DeviceSettings> {
  const { id: _, ...saved } = (await db.table('device').get('device')) ?? {}
  return { theme: 'system', reminders: { on: false, asked: false, showNames: false }, ...saved }
}

export async function saveDevice(patch: Partial<DeviceSettings>): Promise<void> {
  await db.transaction('rw', 'device', async () => {
    await db.table('device').put({ ...(await loadDevice()), ...patch, id: 'device' })
  })
}
