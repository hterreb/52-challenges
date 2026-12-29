import { APP_NAME } from '../config'
import type { AppState, BackupLock } from '../domain/types'
import { fromBase64, pipe, toBase64, utf8 } from '../net/crypto'
import { now } from './clock'
import { db, loadDevice, loadStored, replaceStored, saveDevice, TABLES } from './db'
import { renewEvening } from './renew'
import { parseState } from './validate'

/** Written into the file. It stays when the name changes. */
const APP_ID = 'fifty-two'
/** Raise it when the data changes in a way that an older app cannot read. */
const FORMAT = 3
/** A locked file (D84). A file of format 3 is inside. An older app says that the file comes from a newer version. */
const LOCKED_FORMAT = 4
/** PBKDF2 rounds, as OWASP advises for SHA-256. Another number needs another format. */
const ROUNDS = 600_000
/** From before D58: the evening started at 18:00. */
const EARLY_EVENING_FORMAT = 2
/** The preview from before the Monday weeks (D53). */
const PREVIEW_FORMAT = 1
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024

export type BackupProblem = 'tooLarge' | 'unreadable' | 'notABackup' | 'preview' | 'newerFormat' | 'damaged' | 'locked' | 'wrongPassword'
export type RestoreResult = { ok: true } | { ok: false; reason: BackupProblem }

async function lockFor(password: string, salt: Uint8Array<ArrayBuffer>): Promise<BackupLock> {
  // Two keyboards can send the same letter in two ways, such as “ü”.
  const secret = await crypto.subtle.importKey('raw', utf8(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const key = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, secret, 256)
  return { salt: toBase64(salt), key: toBase64(new Uint8Array(key)) }
}

export const newLock = (password: string) => lockFor(password, crypto.getRandomValues(new Uint8Array(16)))

const cipherKey = (lock: BackupLock, use: 'encrypt' | 'decrypt') => crypto.subtle.importKey('raw', fromBase64(lock.key), 'AES-GCM', false, [use])

export async function createBackup(lock: BackupLock): Promise<{ filename: string; blob: Blob }> {
  const at = now()
  const data = await loadStored()
  const day = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  const plain = await pipe(utf8(JSON.stringify({ app: APP_ID, format: FORMAT, createdAt: at.toISOString(), data })), new CompressionStream('gzip'))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cipherKey(lock, 'encrypt'), plain)
  const json = JSON.stringify({ app: APP_ID, format: LOCKED_FORMAT, salt: lock.salt, iv: toBase64(iv), data: toBase64(new Uint8Array(sealed)) })
  // A full phone must still be able to hand out the file.
  await saveDevice({ lastBackupAt: at.getTime() }).catch(() => {})
  return {
    filename: `${APP_NAME.toLowerCase().replaceAll(' ', '-')}-backup-${day}.52b`,
    blob: new Blob([json], { type: 'text/plain' }),
  }
}

/** `lock` is set for a locked file: it opens this one without the password. */
export type BackupContents = { ok: true; data: AppState; createdAt?: string; lock?: BackupLock } | { ok: false; reason: BackupProblem }

/** The text inside a locked file, and what opened it. Without `opener`, the lock of this phone is tried. */
async function unlock({ salt, iv, data }: Record<string, unknown>, opener?: string | BackupLock) {
  if (typeof salt !== 'string' || typeof iv !== 'string' || typeof data !== 'string') return 'damaged'
  let lock: BackupLock | undefined
  try {
    lock = typeof opener === 'string' ? await lockFor(opener, fromBase64(salt)) : (opener ?? (await loadDevice()).backupLock)
    if (lock?.salt !== salt) return 'locked'
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, await cipherKey(lock, 'decrypt'), fromBase64(data))
    return { lock, text: new TextDecoder().decode(await pipe(new Uint8Array(plain), new DecompressionStream('gzip'))) }
  } catch (error) {
    // A wrong password and a changed file look the same.
    return typeof opener === 'string' && (error as Error).name === 'OperationError' ? 'wrongPassword' : 'damaged'
  }
}

/** Reads and checks a file. Writes nothing, so a screen can show what is in it first. `opener`: its password, or its lock. */
export async function readBackup(file: Blob, opener?: string | BackupLock): Promise<BackupContents> {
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
  if (format === LOCKED_FORMAT) {
    const open = await unlock(parsed as Record<string, unknown>, opener)
    if (typeof open === 'string') return refuse(open)
    const inside = await readBackup(new Blob([open.text]))
    return inside.ok ? { ...inside, lock: open.lock } : inside
  }
  if (format === PREVIEW_FORMAT) return refuse('preview')
  if (format > FORMAT) return refuse('newerFormat')
  const state = format === FORMAT || format === EARLY_EVENING_FORMAT ? parseState(data) : undefined
  if (!state) return refuse('damaged')
  if (format === EARLY_EVENING_FORMAT) state.settings = renewEvening(state.settings)
  return { ok: true, data: state, createdAt: typeof createdAt === 'string' ? createdAt : undefined }
}

/**
 * Replaces everything except the settings of this device, or changes nothing. Rejects if storage fails. A new phone takes
 * over the lock, so its own files open with the same password.
 */
export async function restoreBackup(file: Blob, opener?: string | BackupLock): Promise<RestoreResult> {
  const read = await readBackup(file, opener)
  if (!read.ok) return read
  await db.transaction('rw', TABLES, () => replaceStored(read.data))
  if (read.lock && !(await loadDevice()).backupLock) await saveDevice({ backupLock: read.lock })
  return { ok: true }
}
