import Dexie, { liveQuery, type Subscription } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { engine } from '../domain/engine'
import type { AppState, BackupLock, BoonsView, Command, DeviceSettings, ReduceResult, TodayView, YearView } from '../domain/types'
import * as backup from './backup'
import { now } from './clock'
import * as store from './db'
import { mergeStates } from './merge'
import { parseState } from './validate'
import { currentLanguage } from '../i18n'

export { now } from './clock'
export { loadDevice, loadState } from './db'
export { MAX_BACKUP_BYTES, newLock, readBackup, type BackupContents, type BackupProblem, type RestoreResult } from './backup'
export { mergeStates } from './merge'

/* ---------- Storage problems ---------- */

/** 'blocked': the browser gives no access. 'full': no space left. */
export type StorageProblem = 'blocked' | 'full'

let problem: StorageProblem | undefined
const listeners = new Set<() => void>()

function setProblem(next: StorageProblem | undefined) {
  if (next === problem) return
  problem = next
  listeners.forEach((listener) => listener())
}

/** False if it is no storage trouble but a bug. */
function noteProblem(error: unknown): boolean {
  if (!(error instanceof Dexie.DexieError || error instanceof DOMException)) return false
  const { name, inner } = error as { name: string; inner?: { name?: string } }
  setProblem(`${name} ${inner?.name}`.includes('Quota') ? 'full' : 'blocked')
  return true
}

/** Every write goes through here. It rejects if nothing was saved. */
async function save<T>(write: () => Promise<T>): Promise<T> {
  try {
    const result = await write()
    setProblem(undefined)
    return result
  } catch (error) {
    noteProblem(error)
    throw error
  }
}

export function useStorageProblem(): StorageProblem | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => problem,
  )
}

/* ---------- Writing ---------- */

/** Asks the browser not to clear the data when space runs low. */
function keepStorage() {
  navigator.storage?.persist?.().catch(() => {})
}

type CommandObserver = (before: AppState, after: AppState) => void
let observer: CommandObserver | undefined

/** For the usage counts: called after each saved command. Changes from sync and restore are not reported. */
export function observeCommands(next: CommandObserver | undefined) {
  observer = next
}

/** Load, reduce and write in one transaction, so that two taps or two tabs cannot spend the same boon. */
export async function dispatch(command: Command): Promise<ReduceResult> {
  let before: AppState | undefined
  const result = await save(() =>
    store.db.transaction('rw', store.TABLES, async () => {
      before = await store.loadRecords()
      const result = engine.reduce(before, command, now())
      if (result.ok) await store.writeChanges(result.changes)
      return result
    }),
  )
  if (result.ok && observer) observer(before!, engine.apply(before!, result.changes))
  if (result.ok && command.type === 'completeSetup') keepStorage()
  return result
}

export function saveDevice(patch: Partial<DeviceSettings>): Promise<void> {
  return save(() => store.saveDevice(patch))
}

export function createBackup(lock: BackupLock): Promise<{ filename: string; blob: Blob }> {
  return backup.createBackup(lock).catch((error) => {
    noteProblem(error)
    throw error
  })
}

export async function restoreBackup(file: Blob, opener?: string | BackupLock): Promise<backup.RestoreResult> {
  const result = await save(() => backup.restoreBackup(file, opener))
  if (result.ok) keepStorage()
  return result
}

/** Everything, tombstones included. */
export function exportForSync(): Promise<AppState> {
  return store.loadStored()
}

/**
 * Merges the other device’s data into this one, if sync still runs with this code: everything may have been erased since
 * the request was sent (D78). 'invalid' and 'off' changed nothing.
 */
export async function applySync(remote: unknown, code: string | undefined): Promise<'applied' | 'invalid' | 'off'> {
  const clean = parseState(remote)
  if (!clean) return 'invalid'
  return save(() =>
    store.db.transaction('rw', store.db.tables, async () => {
      if ((await store.loadDevice()).sync?.code !== code) return 'off'
      await store.replaceStored(mergeStates(await store.loadStored(), clean))
      return 'applied'
    }),
  )
}

