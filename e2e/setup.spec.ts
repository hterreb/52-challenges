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
  // The seed of the plan is the time of set-up, so chance brings the same cards on every run.
  await page.clock.setFixedTime(new Date('2027-01-01T12:00:00Z'))
  // The Content-Security-Policy blocks inline styles, so the large text comes from a file.
  await page.route('**/e2e-large-text.css', (route) => route.fulfill({ contentType: 'text/css', body: 'html { font-size: 200% }' }))
})

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` })
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

const setUp = async (page: Page) => {
  await page.goto('/?now=2027-01-02T08:00')
  await page.getByRole('button', { name: 'Yes, I’m 18 or over' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Plan my year' }).click()
}

test('set-up plans the year, and one tap keeps it', async ({ page }) => {
  await page.goto('/?now=2027-01-02T08:00')
  await expect(page.getByRole('heading', { level: 1, name: 'Are you 18 or over?' })).toBeVisible()
  await check(page)
  await page.getByRole('button', { name: 'Yes, I’m 18 or over' }).click()
  await check(page)
  await page.getByRole('checkbox', { name: 'Alcohol' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Before your first card' })).toBeVisible()
  await shot(page, 'questions')
  await check(page)
  await page.getByRole('button', { name: 'Plan my year' }).click()
  await expect(page.getByText('Generating your 52 challenges …')).toBeVisible()
  await shot(page, 'generating')

  const plan = page.getByRole('dialog', { name: 'Plan your year' })
  await expect(plan.getByRole('listitem')).toHaveCount(52)
  await expect(plan.getByRole('button', { name: 'Use this plan' })).toBeInViewport()
  await shot(page, 'plan')
  await check(page)
  await plan.getByRole('button', { name: 'Use this plan' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Starts Monday' })).toBeVisible()
  await expect(page.getByText('Your first card starts on Monday 4 January. There’s nothing to do until then.')).toBeVisible()
  await shot(page, 'waiting')
  await check(page)
})

test('change a week: swap, choose, amount, move and hide', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: /Week 3 · / }).click()
  const week = page.getByRole('dialog', { name: 'Week 3' })
  await expect(week.getByText('Starts Monday 18 January.')).toBeVisible()
  await shot(page, 'week')
  await check(page)
  await week.getByRole('button', { name: 'Swap for another card' }).click()
  await week.getByRole('button', { name: 'Choose a card' }).click()
  await shot(page, 'choose')
  await check(page)
  await week.getByRole('button', { name: /^Meditate/ }).click()
  await page.getByRole('radio', { name: 'Breakfast' }).check()
  await shot(page, 'amount')
  await check(page)
  await page.getByRole('button', { name: 'Put it in week 3' }).click()
  await expect(page.getByRole('status')).toContainText('Meditate is in week 3.')
  await week.getByRole('button', { name: 'Move to another week' }).click()
  await shot(page, 'move')
  await check(page)
  await page.getByRole('dialog').last().getByRole('button', { name: /Week 2 · / }).click()
  await expect(page.getByRole('status')).toContainText('Meditate is in week 2 now.')
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await page.getByRole('button', { name: /Meditate.*Week 2 · / }).click()
  await page.getByRole('button', { name: 'Hide this card for good' }).click()
  await expect(page.getByText('Meditate is hidden')).toBeVisible()
  await shot(page, 'hidden')
  await check(page)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Meditate is hidden')).toBeHidden()
})

test('write your own, with the safety check for alcohol', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: 'Write your own card' }).click()
  await page.getByLabel('What will you do, or go without?').fill('No beer')
  await page.getByRole('textbox', { name: 'Standard' }).fill('None')
  await page.getByRole('textbox', { name: 'Light' }).fill('Weekdays')
  await check(page)
  await page.getByRole('button', { name: 'Save card' }).click()
  await check(page)
  await page.getByRole('button', { name: /Week 1 · / }).last().click()
  await page.getByRole('button', { name: 'Put it in week 1' }).click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  await page.getByRole('button', { name: 'Answer the safety question' }).click()
  await expect(page.getByRole('heading', { name: 'Next week: No beer' })).toBeVisible()
  await shot(page, 'safety')
  await check(page)
  await page.getByRole('button', { name: 'Yes, or I’m not sure' }).click()
  await expect(page.getByRole('heading', { name: 'Talk to a doctor first' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call 999' })).toBeVisible()
  await check(page)
  // The phone’s back button closes the sheet.
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test.describe('iPhone in Safari', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  })

  test('installing is offered, and carrying on in Safari works', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Add it to your phone?' })).toBeVisible()
    await check(page)
    await page.getByRole('button', { name: 'Carry on in Safari' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Are you 18 or over?' })).toBeVisible()
  })

  test('Settings helps to move the data to the installed app', async ({ page }) => {
    await page.goto('/?now=2027-01-02T08:00')
    await page.getByRole('button', { name: 'Carry on in Safari' }).click()
    await page.getByRole('button', { name: 'Yes, I’m 18 or over' }).click()
    await page.getByRole('button', { name: 'Next' }).click()
    await page.getByRole('button', { name: 'Plan my year' }).click()
    await page.getByRole('button', { name: 'Use this plan' }).click()
    await page.getByRole('button', { name: 'Year', exact: true }).click()
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Move to your Home Screen' })).toBeVisible()
    await check(page)
  })
})
