import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { engine } from '../src/domain/engine'
import type { AppState, Command } from '../src/domain/types'
import { withCard } from '../src/test/withCard'

test.skip(({ isMobile }) => !isMobile, 'Phone screens.')

const day = (n: number) => `2027-01-${String(3 + n).padStart(2, '0')}`
const at = (n: number) => new Date(`${day(n)}T20:00`)

/** One walk, checked in on these days, with week 1 reviewed if asked. */
function lived(days: number[], thenReview = false, thenStop = false): AppState {
  let state = engine.initialState(at(0))
  const run = (command: Command, n: number) => {
    const result = engine.reduce(state, command, at(n))
    if (!result.ok) throw new Error(result.reason)
    state = engine.apply(state, result.changes)
  }
  run({ type: 'completeSetup', hiddenTopics: [], country: 'GB', seed: 1 }, 0)
  const started = withCard(state, 'lib:walk', at(1), { cue: { text: 'After lunch' } })
  state = started.state
  const { runId } = started
  for (const n of days.filter((d) => d <= 7)) run({ type: 'checkIn', runId, date: day(n) }, n)
  if (thenReview) run({ type: 'reviewWeek', weeks: [day(1)], decisions: [{ runId, next: 'keepGoing' }] }, 7)
  if (thenStop) run({ type: 'stopRun', runId }, days.at(-1)!)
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

/** The small window after a good week (D83). */
async function goodWeek(page: Page, boon = 'You earned a boon.') {
  const popup = page.getByRole('dialog', { name: 'That was a good week' })
  await expect(popup).toContainText(boon)
  return popup
}

/** Opens the review from its entry on Today. The open days of this week come first there. */
async function look(page: Page) {
  const leave = page.getByRole('button', { name: /^Leave (it|them)$/ })
  await expect(leave.or(page.getByRole('button', { name: 'Look back' }))).toBeVisible()
  if (await leave.isVisible()) await leave.click()
  await page.getByRole('button', { name: 'Look back' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
}

test('a full week is reviewed while the next one runs', async ({ page }) => {
  await open(page, lived([1, 2, 3, 4, 5, 6, 7]), 8)
  await expect(page.getByText('Last week is ready')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
  await checkPage(page, 'review-entry')
  await look(page)
  await expect(page.getByText('All 7 days done. A boon is yours when you finish here.')).toBeVisible()
  await checkPage(page, 'review-full')
  await page.getByRole('radio', { name: 'Make it lighter or harder' }).check()
  await page.getByRole('button', { name: 'Make it lighter or harder' }).click()
  await page.getByRole('radio', { name: 'Your own' }).check()
  await checkPage(page, 'review-amount')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Keep going' }).click()
  const popup = await goodWeek(page)
  await expect(popup).toContainText('Three more good weeks with Go for a walk, and you can add another card.')
  await checkPage(page, 'review-good-week')
  await popup.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Monday')
  await expect(page.getByText('Last week is ready')).toBeHidden()
})

test('a short week offers the light version', async ({ page }) => {
  await open(page, lived([1, 2, 3, 4]), 8)
  await look(page)
  await expect(page.getByText('Nothing is taken away.')).toBeVisible()
  await checkPage(page, 'review-short')
})

test('after a stopped card the planned one runs, and the review waits beside it', async ({ page }) => {
  await open(page, lived([1, 2], false, true), 8)
  await expect(page.getByRole('heading', { level: 1, name: 'Monday' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Card details' })).toBeVisible()
  await checkPage(page, 'review-next-card')
  await look(page)
  await page.getByRole('button', { name: 'Close the week' }).click()
  await expect(page.getByText('Last week is ready')).toBeHidden()
})

test('a free slot offers next week’s card, with its safety question first', async ({ page }) => {
  let state = engine.initialState(at(0))
  const run = (command: Command, n: number) => {
    const result = engine.reduce(state, command, at(n))
    if (!result.ok) throw new Error(result.reason)
    state = engine.apply(state, result.changes)
  }
  run({ type: 'completeSetup', hiddenTopics: [], country: 'GB', seed: 1 }, 0)
  const { runId, ...started } = withCard(state, 'lib:walk', at(1))
  state = started.state
  for (let n = 1; n <= 28; n++) {
    run({ type: 'checkIn', runId, date: day(n) }, n)
    if (n % 7 === 0 && n < 28) run({ type: 'reviewWeek', weeks: [day(n - 6)], decisions: [{ runId, next: 'keepGoing' }] }, n)
  }
  run({ type: 'planCard', week: '2027-02-01', challengeId: 'lib:alcohol' }, 28)
  await open(page, state, 28)
  await look(page)
  // Both questions are on the card’s own page (s-review-slot).
  await expect(page.getByText('Go for a walk is steady.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'There’s room for a second card' })).toBeVisible()
  await checkPage(page, 'review-offer')
  await page.getByRole('radio', { name: 'Add next week’s card' }).check()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Next week: No alcohol' })).toBeVisible()
  await checkPage(page, 'review-offer-safety')
  await page.getByRole('button', { name: 'None of these. I know the risk' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Full week. You earned a boon.')
  await page.goto('/?now=2027-02-01T20:00')
  await expect(page.getByRole('button', { name: 'Done for today: Go for a walk' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Week 1. No alcohol.' })).toBeVisible()
})

test('three weeks are answered together', async ({ page }) => {
  await open(page, lived([1, 2, 3, 4, 5, 6, 7, 8]), 23)
  await look(page)
  await expect(page.getByRole('dialog', { name: 'Good to have you back' }).getByRole('listitem')).toHaveCount(3)
  await checkPage(page, 'review-weeks')
  await page.getByRole('button', { name: 'Show the days' }).click()
  await checkPage(page, 'review-days')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await goodWeek(page)
})

test('full week motion runs, and not with reduced motion', async ({ page }) => {
  await open(page, lived([1, 2, 3, 4, 5, 6, 7]), 8)
  await look(page)
  const animation = () => page.locator('.rv-turn').evaluate((e) => getComputedStyle(e).animationName)
  expect(await animation()).toBe('rv-turn')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await animation()).toBe('none')
})

test('two days are covered from the boons sheet, and the week counts', async ({ page }) => {
  // Week 1 in full, then five of seven days in week 2.
  const state = lived([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14], true)
  // One boon from the full week, and the one that everyone had before D62.
  await open(page, { ...state, boons: [...state.boons, { id: 'start', kind: 'start', amount: 1, date: '2027-01-03', updatedAt: 1 }] }, 15)
  await look(page)
  await expect(page.getByText('5 of 7 days done.')).toBeVisible()
  await page.getByRole('button', { name: '2 boons. Open boons and badges' }).last().click()
  const sheet = page.getByRole('dialog', { name: 'Boons and badges' })
  await checkPage(page, 'boons-cover')
  await sheet.getByRole('radio', { name: 'Holiday pause' }).check()
  await checkPage(page, 'boons-pause')
  await sheet.getByRole('radio', { name: 'Cover Wednesday 13 January' }).check()
  await sheet.getByRole('button', { name: 'Cover for 1 boon' }).click()
  await sheet.getByRole('radio', { name: /Cover/ }).first().check()
  await sheet.getByRole('button', { name: 'Cover for 1 boon' }).click()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('Week covered. It counts.')).toBeVisible()
})

test('open rest days are asked about before the week closes', async ({ page }) => {
  // Four workouts on Monday to Thursday, and no rest day yet.
  let state = engine.initialState(at(0))
  const run = (command: Command, n: number) => {
    const result = engine.reduce(state, command, at(n))
    if (!result.ok) throw new Error(result.reason)
    state = engine.apply(state, result.changes)
  }
  run({ type: 'completeSetup', hiddenTopics: [], country: 'GB', seed: 1 }, 0)
  const { runId, ...started } = withCard(state, 'lib:work-out', at(1))
  state = started.state
  for (const n of [1, 2, 3, 4]) run({ type: 'checkIn', runId, date: day(n) }, n)
  await open(page, state, 8)
  await look(page)
  await expect(page.getByText('4 workouts done. Friday, Saturday and Sunday are open.')).toBeVisible()
  await checkPage(page, 'review-rest-open')
  await page.getByRole('button', { name: 'Yes, rest days' }).click()
  await expect(page.getByText('4 workouts and 3 rest days. A boon is yours when you finish here.')).toBeVisible()
  await checkPage(page, 'review-workout')
})
