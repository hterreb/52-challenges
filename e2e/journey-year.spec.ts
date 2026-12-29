/**
 * A year in fast motion, with one card to start: full, covered, short, light and paused weeks, the second and third
 * card, the habit question, the year view and the next year.
 */
import type { Page } from '@playwright/test'
import {
  answerReview, at, axe, boons, checkInAll, chooseInWeek, expect, giveBoon, h1, openReview, passSafety, phoneOnly, planWeek, playDays,
  setUp, tab, tap, test, usePlan, visit,
} from './journey'

phoneOnly()

const WHOLE_WEEK = [1, 2, 3, 4, 5, 6, 7]
const CARD = 'Work out'

/** Sunday evening, or a later moment: looks back and returns what the review said. */
async function review(page: Page, when: string, answers?: Parameters<typeof answerReview>[1]) {
  await visit(page, when)
  await openReview(page)
  return (await answerReview(page, answers)).join('\n')
}

/** The review opens on the Sunday itself once every day is filled (D27). */
async function fullWeek(page: Page, week: number, answers?: Parameters<typeof answerReview>[1]) {
  await playDays(page, week, WHOLE_WEEK)
  await openReview(page)
  return (await answerReview(page, answers)).join('\n')
}

/** The older cards lie behind the front one as strips. */
const behind = (page: Page) => page.getByRole('button', { name: /Show this card\.?$/ })

