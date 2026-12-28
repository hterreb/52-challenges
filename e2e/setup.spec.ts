import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'mobile only'))

/** No accessibility violations in light or dark, and no sideways scroll, also at 360 px and 200% text. */
async function check(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  }
  await page.emulateMedia({ colorScheme: 'light' })
  const fits = () =>
    page.evaluate(() => [document.documentElement, ...document.querySelectorAll('dialog')].every((el) => el.scrollWidth <= el.clientWidth))
  await page.setViewportSize({ width: 360, height: 780 })
  expect(await fits()).toBe(true)
  await page.addStyleTag({ url: '/e2e-large-text.css' })
  expect(await fits()).toBe(true)
  await page.evaluate(() => document.querySelector('link[href="/e2e-large-text.css"]')!.remove())
  await page.setViewportSize({ width: 390, height: 844 })
}

test.beforeEach(async ({ page }) => {
  // The Content-Security-Policy blocks inline styles, so the large text comes from a file.
  await page.route('**/e2e-large-text.css', (route) => route.fulfill({ contentType: 'text/css', body: 'html { font-size: 200% }' }))
})

test('set-up leads to the first card, which starts on the next Monday', async ({ page }) => {
  await page.goto('/?now=2027-01-02T08:00')
  await expect(page.getByRole('heading', { level: 1, name: 'Are you 18 or over?' })).toBeVisible()
  await check(page)
  await page.getByRole('button', { name: 'Yes, I’m 18 or over' }).click()
  await check(page)
  await page.getByRole('checkbox', { name: 'Alcohol' }).click()
  await page.getByRole('button', { name: 'Show my first card' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Your first week' })).toBeVisible()
  await expect(page.getByText('It starts on Monday 4 January. There’s nothing to check in until then.')).toBeVisible()
  await check(page)
  await page.getByRole('button', { name: 'Change this card' }).click()
  await page.getByRole('button', { name: 'Swap' }).click()
  await page.getByRole('radio', { name: 'Something else' }).check()
  await page.getByLabel('After what?').fill('coffee')
  await check(page)
  await page.getByRole('button', { name: 'Take this card' }).click()
  await expect(page.getByRole('status')).toContainText('Card taken. It starts on Monday 4 January.')
  await expect(page.getByRole('heading', { level: 1, name: 'Your first week' })).toBeVisible()
  await check(page)
})

test('write your own, with the safety check for alcohol', async ({ page }) => {
  await page.goto('/?now=2027-01-02T08:00')
  await page.getByRole('button', { name: 'Yes, I’m 18 or over' }).click()
  await page.getByRole('button', { name: 'Show my first card' }).click()
  await page.getByRole('button', { name: 'Change this card' }).click()
  await page.getByRole('button', { name: 'Write my own' }).click()
  await page.getByLabel('What will you do, or go without?').fill('No beer')
  await page.getByRole('textbox', { name: 'Standard' }).fill('None')
  await page.getByRole('textbox', { name: 'Light' }).fill('Weekdays')
  await check(page)
  await page.getByRole('button', { name: 'Save card' }).click()
  await check(page)
  await page.getByRole('dialog').last().getByRole('button', { name: 'Take this card' }).click()
  await expect(page.getByRole('heading', { name: 'Next week: No beer' })).toBeVisible()
  await check(page)
  await page.getByRole('button', { name: 'Yes, or I’m not sure' }).click()
  await expect(page.getByRole('heading', { name: 'Talk to a doctor first' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call 999' })).toBeVisible()
  await check(page)
  await page.getByRole('button', { name: 'Choose another card' }).click()
  await expect(page.getByRole('dialog').last().getByRole('button', { name: 'Take this card' })).toBeVisible()
  // The phone’s back button closes one sheet after the other.
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test.describe('iPhone in Safari', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  })

  test('installing is offered, and carrying on in Safari works', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Add it to your Home Screen?' })).toBeVisible()
    await check(page)
    await page.getByRole('button', { name: 'Carry on in Safari' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Are you 18 or over?' })).toBeVisible()
  })

  test('Settings helps to move the data to the installed app', async ({ page }) => {
    await page.goto('/?now=2027-01-02T08:00')
    await page.getByRole('button', { name: 'Carry on in Safari' }).click()
    await page.getByRole('button', { name: 'Yes, I’m 18 or over' }).click()
    await page.getByRole('button', { name: 'Show my first card' }).click()
    await page.getByRole('button', { name: 'Year' }).click()
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Move to your Home Screen' })).toBeVisible()
    await check(page)
  })
})
