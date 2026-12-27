import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { engine } from '../src/domain/engine'
import type { AppState, Command } from '../src/domain/types'

test.skip(({ isMobile }) => !isMobile, 'Phone screens.')

const day = (n: number) => `2027-01-${String(3 + n).padStart(2, '0')}`
const at = (n: number) => new Date(`${day(n)}T20:00`)

/** One walk, checked in on these days, with week 1 reviewed if asked. */
function lived(days: number[], thenReview = false): AppState {
  let state = engine.initialState(at(1))
  const run = (command: Command, n: number) => {
    const result = engine.reduce(state, command, at(n))
    if (!result.ok) throw new Error(result.reason)
    state = engine.apply(state, result.changes)
  }
  run({ type: 'completeSetup', hiddenTopics: [], startOn: day(1), country: 'GB' }, 1)
  run({ type: 'takeCard', challengeId: 'lib:walk', level: 'standard', cue: { text: 'After lunch' } }, 1)
  const runId = state.runs[0]!.id
  for (const n of days.filter((d) => d <= 7)) run({ type: 'checkIn', runId, date: day(n) }, n)
  if (thenReview) run({ type: 'reviewWeek', decisions: [{ runId, next: 'keepGoing' }] }, 7)
  for (const n of days.filter((d) => d > 7)) run({ type: 'checkIn', runId, date: day(n) }, n)
  return state
}

/** Puts the records straight into the app’s database. */
async function open(page: Page, state: AppState, n: number) {
  await page.goto(`/?now=${day(n)}T20:00`)
  await expect(page.locator('#root')).not.toBeEmpty()
  await page.evaluate(async (state) => {
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const request = indexedDB.open('fifty-two')
      request.onsuccess = () => done(request.result)
      request.onerror = () => fail(request.error)
    })
    const names = Object.keys(state)
    const write = db.transaction(names, 'readwrite')
    for (const [name, rows] of Object.entries(state)) for (const row of [rows].flat()) write.objectStore(name).put(row)
    await new Promise((done) => (write.oncomplete = done))
    db.close()
  }, state)
  await page.reload()
}

async function checkPage(page: Page, name: string) {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    expect((await new AxeBuilder({ page }).analyze()).violations, `${name} ${scheme}`).toEqual([])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${scheme}.png`, fullPage: true })
  }
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 360, height: 780 })
  for (const size of ['100%', '200%']) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), size)
    const wide = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] .ui-body')].filter(
        (e) => e.scrollWidth > e.clientWidth,
      ).map((e) => `${e.tagName}.${e.className} ${e.scrollWidth}>${e.clientWidth}`),
    )
    expect(wide, `${name} at ${size}`).toEqual([])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-360-${size.slice(0, -1)}.png`, fullPage: true })
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await page.setViewportSize({ width: 390, height: 844 })
}

test('a full week is reviewed and the next one starts', async ({ page }) => {
  await open(page, lived([1, 2, 3, 4, 5, 6, 7]), 8)
  await expect(page.getByText('Full week. You earned a boon.')).toBeVisible()
  await checkPage(page, 'review-full')
  await page.getByRole('button', { name: 'Make it lighter or harder' }).click()
  await page.getByRole('radio', { name: 'Your own' }).check()
  await checkPage(page, 'review-amount')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Keep going' }).click()
  await expect(page.getByRole('status')).toHaveText('Week closed.')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/day$/)
  await expect(page.getByRole('navigation')).toBeVisible()
})

test('a short week offers the light version', async ({ page }) => {
  await open(page, lived([1, 2, 3, 4]), 8)
  await expect(page.getByText('Nothing is taken away.')).toBeVisible()
  await checkPage(page, 'review-short')
})

test('full week motion runs, and not with reduced motion', async ({ page }) => {
  await open(page, lived([1, 2, 3, 4, 5, 6, 7]), 8)
  const animation = () => page.locator('.rv-turn').evaluate((e) => getComputedStyle(e).animationName)
  expect(await animation()).toBe('rv-turn')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await animation()).toBe('none')
})

test('two days are covered from the boons sheet, and the week counts', async ({ page }) => {
  // Week 1 in full, then five of seven days in week 2.
  await open(page, lived([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14], true), 15)
  await expect(page.getByText('5 of 7 days this week.')).toBeVisible()
  await page.getByRole('button', { name: 'Cover a day with a boon' }).click()
  const sheet = page.getByRole('dialog', { name: 'Your boons' })
  await checkPage(page, 'boons-cover')
  await sheet.getByRole('radio', { name: 'Holiday pause' }).check()
  await expect(sheet.getByRole('alert')).toHaveText('Close your week first, then pause.')
  await checkPage(page, 'boons-pause')
  await sheet.getByRole('radio', { name: 'Cover Wednesday 13 January' }).check()
  await sheet.getByRole('button', { name: 'Cover for 1 boon' }).click()
  await sheet.getByRole('radio', { name: /Cover/ }).first().check()
  await sheet.getByRole('button', { name: 'Cover for 1 boon' }).click()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('Week covered. It counts.')).toBeVisible()
})
