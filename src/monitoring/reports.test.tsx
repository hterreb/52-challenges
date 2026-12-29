import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { App } from '../App'
import { createBackup, dispatch, eraseEverything, loadDevice, newLock, readBackup } from '../store'
import { canReportErrors, reportError, setErrorReports, startErrorReports } from '.'

const loaded = vi.hoisted(() => vi.fn())
vi.mock('./sentry', async (original) => {
  loaded()
  return original()
})

const DSN = 'https://public@o1.ingest.de.sentry.io/2'
/** A journal entry, a person, an own card and a detail, as they could end up in an error message. */
const SECRETS = ['dear-journal-i-cried', 'Alex-Example', 'my-own-card-name', 'twenty-pounds-limit']
const secret = () => new Error(SECRETS.join(' '))

const sent: { url: string; body: string }[] = []
beforeAll(() => {
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    sent.push({ url: String(input), body: String(init.body) })
    return new Response('{}')
  })
})
afterAll(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const settle = () => new Promise((done) => setTimeout(done, 100))

it('has no switch and loads nothing without a DSN', async () => {
  vi.stubEnv('VITE_SENTRY_DSN', '')
  expect(canReportErrors()).toBe(false)
  await setErrorReports(true)
  startErrorReports()
  await settle()
  expect(loaded).not.toHaveBeenCalled()
})

it('loads and sends nothing before consent', async () => {
  vi.stubEnv('VITE_SENTRY_DSN', DSN)
  await eraseEverything()
  startErrorReports()
  reportError(secret())
  await settle()
  expect(loaded).not.toHaveBeenCalled()
  expect(sent).toEqual([])
})

it('shows the switch, off, next to the usage counts; it is not part of a backup', async () => {
  const user = userEvent.setup()
  await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Year' }))
  await user.click(await screen.findByRole('button', { name: 'Settings' }))
  const box = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Send error reports' })
  expect(box.checked).toBe(false)
  await user.click(box)
  await waitFor(async () => expect((await loadDevice()).errorReports).toBe(true))
  await vi.waitFor(() => expect(loaded).toHaveBeenCalled())
  const lock = await newLock('four small words')
  const read = await readBackup((await createBackup(lock)).blob, lock)
  expect(read.ok).toBe(true)
  expect(JSON.stringify(read)).not.toContain('errorReports')
})

it('sends a report to our own server with no message, breadcrumb, query, hash, extra or variable', async () => {
  window.history.pushState({}, '', `/?note=${SECRETS[0]}#${SECRETS[1]}`)
  console.log(...SECRETS)
  await setErrorReports(true)
  const error = secret()
  error.cause = secret()
  Object.assign(error, { detail: SECRETS[3] })
  reportError(error)
  // What the SDK picks up by itself.
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  window.dispatchEvent(new ErrorEvent('error', { message: SECRETS[0], error: new RangeError(secret().message) }))
  const rejection = Object.assign(new Event('unhandledrejection'), { reason: { [SECRETS[2]]: SECRETS[3] } })
  window.dispatchEvent(rejection)
  await vi.waitFor(() => expect(sent).toHaveLength(3))

  for (const { url, body } of sent) {
    expect(url).toBe('/api/errors')
    for (const word of SECRETS) expect(body).not.toContain(word)
    const lines = body.split('\n').map((line) => JSON.parse(line))
    expect(lines).toHaveLength(3)
    const [header, item, event] = lines
    expect(header.dsn).toBe(DSN)
    expect(item.type).toBe('event')
    expect(event.release).toBe('test')
    expect(event.sdk.settings).toEqual({ infer_ip: 'never' })
    expect(event.request).toEqual({ headers: { 'User-Agent': navigator.userAgent } })
    for (const key of ['message', 'breadcrumbs', 'extra', 'user', 'contexts', 'tags']) expect(event).not.toHaveProperty(key)
  }
  const [, , event] = sent[0].body.split('\n').map((line) => JSON.parse(line))
  expect(event.exception.values.at(-1)).toMatchObject({ type: 'Error', stacktrace: { frames: expect.any(Array) } })
})

it('sends no line of the message that looks like a place in the code, and no name that the error was given', async () => {
  sent.length = 0
  await setErrorReports(true)
  const error = new Error('Saved text:\nat home with Anna Example, felt ill\nat Dr Smith (cardiology, 3 pm)')
  error.name = 'Journal: felt ill'
  reportError(error)
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].body).not.toMatch(/Anna|felt ill|Smith|cardiology|Journal/)
})

it('stops sending at once when turned off, and after erasing everything', async () => {
  sent.length = 0
  await setErrorReports(false)
  reportError(new Error('after off'))
  await settle()
  await setErrorReports(true)
  await eraseEverything()
  reportError(new TypeError('after erase'))
  await settle()
  expect(sent).toEqual([])
})
