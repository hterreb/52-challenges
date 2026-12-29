/**
 * What happens to the data: a locked backup and restore (D53, D84), offline, what leaves the device, two tabs at once,
 * and two phones in step through the real server (D80).
 */
import { readFile } from 'node:fs/promises'
import type { BrowserContext, Page } from '@playwright/test'
import {
  at, boons, checkInAll, expect, giveBoon, h1, PASSWORD, phoneOnly, playDays, saveBackup, startWith, tab, tap, test, visit, watchConsole,
} from './journey'

phoneOnly()

const settings = async (page: Page) => {
  await tab(page, 'Year')
  await tap(page, 'Settings')
  await expect(page.getByRole('dialog', { name: 'Settings' }).getByRole('heading', { name: 'Backup' })).toBeVisible()
}

/** What the person can see of their data: Today, the year and its badges. */
async function screens(page: Page) {
  await visit(page, at(1, 3))
  const today = await page.getByRole('main').ariaSnapshot()
  await tab(page, 'Year')
  await expect(page.getByRole('button', { name: /^Week \d+:/ })).toHaveCount(52)
  return [today, await page.getByRole('main').ariaSnapshot()]
}

const load = (page: Page, name: string, text: string) =>
  page.getByLabel('Backup file').setInputFiles({ name, mimeType: '', buffer: Buffer.from(text) })

test('a backup from one phone gives the same screens on a fresh one, and a bad file changes nothing', async ({
  page, browser, baseURL, consoleErrors,
}) => {
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1, 3])
  const before = await screens(page)
  await tap(page, 'Settings')
  const download = await saveBackup(page)
  expect(download.suggestedFilename()).toBe('52-chaser-backup-2027-01-06.52b')
  const file = await readFile(await download.path(), 'utf8')
  // Nothing in it can be read (D84).
  expect(Object.keys(JSON.parse(file)).sort()).toEqual(['app', 'data', 'format', 'iv', 'salt'])
  expect(file).not.toMatch(/walk|checkIns|2027/)

  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London' })
  const other = await context.newPage()
  watchConsole(other, consoleErrors)
  await visit(other, at(1, 3))
  await tap(other, 'Yes, I’m 18 or over')

  const damaged = JSON.parse(file)
  damaged.iv = 7
  for (const [text, message] of [
    [file.slice(0, file.length / 2), 'That file couldn’t be read.'],
    [JSON.stringify(damaged), 'Parts of that file are damaged, so nothing was loaded.'],
    [JSON.stringify({ app: 'fifty-two', format: 1, data: {} }), 'This file comes from the preview of the app'],
    ['{"hello":1}', 'That file isn’t a backup from this app.'],
  ]) {
    await load(other, 'backup.json', text!)
    await expect(other.getByRole('alert')).toContainText(message!)
    await expect(other.getByRole('alert')).toContainText('What’s on your phone hasn’t changed.')
    await expect(other.getByRole('heading', { level: 1, name: 'What should we leave out?' })).toBeVisible()
  }
  // Nothing was taken in from any of them.
  await visit(other, at(1, 3))
  await expect(h1(other)).toHaveText('Are you 18 or over?')
  await tap(other, 'Yes, I’m 18 or over')

  await load(other, '52-chaser-backup-2027-01-06.52b', file)
  await other.getByLabel('Its password').fill('four small worms')
  await tap(other, 'Open the file')
  await expect(other.getByRole('alert')).toContainText('That password doesn’t open this file.')
  await other.getByLabel('Its password').fill(PASSWORD)
  await tap(other, 'Open the file')
  await expect(other.getByText('This backup was made on 6 January 2027.')).toBeVisible()
  await expect(other.getByRole('listitem').filter({ hasText: '2 check-ins' })).toBeVisible()
  // There are no people and no outings in it, so they are not named.
  await expect(other.getByText(/\d+ (people|person|outing)/)).toHaveCount(0)
  await tap(other, 'Replace with this backup')
  await expect(other.getByRole('status')).toHaveText('Your backup is loaded.')
  expect(await screens(other)).toEqual(before)
  await context.close()
})

