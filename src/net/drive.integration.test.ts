import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dispatch, eraseEverything, loadDevice, loadState, newLock, readBackup, restoreBackup, saveDevice } from '../store'
import { fakeGoogle } from '../test/google'
import { driveSignIn, fetchFromDrive, saveToDrive, signInResult, takeSignIn, turnOffDrive } from './drive'

const PASSWORD = 'four small words'
let google: ReturnType<typeof fakeGoogle>
beforeEach(async () => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'our-id')
  // Also forgets the access that is in memory.
  await turnOffDrive()
  await eraseEverything()
  google = fakeGoogle()
})
afterEach(() => {
  history.replaceState(null, '', '/')
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const setUp = () => dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
const addPerson = (name: string) => dispatch({ type: 'savePerson', person: { name, kind: 'friend' } })
const drive = async () => (await loadDevice()).drive
const uploads = () => google.seen.filter((r) => r.url.includes('/upload/'))
const inDrive = () => readBackup(new Blob([google.files[0]!.content]), PASSWORD)

/** Google sends the person back with this. */
async function comeBack(query: Record<string, string>) {
  history.replaceState(null, '', `/?${new URLSearchParams(query)}`)
  expect(takeSignIn()).toBe(true)
  return signInResult()
}
async function connect() {
  const url = new URL(await driveSignIn())
  return comeBack({ state: url.searchParams.get('state')!, code: 'code' })
}
async function connectedPhone() {
  await setUp()
  await saveDevice({ backupLock: await newLock(PASSWORD) })
  expect(await connect()).toBeUndefined()
}

describe('signing in at Google', () => {
  it('asks for the app’s own files only, with proof that the same phone comes back', async () => {
    const url = new URL(await driveSignIn())
    const { signIn } = (await drive())!
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signIn!.verifier))
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'our-id', redirect_uri: `${location.origin}/`, response_type: 'code', scope: 'https://www.googleapis.com/auth/drive.file',
      access_type: 'offline', prompt: 'consent', state: signIn!.state, code_challenge: Buffer.from(hash).toString('base64url'), code_challenge_method: 'S256',
    })
    expect(url.href).not.toContain(signIn!.verifier)
    expect(google.seen).toEqual([])
  })

  it('takes the code out of the address, and saves the first backup', async () => {
    await connectedPhone()
    expect(location.search).toBe('')
    expect(await drive()).toMatchObject({ permission: 'lasting', file: { id: 'file1', revision: 'r1' } })
    expect((await drive())!.signIn).toBeUndefined()
    expect(uploads()).toHaveLength(1)
  })

  it('leaves everything as it was if the person stops, Google says no, or the sign-in is not from here', async () => {
    const state = new URL(await driveSignIn()).searchParams.get('state')!
    expect(await comeBack({ state: 'made up', code: 'code' })).toBe('strange')
    expect(google.seen).toEqual([])
    expect(await comeBack({ state, error: 'access_denied' })).toBe('cancelled')
    expect(await drive()).toBeUndefined()
    google.accepts = false
    expect(await connect()).toBe('refused')
    expect(await drive()).toBeUndefined()

    google.accepts = true
    await connectedPhone()
    const before = await drive()
    google.accepts = false
    expect(await connect()).toBe('refused')
    expect(await drive()).toMatchObject({ permission: before!.permission, file: before!.file })
  })

  it('leaves other addresses alone', () => {
    for (const query of ['', '?sheet=privacy', '?code=1', '?state=1']) {
      history.replaceState(null, '', `/${query}`)
      expect(takeSignIn()).toBe(false)
      expect(location.search).toBe(query)
    }
  })
})

