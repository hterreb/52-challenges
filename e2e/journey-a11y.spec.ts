/**
 * Every screen and sheet: axe in light and dark, 320 px, 200% text and reduced motion. Then set-up, planning, a
 * check-in and the review with the keyboard alone. Console errors fail every journey.
 */
import type { Locator, Page } from '@playwright/test'
import { at, axe, expect, h1, phoneOnly, playDays, startWith, tab, tap, test, visit } from './journey'

phoneOnly()

async function fine(page: Page, where: string) {
  await axe(page, where)
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: 700 })
  for (const text of ['100%', '200%']) {
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), text)
    const wide = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] .ui-body')]
        .filter((e) => e.scrollWidth > e.clientWidth)
        .map((e) => `${e.tagName}.${e.className} ${e.scrollWidth} > ${e.clientWidth}`),
    )
    expect(wide, `${where}: sideways scroll at 320 px and ${text} text`).toEqual([])
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await page.setViewportSize(size)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const moving = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => Number(a.effect?.getComputedTiming().duration) > 20)
      .map((a) => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty),
  )
  expect(moving, `${where}: motion although less was asked for`).toEqual([])
  await page.emulateMedia({ reducedMotion: null })
}

/** The front sheet, or the screen. */
const front = (page: Page) => page.getByRole('dialog').last()
const inFront = (page: Page, name: string | RegExp) => front(page).getByRole('button', { name, exact: typeof name === 'string' }).first().click()
/** Closes the front sheet and waits until it is gone. */
async function close(page: Page) {
  const open = await page.getByRole('dialog').count()
  await inFront(page, 'Close')
  await expect(page.getByRole('dialog')).toHaveCount(open - 1)
}

test('set-up and planning are readable for everyone', async ({ page }) => {
  test.slow()
  await visit(page, at(0, 6, '09:00'))
  await fine(page, 'age')
  await tap(page, 'No, I’m under 18')
  await fine(page, 'under 18')
  await visit(page, at(0, 6, '09:05'))
  await tap(page, 'Yes, I’m 18 or over')
  await fine(page, 'topics')
  await tap(page, 'Next')
  await fine(page, 'before the first card')
  await tap(page, 'Plan my year')
  await expect(page.getByRole('button', { name: 'Use this plan' })).toBeVisible()
  await fine(page, 'plan')
  await page.getByRole('button', { name: /Week 1 · / }).click()
  await fine(page, 'week')
  await inFront(page, 'Choose a card')
  await fine(page, 'library')
  await inFront(page, /^No alcohol/)
  await fine(page, 'amount')
  await inFront(page, 'Put it in week 1')
  await expect(page.getByRole('status')).toContainText('No alcohol is in week 1.')
  await inFront(page, 'Move to another week')
  await fine(page, 'move')
  await inFront(page, 'Back')
  await inFront(page, 'Done')
  await inFront(page, 'Write your own card')
  await fine(page, 'write your own')
  await close(page)
  await tap(page, 'Use this plan')
  await fine(page, 'waiting, with a safety question')
  await tap(page, 'Answer the safety question')
  await fine(page, 'safety question')
  await inFront(page, 'Yes, or I’m not sure')
  await fine(page, 'safety advice')
  await inFront(page, 'Find support near me')
  await fine(page, 'support')
})

test('the running week, the other tabs and settings are readable for everyone', async ({ page }) => {
  test.slow()
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1])
  await fine(page, 'today, done')
  await tap(page, 'Card details')
  await fine(page, 'card details')
  await close(page)
  await visit(page, at(1, 4))
  await fine(page, 'today with open days')
  await tap(page, 'Tuesday')
  await fine(page, 'past day')
  await inFront(page, 'Back')
  await tap(page, 'Not today')
  await fine(page, 'not today')
  await close(page)
  await page.getByRole('button', { name: /Open boons and badges$/ }).click()
  await fine(page, 'boons')
  await front(page).getByRole('radio', { name: 'Health pause' }).check()
  await inFront(page, 'Pause for free')
  await expect(h1(page)).toHaveText('Paused')
  await fine(page, 'paused')
  await tap(page, 'Come back early')

  await tab(page, 'Cards')
  await fine(page, 'cards')
  await page.getByText('Filter', { exact: true }).click()
  await fine(page, 'cards with the filter open')
  await page.getByRole('button', { name: /Meditate \d/ }).click()
  await fine(page, 'one card')
  await inFront(page, 'Plan this card')
  await fine(page, 'which week')
  await close(page)
  await close(page)

  await tab(page, 'Year')
  await fine(page, 'year')
  await page.getByRole('button', { name: /^Week 5: / }).click({ button: 'right' })
  await fine(page, 'keep, change or remove')
  await close(page)
  await tab(page, 'Settings')
  await fine(page, 'settings')
  await page.getByText('Legal notice (Impressum)').click()
  await expect(page.getByText('Example Street 1')).toBeVisible()
  await fine(page, 'Impressum')
  for (const [row, where] of [
    [/^Support/, 'support'],
    [/^Reminders/, 'reminders'],
    [/^Usage counts/, 'usage counts'],
    [/^Privacy/, 'privacy'],
  ] as const) {
    await tap(page, row)
    await fine(page, where)
    await close(page)
  }
  await tap(page, 'Erase everything')
  await fine(page, 'erase')
})

