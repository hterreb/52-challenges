import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { saveBackup } from './journey'

test.skip(({ isMobile }) => !isMobile, 'Phone layout')

const axe = async (page: Page) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

/** Nothing sticks out sideways at 360 px, at normal and at 200% text. */
const fits = async (page: Page) => {
  await page.setViewportSize({ width: 360, height: 780 })
  for (const size of ['100%', '200%']) {
    await page.evaluate((s) => (document.documentElement.style.fontSize = s), size)
    const wide = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog[open]')].filter((e) => e.scrollWidth > e.clientWidth).length,
    )
    expect(wide, `text at ${size}`).toBe(0)
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await page.setViewportSize({ width: 390, height: 844 })
}

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` })
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

/** Writes a set-up person with a few weeks of history, without going through the other screens. */
async function seed(page: Page) {
  await page.goto('/?now=2027-02-10T19:00')
  await expect(page.locator('#root')).not.toBeEmpty()
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('fifty-two')
      request.onsuccess = () => resolve(request.result)
    })
    const tx = db.transaction(['settings', 'runs', 'weeks', 'runWeeks', 'boons', 'badges'], 'readwrite')
    const put = (table: string, record: object) => tx.objectStore(table).put({ updatedAt: 1, ...record })
    put('settings', {
      id: 'settings', adult: true, startOn: '2027-01-04', country: 'GB', hiddenTopics: [], hiddenChallenges: ['lib:tv'],
      eveningTime: '18:00',
    })
    put('boons', { id: 'start', kind: 'start', amount: 1, date: '2027-01-04' })
    put('badges', { id: 'firstFullWeek', earnedOn: '2027-01-11' })
    const run = 'run:2027-01-04:lib:walk'
    put('runs', { id: run, challengeId: 'lib:walk', level: 'standard', startedOn: '2027-01-04', state: 'active', askHabitAt: 10 })
    const results = ['full', 'covered', 'short', 'full', 'full', undefined]
    const starts = ['01-04', '01-11', '01-18', '01-25', '02-01', '02-08']
    results.forEach((result, i) => {
      const id = `2027-${starts[i]}`
      if (result) put('weeks', { id, reviewedOn: `2027-${starts[i + 1]}` })
      put('runWeeks', {
        id: `${id}:${run}`, weekId: id, runId: run, level: 'standard', amount: { text: '20 minutes', activeDays: 7 }, result,
      })
    })
    await new Promise((resolve) => (tx.oncomplete = resolve))
    db.close()
  })
  await page.reload()
}

test('year, a card, settings and a backup round trip', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await seed(page)

  await page.getByRole('button', { name: 'Year', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Week \d+:/ })).toHaveCount(52)
  await page.getByRole('button', { name: /^Week 2:/ }).click()
  await expect(page.getByRole('region', { name: 'Week 2: Week covered' })).toContainText('Go for a walk')
  await shot(page, 'year')
  await axe(page)
  await fits(page)

  await page.getByRole('button', { name: 'Week after' }).click()
  await page.getByRole('button', { name: 'Week after' }).click()
  await page.getByRole('button', { name: 'Week after' }).click()
  await page.getByRole('button', { name: 'Week after' }).click()
  await page.getByRole('button', { name: 'Week after' }).click()
  await expect(page.getByRole('region', { name: 'Week 7: Recommended' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Coming cards' }).getByRole('button')).toHaveCount(4)
  await shot(page, 'year-next')
  await axe(page)

  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await shot(page, 'cards')
  await axe(page)
  await fits(page)
  await page.getByRole('button', { name: /No alcohol/ }).click()
  await expect(page.getByRole('dialog', { name: 'No alcohol' })).toBeVisible()
  await shot(page, 'card')
  await axe(page)
  await fits(page)
  // The phone's back button closes the card.
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: 'Settings' }).click()
  const settings = page.getByRole('main')
  await shot(page, 'settings')
  await axe(page)
  await fits(page)

  await settings.getByRole('button', { name: 'Save a backup' }).click()
  await settings.getByRole('button', { name: 'Use this password' }).scrollIntoViewIfNeeded()
  await shot(page, 'backup-password')
  await axe(page)
  await fits(page)
  await settings.getByRole('button', { name: 'Cancel' }).click()
  // On the phone that made it, the file opens without the password.
  const file = await (await saveBackup(page)).path()
  await settings.getByLabel('Backup file').setInputFiles(file)
  await expect(settings.getByRole('region', { name: 'Replace what’s on this phone?' })).toContainText('6 weeks')
  await settings.getByRole('button', { name: 'Replace with this backup' }).scrollIntoViewIfNeeded()
  await shot(page, 'backup')
  await axe(page)

  await settings.getByRole('button', { name: /^Support/ }).click()
  await expect(page.getByRole('link', { name: '999' })).toBeVisible()
  await shot(page, 'support')
  await axe(page)
  await fits(page)
  await page.goBack()

  await settings.getByRole('button', { name: 'Privacy' }).click()
  await expect(page.getByRole('dialog', { name: 'Privacy' })).toContainText('legal review')
  await shot(page, 'privacy')
  await axe(page)
  await fits(page)
  await page.goBack()

  await settings.getByRole('button', { name: 'Replace with this backup' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a finger held on a coming week opens its menu, selects no text and taps nothing when it lifts (D90)', async ({ page }) => {
  await seed(page)
  await page.getByRole('button', { name: 'Year', exact: true }).click()
  const week = page.getByRole('button', { name: /^Week 20: / })
  await week.scrollIntoViewIfNeeded()
  const before = await week.getAttribute('aria-label')
  const box = (await week.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  const menu = page.getByRole('dialog')
  await expect(menu.getByRole('button', { name: 'Recommend a random card' })).toBeVisible()
  // A phone would select the text of the menu that is now under the finger. This browser never does, so check the style.
  expect(await menu.evaluate((e) => [e, ...e.querySelectorAll('*')].filter((x) => getComputedStyle(x).userSelect !== 'none').length)).toBe(0)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(400)
  await expect(menu).toHaveCount(1)
  await expect(week).toHaveAttribute('aria-label', before!)
  await shot(page, 'week-menu')

  await menu.getByRole('button', { name: 'Recommend a random card' }).click()
  await expect(menu).toHaveCount(0)
  await expect(week).not.toHaveAttribute('aria-label', before!)

  // A finger that moves scrolls, and opens nothing.
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y - 60 }] })
  await page.waitForTimeout(700)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(menu).toHaveCount(0)
})

test('a step of a sheet starts at its top, and the message leaves the answers free', async ({ page }) => {
  await seed(page)
  await page.getByRole('button', { name: 'Year', exact: true }).click()
  await page.getByRole('button', { name: /^Week 7:/ }).click()
  await page.getByRole('button', { name: 'Change this week' }).click()
  const sheet = page.getByRole('dialog')
  const close = sheet.getByRole('button', { name: 'Close' })
  await sheet.getByRole('button', { name: 'Move to another week' }).click()
  await expect(close).toBeInViewport({ ratio: 1 })
  await sheet.getByRole('button', { name: 'Back', exact: true }).click()
  await sheet.getByRole('button', { name: 'Choose a card' }).click()
  await expect(close).toBeInViewport({ ratio: 1 })

  await sheet.getByRole('button', { name: /No alcohol/ }).click()
  await sheet.getByRole('button', { name: 'Put it in week 7' }).click()
  const message = page.locator('.ui-toast p')
  await expect(message).toBeVisible()
  await sheet.getByRole('button', { name: 'Answer the safety question' }).click()
  const question = page.getByRole('dialog').last()
  for (const name of ['None of these. I know the risk', 'Yes, or I’m not sure', 'Ask me later', 'Close']) {
    const button = (await question.getByRole('button', { name }).boundingBox())!
    const said = (await message.boundingBox())!
    const apart =
      button.x >= said.x + said.width || said.x >= button.x + button.width ||
      button.y >= said.y + said.height || said.y >= button.y + button.height
    expect(apart, name).toBe(true)
  }
})

test('weeks without a card are named, and the year after next year waits empty (D93)', async ({ page }) => {
  await seed(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const topics = page.getByRole('region', { name: 'Topics' }).getByRole('checkbox')
  await expect(topics).toHaveCount(9)
  for (const topic of await topics.all()) {
    await topic.click()
    await expect(topic).not.toBeChecked()
  }
  const notice = page.getByText(/^\d+ weeks of 2027 have no card$/)
  await expect(notice).toBeVisible()
  await notice.scrollIntoViewIfNeeded()
  await axe(page)
  await fits(page)
  await shot(page, 'empty-settings')

  await page.getByRole('button', { name: 'Year', exact: true }).click()
  await expect(notice).toBeVisible()
  await expect(page.getByRole('button', { name: /^Week 53|^Week 52: Nothing planned/ })).toBeVisible()
  await axe(page)
  await fits(page)
  await shot(page, 'empty-weeks')
  // No new card is left, so the menu of a long press says that one comes a second time.
  await page.getByRole('button', { name: /^Week 52: Nothing planned/ }).click({ button: 'right' })
  const menu = page.getByRole('dialog')
  await expect(menu.getByText('No new card is left for 2027, so one comes a second time.')).toBeVisible()
  await axe(page)
  await fits(page)
  await shot(page, 'empty-weeks-menu')
  await menu.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('radio', { name: '2028' }).check({ force: true })
  await expect(page.getByText(/^Your recommendations for 2028 come on 8 November 2027/)).toBeVisible()
  await expect(page.getByRole('button', { name: /: Recommended/ })).toHaveCount(0)
  await axe(page)
  await fits(page)
  await shot(page, 'empty-year')
  await page.getByRole('button', { name: /^Week 5: Nothing planned/ }).click({ button: 'right' })
  await shot(page, 'empty-year-menu')
  await menu.getByRole('button', { name: 'Recommend a random card' }).click()
  await expect(page.getByRole('button', { name: /^Week 5: Recommended/ })).toBeVisible()
})