/** All tables, the settings of this device included, and what screens keep in localStorage. */
export async function eraseEverything(): Promise<void> {
  await save(() =>
    store.db.transaction('rw', store.db.tables, async () => {
      for (const table of store.db.tables) await table.clear()
    }),
  )
  try {
    // The whole origin is this app, so everything in it is ours.
    localStorage.clear()
  } catch {
    // Without access to it, nothing was ever stored there.
  }
}

/* ---------- Reading ---------- */

/** `undefined` if storage cannot be read. */
async function reading<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read()
  } catch (error) {
    if (!noteProblem(error)) throw error
    return undefined
  }
}

/**
 * The one live query over all tables. Every reader shares it, because after a full year each read takes a third of the
 * time a check-in may take. It follows writes from this tab, from another one and from sync.
 */
let query: Subscription | undefined
/** Everything that is stored, tombstones included, and the state that screens see. Missing until it is read. */
let latest: { stored: AppState; state: AppState } | undefined
/** What the engine threw at this data. Screens throw it again, so that the crash screen shows instead of an empty page. */
let fault: { error: unknown } | undefined
const readers = new Set<() => void>()

function follow(reader: () => void): () => void {
  readers.add(reader)
  query ??= liveQuery(() =>
    reading(async () => {
      const stored = await store.loadStored()
      return { stored, state: store.currentState(stored) }
    }),
  ).subscribe(
    (next) => {
      latest = next
      fault = undefined
      readers.forEach((each) => each())
    },
    (error) => {
      latest = undefined
      fault = { error }
      readers.forEach((each) => each())
    },
  )
  return () => {
    readers.delete(reader)
    if (readers.size) return
    query?.unsubscribe()
    query = latest = fault = undefined
  }
}

/** Calls back with all stored data, tombstones included, now and after every change. */
export function watchStored(onData: (state: AppState) => void): () => void {
  const tell = () => latest && onData(latest.stored)
  const stop = follow(tell)
  tell()
  return stop
}

/** Calls `onTick` now, on every full minute (so also at midnight) and when the app comes back to the front. */
function watchNow(onTick: (at: Date) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tick = () => {
    clearTimeout(timer)
    const at = now()
    onTick(at)
    timer = setTimeout(tick, 60_000 - (at.getTime() % 60_000))
  }
  const events = [
    [document, 'visibilitychange'],
    [window, 'focus'],
    [window, 'pageshow'],
  ] as const
  for (const [target, name] of events) target.addEventListener(name, tick)
  tick()
  return () => {
    clearTimeout(timer)
    for (const [target, name] of events) target.removeEventListener(name, tick)
  }
}

export function useNow(): Date {
  const [at, setAt] = useState(now)
  useEffect(() => watchNow(setAt), [])
  return at
}

/** `undefined` while loading, and if storage cannot be read. */
export function useAppState(): AppState | undefined {
  return useSyncExternalStore(follow, () => {
    if (fault) throw fault.error
    return latest?.state
  })
}

export function useDevice(): DeviceSettings | undefined {
  return useLiveQuery(() => reading(store.loadDevice), [])
}

// The views hold sentences for screen readers, so a new language makes new ones.
export function useToday(): TodayView | undefined {
  const state = useAppState()
  const at = useNow()
  return useMemo(() => state && engine.todayView(state, at), [state, at, currentLanguage()])
}

export function useYear(year?: number): YearView | undefined {
  const state = useAppState()
  const at = useNow()
  return useMemo(() => state && engine.yearView(state, at, year), [state, at, year, currentLanguage()])
}

export function useBoons(): BoonsView | undefined {
  const state = useAppState()
  const at = useNow()
  return useMemo(() => state && engine.boonsView(state, at), [state, at])
}
