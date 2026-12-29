/**
 * Backup to the person's own Google Drive (D87). Off until the person turns it on and signs in at Google. The app writes one
 * file there, the same locked file as “Save a backup” (D84), and overwrites it while the app is open.
 */
import type { DeviceSettings, DriveProblem } from '../domain/types'
import { createBackup, loadDevice, loadStored, now, saveDevice } from '../store'
import { api, queue, type Answer } from './api'
import { DRIVE_SCOPE, type DriveAccess, type DriveRefreshRequest, type DriveSignInRequest } from './contract'
import { base64url, toBase64, utf8 } from './crypto'

type Drive = NonNullable<DeviceSettings['drive']>
interface DriveFile {
  id: string
  headRevisionId: string
  modifiedTime: string
  trashed: boolean
}

const FILES = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FIELDS = 'id,headRevisionId,modifiedTime,trashed'
const FILE_NAME = '52-chaser-backup.52b'
/** The file is JSON with base64 inside, so this cannot be in it. */
const BOUNDARY = '--52-chaser-backup'

const inOrder = queue()

/** Not every build has a Google client. Without one, the backup is not offered. */
export const canUseDrive = () => !!import.meta.env.VITE_GOOGLE_CLIENT_ID

/** What went wrong. `run` notes it for the screens. */
class Stop extends Error {
  constructor(readonly problem: DriveProblem) {
    super(problem)
  }
}

function read<T>({ status, body }: Answer<T>): T {
  if (status === 200) return body!
  if (status === 401) {
    access = undefined
    throw new Stop('ended')
  }
  throw new Stop(status === 403 && JSON.stringify(body).includes('storageQuotaExceeded') ? 'full' : 'unreachable')
}

/** Does nothing if the backup was turned off, or everything erased, in the meantime. */
async function update(permission: string, patch: Partial<Drive>, more: Partial<DeviceSettings> = {}) {
  const { drive } = await loadDevice()
  if (drive?.permission === permission) await saveDevice({ ...more, drive: { ...drive, ...patch } })
}

/** Google's access for about an hour. Only in memory. */
let access: { permission: string; token: string; until: number } | undefined

function keepAccess(permission: string, { access: token, seconds }: DriveAccess) {
  access = { permission, token, until: Date.now() + (seconds - 60) * 1000 }
  return token
}

async function tokenFor(permission: string): Promise<string> {
  if (access?.permission === permission && Date.now() < access.until) return access.token
  const got = await api<DriveAccess>('POST', '/api/drive/refresh', { body: { permission } satisfies DriveRefreshRequest })
  if (got.status === 403) throw new Stop('ended')
  return keepAccess(permission, read(got))
}

/** The file in Drive. Google shows this app no other files than its own. */
async function find(token: string, known?: string): Promise<DriveFile | undefined> {
  if (known) {
    const got = await api<DriveFile>('GET', `${FILES}/${known}?fields=${FIELDS}`, { token })
    if (got.status !== 404) {
      const file = read(got)
      if (!file.trashed) return file
    }
  }
  const query = new URLSearchParams({ q: 'trashed = false', orderBy: 'modifiedTime desc', pageSize: '1', fields: `files(${FIELDS})` })
  return read(await api<{ files: DriveFile[] }>('GET', `${FILES}?${query}`, { token })).files[0]
}

