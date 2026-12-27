import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

test.skip(({ isMobile }) => !isMobile, 'mobile only')

const NOW = 'now=2027-01-05T09:00'

/** Gets past set-up by writing the settings, then opens the sheet. */
async function open(page: Page, sheet: 'people' | 'outings') {
  await page.goto(`/?${NOW}`)
  await expect(page.locator('#root')).not.toBeEmpty()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('fifty-two')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const tx = request.result.transaction('settings', 'readwrite')
          tx.objectStore('settings').put({
            id: 'settings', updatedAt: 1, adult: true, startOn: '2027-01-04', country: 'GB',
            hiddenTopics: [], hiddenChallenges: [], eveningTime: '18:00',
          })
          tx.oncomplete = () => resolve()
        }
      }),
  )
  await page.goto(`/?${NOW}&sheet=${sheet}`)
}

/** No axe findings in light and dark, and no sideways scroll at 360 px, also with 200% text. */
async function check(page: Page, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    expect((await new AxeBuilder({ page }).analyze()).violations, `${name} ${colorScheme}`).toEqual([])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` })
  }
  await page.setViewportSize({ width: 360, height: 800 })
  for (const size of ['100%', '200%']) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), size)
    const wide = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.tagName),
    )
    expect(wide, `${name} ${size}`).toEqual([])
    if (process.env.SHOTS && size === '200%') await page.screenshot({ path: `${process.env.SHOTS}/${name}-200.png` })
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await page.setViewportSize({ width: 390, height: 844 })
}

test('add a person, then call or text them', async ({ page }) => {
  await open(page, 'people')
  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByLabel('Name').fill('Alexandra Featherstonehaugh')
  await page.getByLabel('Phone number').fill('+44 (0)20 7946 0958')
  await check(page, 'person-form')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: /^Alexandra/ }).click()
  await expect(page.getByRole('link', { name: 'Call Alexandra Featherstonehaugh' }).last()).toHaveAttribute('href', 'tel:+442079460958')
  await expect(page.getByRole('link', { name: 'Text Alexandra Featherstonehaugh' }).last()).toHaveAttribute('href', 'sms:+442079460958')
  await check(page, 'people')
  // The phone's back button leaves the form and keeps the list.
  await page.getByRole('button', { name: 'Edit Alexandra Featherstonehaugh' }).click()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'People' })).toBeVisible()
  await expect(page.getByLabel('Name')).toBeHidden()
})

test('plan an outing and get a calendar file', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }))
  await open(page, 'outings')
  await page.getByRole('button', { name: 'Plan an outing' }).click()
  await page.getByLabel('What').fill('Walk along the river, then tea')
  await page.getByLabel('Date').fill('2027-01-09')
  await page.getByLabel('Time').fill('10:30')
  await page.getByLabel('With whom').fill('Sam')
  await check(page, 'outing-form')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saturday 9 January at 10:30')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /^Add to calendar/ }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('outing-2027-01-09.ics')
  const text = await readFile(await file.path(), 'utf8')
  expect(text).toContain('DTSTART:20270109T103000\r\n')
  expect(text).toContain('SUMMARY:Walk along the river\\, then tea\r\n')
  await expect(page.getByRole('status').filter({ hasText: 'Calendar file saved' })).toBeVisible()
  await check(page, 'outings')
})