test('the review and the saved cards are readable for everyone', async ({ page }) => {
  test.slow()
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1, 2, 3, 4, 5, 6, 7])
  await tap(page, 'Look back')
  await fine(page, 'review of a full week')
  await front(page).getByRole('radio', { name: 'Make it lighter or harder' }).check()
  await inFront(page, 'Make it lighter or harder')
  await front(page).getByRole('radio', { name: 'Your own' }).check()
  await fine(page, 'review, own amount')
  await inFront(page, 'Back')
  await front(page).getByRole('radio', { name: 'Keep going' }).check()
  await inFront(page, 'Keep going')
  await expect(front(page)).toHaveAccessibleName('That was a good week')
  await fine(page, 'after a good week')
  await close(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await visit(page, at(4, 2))
  await tap(page, 'Leave it')
  await tap(page, 'Look back')
  await fine(page, 'review of several weeks')
  await close(page)
  await tab(page, 'Year')
  await page.getByRole('button', { name: /^Saved for later/ }).click()
  await fine(page, 'saved for later')
})

/** Tabs forward until this has the focus, then presses the key. Fails if the keyboard cannot get there. */
async function keys(page: Page, target: Locator, key = 'Enter') {
  await expect(target).toBeVisible()
  for (let i = 0; i < 150; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return page.keyboard.press(key)
    await page.keyboard.press('Tab')
  }
  throw new Error(`The keyboard does not reach ${target}`)
}

/** A group of radios is one stop for Tab, and the arrows move inside it. */
async function pick(page: Page, group: Locator, radio: Locator) {
  await expect(radio).toBeVisible()
  const inGroup = () => group.evaluate((el) => el.contains(document.activeElement))
  for (let i = 0; i < 150 && !(await inGroup()); i++) await page.keyboard.press('Tab')
  for (let i = 0; i < 10 && !(await radio.isChecked()); i++) await page.keyboard.press('ArrowDown')
  await expect(radio).toBeChecked()
}

test('set-up, planning, a check-in and the review work with the keyboard alone', async ({ page }) => {
  test.slow()
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  await visit(page, at(0, 6, '09:00'))
  await keys(page, button('Yes, I’m 18 or over'))
  await keys(page, page.getByRole('checkbox', { name: 'Alcohol' }), 'Space')
  await keys(page, button('Next'))
  await keys(page, button('Plan my year'))
  await expect(button('Use this plan')).toBeVisible()

  await keys(page, button(/Week 1 · /))
  await keys(page, front(page).getByRole('button', { name: 'Choose a card' }))
  await keys(page, front(page).getByRole('button', { name: /^Meditate/ }))
  await keys(page, button('Put it in week 1'))
  await keys(page, front(page).getByRole('button', { name: 'Done', exact: true }))
  await expect(page.getByRole('dialog')).toHaveCount(1)
  // Escape closes the sheet, as a keyboard user expects.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await visit(page, at(1, 1))
  await keys(page, button('Done for today'))
  await expect(page.getByText('Done for today. See you tomorrow.')).toBeVisible()

  await playDays(page, 1, [2, 3, 4, 5, 6, 7])
  await visit(page, at(2, 1))
  await keys(page, button('Look back'))
  const next = front(page).getByRole('group', { name: 'What’s next?' })
  await pick(page, next, next.getByRole('radio', { name: 'Finish it' }))
  await pick(page, next, next.getByRole('radio', { name: 'Keep going' }))
  await keys(page, front(page).getByRole('button', { name: 'Keep going' }))
  await expect(front(page)).toHaveAccessibleName('That was a good week')
  await keys(page, front(page).getByRole('button', { name: 'Close' }))
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
