/** Private sync (D14): pull, merge, push. Nothing runs and nothing is sent until the person turns it on. */
import type { AppState, DeviceSettings, SyncProblem } from '../domain/types'
import { applySync, exportForSync, loadDevice, mergeStates, now, saveDevice } from '../store'
import { api, queue } from './api'
import type { SyncBlob, SyncPutResponse } from './contract'
import { decrypt, deriveKeys, encrypt, formatCode, newCode, parseCode, TooLarge, toBase64 } from './crypto'

type Sync = NonNullable<DeviceSettings['sync']>

const path = (id: string) => `/api/sync/${id}`
const problemOf = (status: number): SyncProblem => (status === 503 ? 'off' : 'unreachable')
const inOrder = queue()

/** Equal data gives equal text, whatever the order of records and keys. */
function canonical(state: AppState): string {
  return JSON.stringify(mergeStates(state, state), (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  )
}

const hashOf = async (state: AppState) =>
  toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(state)))))

async function update(patch: Partial<Sync>) {
  const { sync } = await loadDevice()
  if (sync) await saveDevice({ sync: { ...sync, ...patch } })
}

async function run(): Promise<SyncProblem | undefined> {
  const { sync } = await loadDevice()
  // A deleted copy is not written again: the person deleted it, perhaps on another phone.
  if (!sync || sync.problem === 'deleted') return sync?.problem
  const fail = async (problem: SyncProblem) => {
    await update({ problem })
    return problem
  }
  const keys = await deriveKeys(sync.code)
  const { token } = keys

  // Again only after a conflict: another phone wrote between our read and our write.
  for (let attempt = 0; attempt < 3; attempt++) {
    const got = await api<SyncBlob>('GET', path(keys.id), { token })
    let version = 0
    let remote: unknown
    if (got.status === 404) {
      if (sync.version) return fail('deleted')
    } else if (got.status !== 200) {
      return fail(problemOf(got.status))
    } else {
      version = got.body!.version
      // An old copy played back.
      if (version < (sync.version ?? 0)) return fail('stale')
      try {
        remote = await decrypt(keys, version, got.body!.data)
        if (!(await applySync(remote))) return fail('unreadable')
      } catch (error) {
        if (error instanceof DOMException && error.name === 'OperationError') return fail('unreadable')
        throw error
      }
      sync.version = version
    }

    const local = await exportForSync()
    // Nothing to send if the server already has exactly this.
    if (!remote || canonical(local) !== canonical(remote as AppState)) {
      let data: string
      try {
        data = await encrypt(keys, version + 1, local)
      } catch (error) {
        if (error instanceof TooLarge) return fail('tooLarge')
        throw error
      }
      const put = await api<SyncPutResponse>('PUT', path(keys.id), { token, body: { version, data } })
      if (put.status === 409) continue
      if (put.status !== 200) return fail(problemOf(put.status))
      version = put.body!.version
    }
    await update({ version, synced: await hashOf(local), lastSyncAt: now().getTime(), pending: false, problem: undefined })
    return undefined
  }
  return fail('unreachable')
}

/** Does nothing if sync is off. */
export const syncNow = () => inOrder(run)

/** True if this data still has to be sent. */
export function noteChange(state: AppState): Promise<boolean> {
  return inOrder(async () => {
    const { sync } = await loadDevice()
    if (!sync || (await hashOf(state)) === sync.synced) return false
    await update({ pending: true })
    return true
  })
}

export type EnableResult = SyncProblem | 'badCode' | 'notFound' | undefined

/**
 * Turns sync on, after consent. Without `typed` it makes a new code; with it, it joins
 * the copy of another phone. `undefined` means it worked.
 */
export function enableSync(typed?: string): Promise<EnableResult> {
  return inOrder(async () => {
    const secret = typed === undefined ? undefined : parseCode(typed)
    if (typed !== undefined && !secret) return 'badCode'
    const code = secret ? formatCode(secret) : newCode()
    const { id, token } = await deriveKeys(code)
    const got = await api('GET', path(id), { token })
    if (got.status !== 200 && got.status !== 404) return problemOf(got.status)
    if (secret && got.status === 404) return 'notFound'
    await saveDevice({ sync: { consentAt: now().getTime(), code, pending: true } })
    const problem = await run()
    // A copy that cannot be read is no use: do not stay joined to it.
    if (problem === 'unreadable') await saveDevice({ sync: undefined })
    return problem
  })
}

/** The code leaves this phone’s storage. The copy on the server stays. */
export const disableSync = () => inOrder(() => saveDevice({ sync: undefined }))

/** Deletes the copy on the server, then turns sync off. `false`: nothing changed. */
export function deleteFromServer(): Promise<boolean> {
  return inOrder(async () => {
    const { sync } = await loadDevice()
    if (!sync) return false
    const { id, token } = await deriveKeys(sync.code)
    if ((await api('DELETE', path(id), { token })).status !== 200) return false
    await saveDevice({ sync: undefined })
    return true
  })
}
