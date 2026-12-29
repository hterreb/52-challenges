/**
 * What the journey tests share. Everything goes through what a person can see and tap, and time moves by opening the
 * app again with a later `?now=`. Week 1 starts on Monday 4 January 2027.
 */
import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

/**
 * Every journey runs on the phone layout, and ends without a single console error. The device clock stands still, so
 * that the app’s time is exactly `?now=` and chance plans the same year on every run: its seed is the time of set-up.
 */
export const test = base.extend<{ consoleErrors: string[] }>({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date('2027-01-01T12:00:00Z'))
    await use(page)
  },
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      watchConsole(page, errors)
      await use(errors)
      expect(errors, 'console errors').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }
export const phoneOnly = () => test.skip(({ isMobile }) => !isMobile, 'Phone journeys.')

export function watchConsole(page: Page, errors: string[]) {
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => void (m.type() === 'error' && errors.push(m.text())))
}

/** `dow` 1 is Monday. Week 0 is the week before the first. */
export function at(week: number, dow: number, time = '20:00') {
  const date = new Date(Date.UTC(2027, 0, 4 + (week - 1) * 7 + dow - 1))
  return `${date.toISOString().slice(0, 10)}T${time}`
}

/** Opens the app, or opens it again, at that moment. */
export async function visit(page: Page, when: string, query = '') {
  await page.goto(`/?now=${when}${query}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

export const tap = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).click()
export const tab = (page: Page, name: 'Today' | 'Cards' | 'Year' | 'Settings') =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true }).click()
export const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

export const PASSWORD = 'four small words'
/** Saves a backup. The first time, the app asks for a password (D84). Returns the file. */
export async function saveBackup(page: Page) {
  const save = page.getByRole('button', { name: 'Save a backup' })
  await save.click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('The same password again').fill(PASSWORD)
  await tap(page, 'Use this password')
  await expect(page.getByText('Your password is set. Now save your backup.')).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()])
  return download
}

/** The first four screens: age, topics, reminders and error reports, and the plan, which is filled already. */
export async function setUp(page: Page, when = at(1, 1, '08:00'), leaveOut: string[] = []) {
  await visit(page, when)
  await tap(page, 'Yes, I’m 18 or over')
  for (const topic of leaveOut) await page.getByRole('checkbox', { name: topic }).uncheck()
  await tap(page, 'Next')
  await tap(page, 'Plan my year')
  await expect(page.getByRole('dialog', { name: 'Plan your year' }).getByRole('listitem')).toHaveCount(52)
}

export async function usePlan(page: Page) {
  await tap(page, 'Use this plan')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

/** Answers the safety question of a card, and waits for the sheet to be gone. */
export async function passSafety(page: Page) {
  await tap(page, 'Answer the safety question')
  await tap(page, 'None of these. I know the risk')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

/** On an open week sheet: takes this library card with its standard amount. */
export async function chooseInWeek(page: Page, week: number, title: string) {
  const sheet = page.getByRole('dialog', { name: `Week ${week}`, exact: true })
  await sheet.getByRole('button', { name: 'Choose a card' }).click()
  await page
    .getByRole('dialog', { name: `Choose for week ${week}` })
    .getByRole('button', { name: new RegExp(`^${title}\\b`) })
    .first()
    .click()
  await page.getByRole('button', { name: `Put it in week ${week}` }).click()
  await expect(sheet.getByRole('button', { name: 'Done', exact: true })).toBeVisible()
}

/** From the plan of set-up: the card of this week of the plan is chosen by the person. */
export async function planWeek(page: Page, week: number, title: string) {
  await page.getByRole('button', { name: new RegExp(`Week ${week} · `) }).click()
  await chooseInWeek(page, week, title)
  await page.getByRole('dialog', { name: `Week ${week}`, exact: true }).getByRole('button', { name: 'Done', exact: true }).click()
}

/** Set up the day before the first Monday, with this card chosen for week 1. It is running when this returns. */
export async function startWith(page: Page, title: string, leaveOut: string[] = []) {
  await setUp(page, at(0, 7, '09:00'), leaveOut)
  await planWeek(page, 1, title)
  await usePlan(page)
  await visit(page, at(1, 1, '08:00'))
}

/** The boon that everyone had from the start before D62. Phones that were set up then still have it. */
export async function giveBoon(page: Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('fifty-two')
      request.onsuccess = () => resolve(request.result)
    })
    const write = db.transaction('boons', 'readwrite')
    write.objectStore('boons').put({ id: 'start', kind: 'start', amount: 1, date: '2027-01-03', updatedAt: 1 })
    await new Promise((resolve) => (write.oncomplete = resolve))
    db.close()
  })
  await page.reload()
  await boons(page, 1)
}

/** Like `startWith`, with a card of four workouts and three rest days. */
export async function startWorkouts(page: Page) {
  await setUp(page, at(0, 7, '09:00'))
  await planWeek(page, 1, 'Work out')
  await usePlan(page)
  await passSafety(page)
  await visit(page, at(1, 1, '08:00'))
}

/** The titles on the rows of the plan, in week order. */
export const planTitles = (page: Page) => page.getByRole('dialog', { name: 'Plan your year' }).locator('li b').allTextContents()

/** Checks in every card that can be, the front one and the strips. `rest` takes the rest day where one is offered. */
export async function checkInAll(page: Page, rest = false) {
  await expect(page.getByRole('img').first()).toBeVisible()
  // A card that chance picked may first need its limit or time (D40).
  const first = page.getByRole('button', { name: /^(Save limit|Save time|Save)$/ })
  if (await first.isVisible()) {
    await page.getByRole('textbox').last().fill('10')
    await first.click()
    await expect(first).toHaveCount(0)
  }
  // The open days of the week offer a rest too, higher up. The one for today comes last.
  const off = page.getByRole('button', { name: /^(Day off|Rest day)$/ }).last()
  const done = page.getByRole('button', { name: 'Done for today', exact: true })
  const said = page.getByText(/\. See you tomorrow\./)
  await expect(off.or(done).or(said).first()).toBeVisible()
  if (!(await said.isVisible())) {
    await (rest && (await off.isVisible()) ? off : done).click()
    await expect(said).toBeVisible()
  }
  const open = page.locator('button.ui-check[aria-pressed="false"]:enabled')
  for (let n = await open.count(); n > 0; n--) {
    await open.first().click()
    await expect(open).toHaveCount(n - 1)
  }
}

/** Opens the app on each of these days and checks in. */
export async function playDays(page: Page, week: number, days: number[], restFrom = 8) {
  for (const dow of days) {
    await visit(page, at(week, dow))
    await checkInAll(page, dow >= restFrom)
  }
}

/** From Today into the review. The open days come first there, so they are left. */
export async function openReview(page: Page) {
  const leave = page.getByRole('button', { name: /^Leave (it|them)$/ })
  const look = page.getByRole('button', { name: 'Look back' })
  await expect(leave.or(look).first()).toBeVisible()
  if (await leave.isVisible()) await leave.click()
  await look.click()
  await expect(page.getByRole('dialog')).toBeVisible()
}

interface Answers {
  /** For the free slot. */
  add?: boolean
  /** “I do this without having to remember.” */
  habit?: { score: 1 | 2 | 3 | 4 | 5; then: 'Keep it as a habit' | 'Give it more time' }
}

/**
 * Answers the review card by card, mostly with “Keep going”, and returns what each page said.
 */
export async function answerReview(page: Page, { add = false, habit }: Answers = {}) {
  // The small window after a good week comes last (D83).
  const small = page.locator('.ui-sheet--small')
  const sheet = page.locator('dialog:not(.ui-sheet--small)')
  const pages: string[] = []
  const keep = sheet.getByRole('radio', { name: 'Keep going' })
  const scale = sheet.getByRole('group', { name: /without having to remember/ })
  const close = sheet.getByRole('button', { name: /^(Next|Close the week|Close these weeks)$/ })
  const leaveOpen = sheet.getByRole('button', { name: /^Leave (it|them) open/ })
  const asking = keep.or(scale).or(close).or(leaveOpen).first()
  await expect(asking).toBeVisible()
  // Which page of the review this is: its title and “Card 1 of 2”. The words below may change while it is saved.
  const which = async () => (await sheet.locator('h2').or(sheet.getByText(/^Card \d+ of \d+$/)).allInnerTexts()).join('|')
  while (await sheet.count()) {
    const before = await which()
    pages.push((await sheet.allInnerTexts()).join())
    if (await leaveOpen.isVisible()) await leaveOpen.click()
    else if (await scale.isVisible()) {
      expect(habit, 'the habit question').toBeTruthy()
      await scale.getByRole('radio', { name: String(habit!.score) }).check()
      if (habit!.score < 3) await expect(sheet.getByRole('button', { name: 'Keep it as a habit' })).toHaveCount(0)
      await sheet.getByRole('button', { name: habit!.then }).click()
    } else if (await keep.isVisible()) {
      await keep.check()
      const offer = sheet.getByRole('radio', { name: 'Add next week’s card' })
      if (await offer.isVisible()) await (add ? offer : sheet.getByRole('radio', { name: 'Not yet' })).check()
      await sheet.getByRole('button', { name: /^(Keep going|Done)$/ }).click()
    } else {
      // With several cards the free slot is offered on the last page.
      const offer = sheet.getByRole('radio', { name: 'Add next week’s card' })
      if (add && (await offer.isVisible())) await offer.check()
      await close.click()
    }
    // The next page with something to answer, or no sheet at all.
    await expect
      .poll(async () => (await sheet.count()) === 0 || ((await asking.isVisible()) && (await which()) !== before))
      .toBe(true)
  }
  if (await small.count()) {
    pages.push(await small.innerText())
    await small.getByRole('button', { name: 'Close' }).click()
    await expect(small).toHaveCount(0)
  }
  await expect(page.getByRole('button', { name: 'Look back' })).toHaveCount(0)
  return pages
}

export const boons = (page: Page, n: number) =>
  expect(page.getByRole('button', { name: `${n} ${n === 1 ? 'boon' : 'boons'}. Open boons and badges` }).first()).toBeVisible()

/** No accessibility violations, in light and in dark. */
export async function axe(page: Page, where: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`), `${where}, ${colorScheme}`).toEqual([])
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: null })
}

/** Everything the app has put on the device or in the address, as one text. */
export function everythingStored(page: Page) {
  return page.evaluate(async () => {
    const out: unknown[] = [location.href, JSON.stringify(history.state), { ...localStorage }, { ...sessionStorage }, document.cookie]
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((done, fail) => {
        const request = indexedDB.open(name!)
        request.onsuccess = () => done(request.result)
        request.onerror = () => fail(request.error)
      })
      for (const table of db.objectStoreNames) {
        const rows = await new Promise((done) => {
          const request = db.transaction(table).objectStore(table).getAll()
          request.onsuccess = () => done(request.result)
        })
        out.push([name, table, rows])
      }
      db.close()
    }
    for (const key of await caches.keys()) {
      out.push((await (await caches.open(key)).keys()).map((r) => r.url))
    }
    return JSON.stringify(out)
  })
}