test('data of the old preview on the phone leads to set-up (D53)', async ({ page }) => {
  // A page of the same site that does not run the app, to put the preview’s database there first.
  await page.goto('/manifest.webmanifest')
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      // Dexie’s version 1 is version 10 of the database.
      const request = indexedDB.open('fifty-two', 10)
      request.onupgradeneeded = () => {
        for (const name of ['settings', 'runs', 'device']) request.result.createObjectStore(name, { keyPath: 'id' })
      }
      request.onsuccess = () => done(request.result)
    })
    const write = db.transaction(['settings', 'runs'], 'readwrite')
    write.objectStore('settings').put({ id: 'settings', updatedAt: 1, adult: true, startOn: '2026-12-26', country: 'GB', hiddenTopics: [], hiddenChallenges: [] })
    write.objectStore('runs').put({ id: 'run:old', updatedAt: 1, challengeId: 'lib:walk', state: 'active', startedOn: '2026-12-26' })
    await new Promise((done) => (write.oncomplete = done))
    db.close()
  })
  await visit(page, at(1, 1))
  await expect(h1(page)).toHaveText('Are you 18 or over?')
})

test('offline: check in, close the app, open it again, and it is still there', async ({ page, context, consoleErrors }) => {
  await startWith(page, 'Go for a walk')
  // Active means the whole app is stored.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null))
  await context.setOffline(true)
  await visit(page, at(1, 2))
  await tap(page, 'Done for today')
  await expect(page.getByText('Done for today. See you tomorrow.')).toBeVisible()
  await tab(page, 'Cards')
  await expect(page.getByRole('heading', { level: 1, name: 'Cards' })).toBeVisible()
  await page.close()

  const again = await context.newPage()
  watchConsole(again, consoleErrors)
  await visit(again, at(1, 2, '21:00'))
  await expect(again.getByText('Done for today. See you tomorrow.')).toBeVisible()
})

/** Every request of the context, the service worker’s included. */
function record(context: BrowserContext) {
  const requests: { method: string; url: string; body: string }[] = []
  context.on('request', (r) => requests.push({ method: r.method(), url: r.url(), body: r.postData() ?? '' }))
  return requests
}

test('without consent nothing is sent: only the app’s own files are read', async ({ page, context, baseURL }) => {
  const requests = record(context)
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1])
  await tap(page, 'Card details')
  await tap(page, 'Close')
  await tab(page, 'Cards')
  await page.getByRole('button', { name: /Meditate \d/ }).click()
  await tap(page, 'Hide this card')
  await tap(page, 'Close')
  await settings(page)
  for (const sheet of [/^Support/, /^People/, /^Outings/, /^Reminders/, /^Usage counts/, /^Private sync/, /^Google Drive backup/, /^Privacy/]) {
    await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: sheet }).click()
    await expect(page.getByRole('dialog').last().getByRole('heading').first()).toBeVisible()
    await page.getByRole('dialog').last().getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(1)
  }
  await saveBackup(page)
  await visit(page, at(2, 1))
  await page.waitForLoadState('networkidle')

  const outside = requests.filter((r) => !/^(blob|data):/.test(r.url)).filter((r) => new URL(r.url).origin !== baseURL)
  expect(outside, 'requests to other sites').toEqual([])
  expect(requests.filter((r) => r.method !== 'GET' || r.url.includes('/api/')), 'anything but reading files').toEqual([])
})

test('with reminders on, no request names a challenge', async ({ page, context }) => {
  // A test browser has no push service, so the subscription is a stand-in, and so is the server.
  await context.addInitScript(() => {
    let subscription: unknown = null
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    Notification.requestPermission = async () => 'granted'
    PushManager.prototype.getSubscription = async () => subscription as PushSubscription | null
    PushManager.prototype.subscribe = async (options) =>
      (subscription = {
        endpoint: 'https://push.example/device-1',
        options: { applicationServerKey: (options!.applicationServerKey as Uint8Array).buffer },
        unsubscribe: async () => true,
      }) as PushSubscription
  })
  await context.route('**/api/**', (route) => {
    const method = route.request().method()
    const key = 'B' + 'A'.repeat(86)
    if (route.request().url().endsWith('/api/push-key')) return route.fulfill({ json: { key } })
    return route.fulfill(method === 'POST' ? { status: 201, json: { id: 'r1', secret: 's1' } } : { json: { ok: true } })
  })
  const requests = record(context)
  await startWith(page, 'Meditate')
  await settings(page)
  await page.getByRole('dialog').getByRole('button', { name: /^Reminders/ }).click()
  await tap(page, 'Turn reminders on')
  await expect(page.getByText(/^Reminders are on, at /)).toBeVisible()
  // The name on the lock screen is written by the phone, so turning it on tells the server nothing.
  await page.getByRole('checkbox', { name: /challenge name/ }).click()
  await expect(page.getByRole('checkbox', { name: /challenge name/ })).toBeChecked()
  await page.getByLabel('Time for Meditate').fill('07:30')
  await expect(page.getByText('Reminders are on, at 07:30.')).toBeVisible()
  await visit(page, at(1, 2))
  await checkInAll(page)
  await expect.poll(() => requests.filter((r) => r.method === 'PUT').length).toBeGreaterThan(0)

  const sent = requests.filter((r) => r.url.includes('/api/'))
  expect(sent.length).toBeGreaterThan(2)
  expect(JSON.stringify(sent)).not.toMatch(/meditat|lib(:|%3A)|challenge|after /i)
  expect(Object.keys(JSON.parse(sent.at(-1)!.body)).sort()).toEqual(['quietUntil', 'subscription', 'timeZone', 'times'])
})

