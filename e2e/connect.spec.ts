import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const NOW = '?now=2027-01-05T09:00'

/** Set up and one running card, written straight to storage: this file tests the sheets only. */
async function seed(page: Page) {
  await page.goto(`/${NOW}`)
  await expect(page.locator('#root')).not.toBeEmpty()
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('fifty-two')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const write = db.transaction(['settings', 'runs'], 'readwrite')
    write.objectStore('settings').put({
      id: 'settings', updatedAt: 1, adult: true, startOn: '2027-01-04', country: 'GB',
      hiddenTopics: [], hiddenChallenges: [], eveningTime: '18:00',
    })
    write.objectStore('runs').put({
      id: 'run:2027-01-04:lib:walk', updatedAt: 1, challengeId: 'lib:walk', level: 'standard', startedOn: '2027-01-04', state: 'active',
      askHabitAt: 10, cue: { text: 'After breakfast', time: '08:00' },
    })
    await new Promise((resolve) => (write.oncomplete = resolve))
    db.close()
  })
}

async function open(page: Page, sheet: string) {
  await page.goto(`/${NOW}&sheet=${sheet}`)
  await expect(page.getByRole('dialog')).toBeVisible()
}

async function check(page: Page, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({ path: test.info().outputPath(`${name}-${colorScheme}.png`), fullPage: true })
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  }
  const noSideways = () =>
    page.evaluate(() => [document.documentElement, document.querySelector('dialog')!].every((e) => e.scrollWidth <= e.clientWidth))
  const viewport = page.viewportSize()!
  await page.setViewportSize({ width: 360, height: 780 })
  expect(await noSideways()).toBe(true)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  expect(await noSideways()).toBe(true)
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await page.setViewportSize(viewport)
}

test.beforeEach(async ({ page }) => {
  await seed(page)
})

test('sync: consent first, then a code, then off the server', async ({ page }) => {
  // A small stand-in for the server, which has sync switched off in the preview.
  let stored: { version: number; data: string } | undefined
  const requests: string[] = []
  await page.route('**/api/**', async (route) => {
    const method = route.request().method()
    requests.push(method)
    if (method === 'PUT') stored = { version: stored ? stored.version + 1 : 1, data: route.request().postDataJSON().data }
    if (method === 'DELETE') stored = undefined
    if (method === 'GET' && !stored) return route.fulfill({ status: 404, json: { error: 'not_found' } })
    await route.fulfill({ json: method === 'GET' ? stored! : { ok: true, version: stored?.version } })
  })
  await open(page, 'sync')
  await expect(page.getByRole('button', { name: 'Turn on sync' })).toBeDisabled()
  expect(requests).toEqual([])
  await check(page, 'sync-off')

  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Turn on sync' }).click()
  await expect(page.getByText(/Last synced/)).toBeVisible()
  await page.getByRole('button', { name: 'Show my code' }).click()
  await expect(page.getByLabel('Your code')).toBeVisible()
  await check(page, 'sync-on')

  await page.getByRole('button', { name: 'Delete from the server' }).click()
  await page.getByRole('button', { name: 'Yes, delete it' }).click()
  await expect(page.getByRole('button', { name: 'Turn on sync' })).toBeVisible()
  expect(stored).toBeUndefined()
})

test('sync: the real preview server says it is switched off', async ({ page }) => {
  await open(page, 'sync')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Turn on sync' }).click()
  await expect(page.getByRole('alert')).toContainText('sync switched off')
})

test('usage counts: off until agreed', async ({ page }) => {
  await open(page, 'usage')
  await expect(page.getByText('Counts are off.', { exact: false })).toBeVisible()
  await check(page, 'usage')
  await page.getByRole('button', { name: 'Share these counts' }).click()
  await expect(page.getByRole('button', { name: 'Stop sharing' })).toBeVisible()
})

test('reminders: times from the cards, names kept off the lock screen', async ({ page }) => {
  await open(page, 'reminders')
  await expect(page.getByLabel('Time for Go for a walk')).toHaveValue('08:00')
  await expect(page.getByRole('checkbox', { name: /challenge name/ })).not.toBeChecked()
  await check(page, 'reminders')
})
