import { APP_NAME } from '../config'
import type { AppState } from '../domain/types'
import { now } from './clock'
import { db, loadStored, replaceStored, saveDevice, TABLES } from './db'
import { renewEvening } from './renew'
import { parseState } from './validate'

/** Written into the file. It stays when the name changes. */
const APP_ID = 'fifty-two'
/** Raise it when the data changes in a way that an older app cannot read. */
const FORMAT = 3
/** From before D58: the evening started at 18:00. */
const EARLY_EVENING_FORMAT = 2
/** The preview from before the Monday weeks (D53). */
const PREVIEW_FORMAT = 1
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024

export type BackupProblem = 'tooLarge' | 'unreadable' | 'notABackup' | 'preview' | 'newerFormat' | 'damaged'
export type RestoreResult = { ok: true } | { ok: false; reason: BackupProblem }

export async function createBackup(): Promise<{ filename: string; blob: Blob }> {
  const at = now()
  const data = await loadStored()
  const day = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  const json = JSON.stringify({ app: APP_ID, format: FORMAT, createdAt: at.toISOString(), data })
  // A full phone must still be able to hand out the file.
  await saveDevice({ lastBackupAt: at.getTime() }).catch(() => {})
  return {
    // Browsers refuse to share a .json file. As text, the share menu offers Drive, Files and mail (D77).
    filename: `${APP_NAME.toLowerCase().replaceAll(' ', '-')}-backup-${day}.txt`,
    blob: new Blob([json], { type: 'text/plain' }),
  }
}

export type BackupContents = { ok: true; data: AppState; createdAt?: string } | { ok: false; reason: BackupProblem }

/** Reads and checks a file. Writes nothing, so a screen can show what is in it first. */
export async function readBackup(file: Blob): Promise<BackupContents> {
  const refuse = (reason: BackupProblem) => ({ ok: false, reason }) as const
  if (file.size > MAX_BACKUP_BYTES) return refuse('tooLarge')
  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    return refuse('unreadable')
  }
  const { app, format, data, createdAt } = (parsed ?? {}) as Record<string, unknown>
  if (app !== APP_ID || typeof format !== 'number') return refuse('notABackup')
  if (format === PREVIEW_FORMAT) return refuse('preview')
  if (format > FORMAT) return refuse('newerFormat')
  const state = format === FORMAT || format === EARLY_EVENING_FORMAT ? parseState(data) : undefined
  if (!state) return refuse('damaged')
  if (format === EARLY_EVENING_FORMAT) state.settings = renewEvening(state.settings)
  return { ok: true, data: state, createdAt: typeof createdAt === 'string' ? createdAt : undefined }
}

/** Replaces everything except the settings of this device, or changes nothing. Rejects if storage fails. */
export async function restoreBackup(file: Blob): Promise<RestoreResult> {
  const read = await readBackup(file)
  if (!read.ok) return read
  await db.transaction('rw', TABLES, () => replaceStored(read.data))
  return { ok: true }
}