test('two tabs cannot spend one boon twice', async ({ page, context, consoleErrors }) => {
  await startWith(page, 'Go for a walk')
  await giveBoon(page)
  const other = await context.newPage()
  watchConsole(other, consoleErrors)
  // Wednesday: Monday and Tuesday are open, and there is one boon.
  for (const p of [page, other]) {
    await visit(p, at(1, 3))
    await p.getByRole('button', { name: /Open boons$/ }).click()
    await expect(p.getByRole('radio', { name: /^Cover / })).toHaveCount(2)
  }
  await page.getByRole('radio', { name: 'Cover Monday 4 January' }).check()
  await other.getByRole('radio', { name: 'Cover yesterday' }).check()
  // Both at the same moment.
  await Promise.all(
    [page, other].map((p) => p.getByRole('button', { name: 'Cover for 1 boon' }).evaluate((b: HTMLButtonElement) => b.click())),
  )
  for (const p of [page, other]) {
    await expect(p.getByRole('img', { name: '0 of 4 boons' })).toBeVisible()
    await expect(p.getByRole('radio', { name: /^Cover / })).toHaveCount(0)
  }
  await visit(page, at(1, 3, '21:00'))
  await boons(page, 0)
  const card = (await page.getByRole('img', { name: /^Week 1\./ }).getAttribute('aria-label'))!
  expect(card.match(/covered/g), card).toHaveLength(1)
})

test('two phones stay in step through the real server, which cannot read a word (D80)', async ({ page, browser, baseURL, consoleErrors }) => {
  const bodies: string[] = []
  page.on('request', (r) => void (r.url().includes('/api/sync/') && bodies.push(r.postData() ?? '')))
  await startWith(page, 'Go for a walk')
  await settings(page)
  await tap(page, 'People')
  await tap(page, 'Add a person')
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Alexandra')
  await tap(page, 'Save')
  await expect(page.getByText('Alexandra').first()).toBeVisible()
  await visit(page, at(1, 1), '&sheet=sync')
  await page.getByRole('checkbox', { name: /I agree/ }).check()
  await tap(page, 'Turn on sync')
  await expect(page.getByText(/Last synced/)).toBeVisible()
  await tap(page, 'Show my code')
  const code = (await page.getByLabel('Your code').locator('span').allInnerTexts()).join('-')
  expect(bodies.join('')).toMatch(/"data":"/)
  expect(bodies.join('')).not.toMatch(/Alexandra|walk/)

  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London' })
  const other = await context.newPage()
  watchConsole(other, consoleErrors)
  await visit(other, at(1, 1, '08:00'))
  await visit(other, at(1, 1), '&sheet=sync')
  await other.getByRole('checkbox', { name: /I agree/ }).check()
  await other.getByLabel('Code from your other phone').fill(code)
  await tap(other, 'Use this code')
  await expect(other.getByText(/Last synced/)).toBeVisible()
  await visit(other, at(1, 1), '&sheet=people')
  await expect(other.getByText('Alexandra').first()).toBeVisible()

  await visit(page, at(1, 1), '&sheet=sync')
  await tap(page, 'Delete from the server')
  await tap(page, 'Yes, delete it')
  await expect(page.getByRole('button', { name: 'Turn on sync' })).toBeVisible()
  await context.close()
  // The browser reports “no copy there yet” as an error. Nothing else may be wrong.
  expect(consoleErrors.splice(0).filter((line) => !line.includes('404'))).toEqual([])
})
