import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DriveSheet } from '.'
import { NavProvider } from '../../nav'
import { driveSignIn, saveToDrive, takeSignIn, turnOffDrive } from '../../net/drive'
import { dispatch, eraseEverything, loadDevice, loadState, newLock, saveDevice } from '../../store'
import { fakeGoogle } from '../../test/google'

const PASSWORD = 'four small words'
let google: ReturnType<typeof fakeGoogle>
beforeEach(async () => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'our-id')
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
const drive = async () => (await loadDevice()).drive
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const show = () => render(<NavProvider><DriveSheet /></NavProvider>)

/** The app opens again after the person was at Google. */
async function comeBack(error?: string) {
  const state = new URL(await driveSignIn()).searchParams.get('state')!
  history.replaceState(null, '', `/?${new URLSearchParams({ state, ...(error ? { error } : { code: 'code' }) })}`)
  takeSignIn()
  show()
}
async function typePassword() {
  await userEvent.type(await screen.findByLabelText('Password'), PASSWORD)
  await userEvent.type(screen.getByLabelText('The same password again'), PASSWORD)
  await click('Use this password')
}

it('says that everything goes to the cloud, and needs an unticked consent', async () => {
  await setUp()
  show()
  await screen.findByText('This stores everything in the cloud')
  screen.getByText(/your challenges, your journal, and the names and phone numbers of your people. It can reveal your religious faith and your health/)
  const connect = screen.getByRole<HTMLButtonElement>('button', { name: 'Connect Google Drive' })
  const consent = screen.getByRole<HTMLInputElement>('checkbox', { name: 'I agree to store all my information in my Google Drive' })
  expect([consent.checked, connect.disabled]).toEqual([false, true])
  await userEvent.click(consent)
  expect(connect.disabled).toBe(false)
  expect(await drive()).toBeUndefined()
  expect(google.seen).toEqual([])
})

it('asks for a password after the sign-in, saves, and can be turned off', async () => {
  await setUp()
  await comeBack()
  await screen.findByText('Choose a password for your backups')
  expect(google.files).toEqual([])
  await typePassword()
  await screen.findByText(/^Google Drive backup is on\. Last saved /)
  expect(google.files).toHaveLength(1)
  await click('Turn off')
  await screen.findByRole('button', { name: 'Connect Google Drive' })
  expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(false)
  expect(await drive()).toBeUndefined()
  // The file is the person’s own.
  expect(google.files).toHaveLength(1)
})

/** Google answers only once this is called. */
function slowGoogle() {
  const answer = fetch
  let go = () => {}
  const wait = new Promise<void>((done) => (go = done))
  vi.stubGlobal('fetch', async (...asked: Parameters<typeof fetch>) => {
    await wait
    return answer(...asked)
  })
  return go
}
const waitingFor = async (name: string) => expect((await screen.findByRole<HTMLButtonElement>('button', { name })).disabled).toBe(true)

it('shows that it is working from the first tap until Google’s page is there (D88)', async () => {
  await setUp()
  show()
  await userEvent.click(await screen.findByRole('checkbox'))
  await click('Connect Google Drive')
  await waitingFor('Opening Google …')
  // The person comes back to the same page, without an answer.
  await waitFor(() => {
    dispatchEvent(new Event('pageshow'))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Connect Google Drive' }).disabled).toBe(false)
  })
})

it('shows that it is working after the sign-in, while it saves and while it loads (D88)', async () => {
  await setUp()
  await saveDevice({ backupLock: await newLock(PASSWORD) })
  let go = slowGoogle()
  await comeBack()
  await screen.findByText('Connecting to Google Drive …')
  // Not the page from before the sign-in.
  expect(screen.queryByRole('checkbox')).toBeNull()
  go()
  await screen.findByText(/^Google Drive backup is on\. Last saved /)

  for (const [name, working] of [['Save now', 'Saving …'], ['Load from Google Drive', 'Loading …']] as const) {
    go = slowGoogle()
    await click(name)
    await waitingFor(working)
    go()
    await screen.findByRole('button', { name })
  }
  await click('Replace with this backup')
})

it('says so if the person stops at Google', async () => {
  await setUp()
  await comeBack('access_denied')
  expect((await screen.findByRole('alert')).textContent).toBe('Google Drive isn’t connected. You can try again at any time.')
  await screen.findByRole('button', { name: 'Connect Google Drive' })
})

it('asks before it replaces a backup from another phone', async () => {
  google.writeElsewhere('{"from":"another phone"}')
  await setUp()
  await comeBack()
  await screen.findByText('There’s already a backup in your Drive')
  await click('Replace it with what’s on this phone')
  await typePassword()
  await screen.findByText(/^Google Drive backup is on\. Last saved /)
  expect(google.files[0]!.content).toContain('"app":"fifty-two"')
})

it('loads the backup on a new phone', async () => {
  await setUp()
  await dispatch({ type: 'savePerson', person: { name: 'Ada', kind: 'friend' } })
  await saveDevice({ backupLock: await newLock(PASSWORD), drive: { consentAt: 1, permission: 'lasting' } })
  await saveToDrive()
  await turnOffDrive()
  await eraseEverything()

  await comeBack()
  await screen.findByText(/^There’s a backup from .* in your Drive\.$/)
  expect(screen.queryByRole('button', { name: 'Replace it with what’s on this phone' })).toBeNull()
  await click('Load from Google Drive')
  await userEvent.type(await screen.findByLabelText('Its password'), PASSWORD)
  await click('Open the file')
  await screen.findByText('1 person')
  await click('Replace with this backup')
  await waitFor(async () => expect((await loadState()).people).toHaveLength(1))
  await waitFor(async () => expect(await drive()).toMatchObject({ permission: 'lasting', file: { id: 'file1', revision: 'r1' } }))
  expect((await drive())!.problem).toBeUndefined()
})

it.each([
  ['ended', /Google no longer gives this app access/, 'Connect again'],
  ['unreachable', /Google Drive can’t be reached/, 'Save now'],
  ['full', /no space left/, 'Save now'],
] as const)('explains the problem “%s”', async (problem, text, button) => {
  await setUp()
  await saveDevice({ backupLock: { salt: '', key: '' }, drive: { consentAt: 1, permission: 'lasting', problem } })
  show()
  await screen.findByText(text)
  screen.getByRole('button', { name: button })
})

it('says on a new phone that this Drive holds no backup', async () => {
  await comeBack()
  await screen.findByText('There’s no backup in this Google Drive yet.')
  expect(google.files).toEqual([])
})