describe('the backup in Google Drive', () => {
  it('sends nothing while it is off', async () => {
    await setUp()
    await saveDevice({ backupLock: await newLock(PASSWORD) })
    await saveToDrive()
    await saveToDrive('asked')
    expect(await fetchFromDrive()).toBe('ended')
    expect(google.seen).toEqual([])
  })

  it('asks Google nothing by itself while there is nothing to save, so that a tap does not wait for it (D88)', async () => {
    expect(await connect()).toBeUndefined()
    const before = google.seen.length
    await saveToDrive()
    await setUp()
    await saveToDrive()
    expect(google.seen).toHaveLength(before)
  })

  it('writes one locked file, again only after a change, and notes the date', async () => {
    await connectedPhone()
    await addPerson('Margaret Secretname')
    await saveToDrive()
    await saveToDrive()
    expect(uploads().map((r) => r.method)).toEqual(['POST', 'PATCH'])
    expect(google.files).toHaveLength(1)
    expect(await inDrive()).toMatchObject({ ok: true, data: { people: [{ name: 'Margaret Secretname' }] } })
    const traffic = JSON.stringify(google.seen)
    for (const secret of ['Secretname', PASSWORD, (await loadDevice()).backupLock!.key]) expect(traffic).not.toContain(secret)
    // Our own server gets the code and the permission, never the file.
    expect(google.seen.filter((r) => r.url.startsWith('/')).map((r) => r.url)).toEqual(['/api/drive/sign-in'])
    const { lastBackupAt } = await loadDevice()
    expect((await drive())!.lastSavedAt).toBe(lastBackupAt)

    // Another password makes another file.
    await saveDevice({ backupLock: await newLock('five other small words') })
    await saveToDrive()
    expect(await inDrive()).toEqual({ ok: false, reason: 'wrongPassword' })
  })

  it('never replaces a file from another phone without asking', async () => {
    await connectedPhone()
    google.writeElsewhere('{"from":"another phone"}')
    await addPerson('Ada')
    await saveToDrive()
    await saveToDrive('asked')
    expect(await drive()).toMatchObject({ problem: 'other', otherAt: Date.parse('2027-01-02T10:00:00Z') })
    expect(google.files[0]!.content).toBe('{"from":"another phone"}')

    await saveToDrive('replace')
    expect(await inDrive()).toMatchObject({ ok: true })
    expect((await drive())!.problem).toBeUndefined()
    await addPerson('Bo')
    await saveToDrive()
    expect((await drive())!.problem).toBeUndefined()
  })

  it('brings everything to a new phone, which saves nothing before', async () => {
    await connectedPhone()
    await addPerson('Ada')
    await saveToDrive()
    const { content } = google.files[0]!
    await turnOffDrive()
    await eraseEverything()

    expect(await connect()).toBeUndefined()
    expect((await drive())!.problem).toBe('other')
    expect(google.files[0]!.content).toBe(content)
    const got = await fetchFromDrive()
    if (typeof got !== 'object') throw new Error(got)
    expect(await restoreBackup(got.file, PASSWORD)).toEqual({ ok: true })
    await got.loaded()
    expect((await loadState()).people.map((p) => p.name)).toEqual(['Ada'])
    // From now on, this phone carries on with the same file.
    await addPerson('Bo')
    await saveToDrive()
    expect(await inDrive()).toMatchObject({ ok: true, data: { people: [{}, {}] } })
    expect(google.files).toHaveLength(1)
  })

  it('makes a new file if the person deleted the old one', async () => {
    await connectedPhone()
    google.files[0]!.trashed = true
    await addPerson('Ada')
    await saveToDrive()
    google.files = google.files.slice(1)
    await addPerson('Bo')
    await saveToDrive()
    google.files = []
    await addPerson('Cy')
    await saveToDrive()
    expect(await inDrive()).toMatchObject({ ok: true, data: { people: [{}, {}, {}] } })
    expect((await drive())!.problem).toBeUndefined()
  })

  it('says what is wrong, and carries on by itself afterwards', async () => {
    await connectedPhone()
    const { lastBackupAt } = await loadDevice()
    await addPerson('Ada')
    google.online = false
    await saveToDrive()
    expect((await drive())!.problem).toBe('unreachable')
    google.online = true
    google.full = true
    await saveToDrive()
    expect((await drive())!.problem).toBe('full')
    // Nothing arrived, so the date stays.
    expect((await loadDevice()).lastBackupAt).toBe(lastBackupAt)
    google.full = false
    await saveToDrive()
    expect((await drive())!.problem).toBeUndefined()
    expect(await inDrive()).toMatchObject({ ok: true, data: { people: [{}] } })
  })

  it('notices that the person took the permission back', async () => {
    await connectedPhone()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 3_600_000 })
    google.accepts = false
    await addPerson('Ada')
    await saveToDrive()
    expect((await drive())!.problem).toBe('ended')
    vi.useRealTimers()
  })

  it('writes nothing back after it was turned off or everything was erased', async () => {
    for (const stop of [turnOffDriveNow, eraseEverything]) {
      google.files = []
      await connectedPhone()
      await addPerson('Ada')
      google.beforeUpload = stop
      await saveToDrive()
      expect(await drive()).toBeUndefined()
      await saveToDrive()
      await eraseEverything()
    }
  })
})

/** As another window does it: not in line behind the upload. */
const turnOffDriveNow = () => saveDevice({ drive: undefined })