/** ponytail: one request, which Google takes up to 5 MB. Years of check-ins stay far below. Above it, use a resumable upload. */
async function upload(token: string, id: string | undefined, blob: Blob): Promise<DriveFile> {
  const about = id ? {} : { name: FILE_NAME, mimeType: 'application/octet-stream' }
  const body = [
    `--${BOUNDARY}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(about),
    `--${BOUNDARY}`, 'Content-Type: application/octet-stream', '', await blob.text(),
    `--${BOUNDARY}--`, '',
  ].join('\r\n')
  const path = `${UPLOAD}${id ? `/${id}` : ''}?uploadType=multipart&fields=${FIELDS}`
  return read(await api<DriveFile>(id ? 'PATCH' : 'POST', path, { token, body, type: `multipart/related; boundary="${BOUNDARY}"` }))
}

/** Tells whether anything has changed. The database always gives the records in the same order. */
const hashOf = async (data: unknown) => toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(JSON.stringify(data)))))

/** `asked`: the person waits for it, after “Save now” or the sign-in. `replace`: they also said that the other file may go. */
async function run(how?: 'asked' | 'replace'): Promise<void> {
  const { drive, backupLock } = await loadDevice()
  if (!drive?.permission) return
  const { permission } = drive
  try {
    const state = await loadStored()
    const canSave = !!backupLock && !!state.settings.startOn
    // A new phone has nothing to save yet, so by itself the app does not ask Google.
    if (!how && !canSave) return
    // Another password makes another file.
    const mark = `${await hashOf(state)} ${backupLock?.salt}`
    if (!how && !drive.problem && drive.saved === mark) return
    const token = await tokenFor(permission)
    const file = await find(token, drive.file?.id)
    // From another phone, or from before this phone was set up. It may hold more than this phone does.
    if (file && file.headRevisionId !== drive.file?.revision && how !== 'replace') {
      return await update(permission, { problem: 'other', otherAt: Date.parse(file.modifiedTime) })
    }
    if (!canSave) return await update(permission, { problem: undefined })
    const { blob } = await createBackup(backupLock)
    // Turned off or erased meanwhile: nothing more leaves the phone.
    if ((await loadDevice()).drive?.permission !== permission) return
    const { id, headRevisionId } = await upload(token, file?.id, blob)
    const at = now().getTime()
    await update(
      permission,
      { file: { id, revision: headRevisionId }, saved: mark, lastSavedAt: at, problem: undefined, otherAt: undefined },
      { lastBackupAt: at },
    )
  } catch (error) {
    if (!(error instanceof Stop)) throw error
    await update(permission, { problem: error.problem })
  }
}

/** Does nothing if the backup is off, or if nothing has changed since the last one. */
export const saveToDrive = (how?: 'asked' | 'replace') => inOrder(() => run(how))

/** The file in Drive. Call `loaded` once it is on this phone: from then on, this phone may overwrite it. */
export function fetchFromDrive(): Promise<{ file: Blob; loaded: () => Promise<void> } | DriveProblem | 'nothing'> {
  return inOrder(async () => {
    const { drive } = await loadDevice()
    if (!drive?.permission) return 'ended'
    const { permission } = drive
    try {
      const token = await tokenFor(permission)
      const file = await find(token, drive.file?.id)
      if (!file) return 'nothing'
      const content = read(await api<unknown>('GET', `${FILES}/${file.id}?alt=media`, { token }))
      return {
        file: new Blob([JSON.stringify(content)]),
        loaded: () => update(permission, { file: { id: file.id, revision: file.headRevisionId }, problem: undefined, otherAt: undefined }),
      }
    } catch (error) {
      if (error instanceof Stop) return error.problem
      throw error
    }
  })
}

const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

/** After consent: the address at Google where the person signs in. Google sends them back to the start page. */
export async function driveSignIn(): Promise<string> {
  const { drive } = await loadDevice()
  const signIn = { state: random(), verifier: random() }
  await saveDevice({ drive: { ...drive, consentAt: now().getTime(), signIn } })
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(signIn.verifier))))
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID!,
    redirect_uri: `${location.origin}/`,
    response_type: 'code',
    scope: DRIVE_SCOPE,
    // A lasting permission. Google gives it only when it asks the person.
    access_type: 'offline',
    prompt: 'consent',
    state: signIn.state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })}`
}

/** strange: this app did not start that sign-in, for example because the phone opened another browser. */
export type SignInProblem = 'cancelled' | 'refused' | 'strange'

async function finish(state: string, code: string | null): Promise<SignInProblem | undefined> {
  const { drive } = await loadDevice()
  if (!drive?.signIn || drive.signIn.state !== state) return 'strange'
  const { signIn, ...before } = drive
  const got = code ? await api<DriveAccess>('POST', '/api/drive/sign-in', { body: { code, verifier: signIn.verifier } satisfies DriveSignInRequest }) : undefined
  const permission = got?.status === 200 ? got.body!.permission : undefined
  if (!permission) {
    // As it was before.
    await saveDevice({ drive: before.permission ? before : undefined })
    return got ? 'refused' : 'cancelled'
  }
  keepAccess(permission, got!.body!)
  await saveDevice({ drive: { ...before, permission, problem: undefined } })
  await run('asked')
}

let result: Promise<SignInProblem | undefined> | undefined

/** Call once, before anything is drawn. True if the person comes back from Google. */
export function takeSignIn(): boolean {
  const query = new URLSearchParams(location.search)
  const state = query.get('state')
  const code = query.get('code')
  if (!state || !(code || query.get('error'))) return false
  // The code must not stay in the history or in an error report.
  history.replaceState(null, '', location.pathname)
  result = inOrder(() => finish(state, code))
  return true
}

/** How the sign-in ended, once. `undefined` if there was none. */
export function signInResult() {
  const ended = result
  result = undefined
  return ended
}

/**
 * Forgets the permission on this phone. The file stays, and so does the permission at Google: it belongs to the app, so taking
 * it back would also turn off the person's other phones.
 */
export const turnOffDrive = () =>
  inOrder(async () => {
    access = undefined
    await saveDevice({ drive: undefined })
  })