test('a year: four good weeks, a second and a third card, a kept habit, and on into year two', async ({ page }) => {
  test.slow()
  await setUp(page, at(0, 7, '09:00'))
  await planWeek(page, 1, CARD)
  await planWeek(page, 3, 'Meditate')
  await usePlan(page)
  await passSafety(page)
  await giveBoon(page)

  await test.step('week 1 is full: a boon, and the card takes next week’s place (D25)', async () => {
    await playDays(page, 1, WHOLE_WEEK, 5)
    await expect(page.getByText('Your week is ready')).toBeVisible()
    await openReview(page)
    const said = (await answerReview(page)).join('\n')
    expect(said).toContain('4 workouts and 3 rest days. A boon is yours when you finish here.')
    await boons(page, 2)
  })

  await test.step('week 2 is covered with a boon, and the chosen card of week 3 moves on (D54)', async () => {
    await playDays(page, 2, [1])
    await playDays(page, 2, [3, 4, 5, 6, 7], 4)
    // All rest days are used, so only a boon can fill Tuesday.
    await tap(page, 'Use a boon')
    await expect(page.getByText('Covered. The day counts.')).toBeVisible()
    await boons(page, 1)
    await openReview(page)
    const said = (await answerReview(page)).join('\n')
    expect(said).toContain('Week covered. It counts.')
    expect(said).toMatch(/Meditate waits until Monday \d+ \w+/)
    await boons(page, 1)
  })

  await test.step('week 3 is short: nothing is taken away, and Meditate moves without a second notice (D55)', async () => {
    await playDays(page, 3, [1, 2])
    const said = await review(page, at(4, 1, '08:00'))
    expect(said).toContain('2 of 4 days done.')
    expect(said).toContain('Nothing is taken away. Your two good weeks still count.')
    expect(said).not.toContain('Meditate')
    await tab(page, 'Year')
    await expect(page.getByRole('region', { name: 'Coming cards' })).toContainText('Meditate')
    await tab(page, 'Today')
  })

  await test.step('week 4 goes light half way: it counts, and earns no boon (D4)', async () => {
    await playDays(page, 4, [1, 2])
    await tap(page, 'Card details')
    await tap(page, 'Switch to the light version')
    await expect(page.getByRole('status')).toHaveText('Light version it is.')
    await playDays(page, 4, [3, 4, 5, 6, 7])
    await openReview(page)
    const said = (await answerReview(page)).join('\n')
    expect(said).not.toContain('boon is yours')
    await boons(page, 1)
  })

  await test.step('week 5 is a holiday: one boon, and the week is neither good nor short (D28)', async () => {
    await visit(page, at(5, 1, '08:00'))
    await page.getByRole('button', { name: /Open boons and badges$/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Boons and badges' })
    await sheet.getByRole('radio', { name: 'Holiday pause' }).check()
    await sheet.getByRole('button', { name: 'Pause for 1 boon' }).click()
    await expect(h1(page)).toHaveText('Paused')
    await boons(page, 0)
    // A workout asks its safety question again after a pause (D32).
    await visit(page, at(6, 1, '08:00'))
    await passSafety(page)
    const said = await review(page, at(6, 1, '08:00'))
    expect(said).toContain('Paused. Nothing counts against you.')
  })

  await test.step('week 6 is the fourth good one: room for a second card', async () => {
    await expect(page.getByRole('img', { name: '3 of 10 good weeks. Kept at 10.' })).toBeVisible()
    const said = await fullWeek(page, 6, { add: true })
    expect(said).toContain(`${CARD} is steady.`)
    expect(said).toContain('There’s room for a second card')
    await visit(page, at(7, 1, '08:00'))
    await expect(behind(page)).toHaveCount(1)
  })

  await test.step('four good weeks of the second card: room for a third', async () => {
    for (const week of [7, 8, 9]) expect(await fullWeek(page, week)).not.toContain('There’s room for')
    expect(await fullWeek(page, 10, { add: true })).toContain('There’s room for a third card')
    await visit(page, at(11, 1, '08:00'))
    await expect(behind(page)).toHaveCount(2)
  })

  await test.step('a fourth card is not offered, also after four more good weeks', async () => {
    expect(await fullWeek(page, 11)).not.toContain('There’s room for')
  })

  await test.step('ten good weeks: the habit question, and below 3 nothing can be kept (D6)', async () => {
    const said = await fullWeek(page, 12, { habit: { score: 2, then: 'Give it more time' } })
    expect(said).toContain('without having to remember')
    // It comes back after two more good weeks, not before.
    expect(await fullWeek(page, 13)).not.toContain('without having to remember')
    await fullWeek(page, 14, { habit: { score: 4, then: 'Keep it as a habit' } })
    await visit(page, at(15, 1, '08:00'))
    await expect(behind(page)).toHaveCount(1)
    await tab(page, 'Year')
    await expect(page.getByRole('listitem').filter({ hasText: CARD }).filter({ hasText: 'Kept' }).first()).toBeVisible()
  })

  await test.step('cards that made room are saved for later', async () => {
    await page.getByRole('button', { name: /^Saved for later \(\d+\)$/ }).click()
    await expect(page.getByRole('dialog', { name: 'Saved for later' }).getByRole('listitem').first()).toBeVisible()
    await tap(page, 'Close')
  })

  await test.step('the badges, in the boons window', async () => {
    await tab(page, 'Today')
    await page.getByRole('button', { name: /Open boons and badges$/ }).click()
    const badges = page.getByRole('dialog', { name: 'Boons and badges' })
    for (const name of ['First full week', 'Steady', 'Kept', '13 weeks']) {
      await expect(badges.locator('.bn-badges:not(.bn-badges--open) li').filter({ hasText: name }).first()).toBeVisible()
    }
    await axe(page, 'boons and badges')
    await tap(page, 'Close')
    await tab(page, 'Year')
    await expect(page.getByRole('button', { name: /^Week \d+:/ })).toHaveCount(52)
    await axe(page, 'year with history')
  })

  await test.step('at the end of the year the next one is planned, and everything carries on (D63)', async () => {
    const said = await review(page, at(52, 3, '09:00'), { habit: { score: 1, then: 'Give it more time' } })
    expect(said).toMatch(/weeks to look back on/)
    await tab(page, 'Year')
    await expect(page.getByRole('radio', { name: '2028' })).toBeChecked()
    await expect(page.getByRole('button', { name: /^Week \d+: Recommended/ })).toHaveCount(52)
    await page.getByRole('button', { name: /^Week 10: Recommended/ }).click()
    await expect(page.getByRole('button', { name: 'Change this week' })).toBeVisible()
    await page.getByRole('button', { name: 'Change this week' }).click()
    await chooseInWeek(page, 10, 'Read')
    await tap(page, 'Done')

    await visit(page, at(53, 1, '20:00'))
    await expect(behind(page)).toHaveCount(1)
    await tab(page, 'Year')
    await expect(page.getByRole('radio', { name: '2028' })).toBeChecked()
    await expect(page.getByText('51 weeks left in 2028.')).toBeVisible()
    await expect(page.getByText('Week 1', { exact: true }).first()).toBeVisible()
    await tab(page, 'Today')
    await checkInAll(page)
  })
})
