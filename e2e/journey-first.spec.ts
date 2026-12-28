/** From the first visit to the first check-in, and the ways to plan the year at set-up (D22, D23). */
import { at, checkInAll, chooseInWeek, expect, h1, phoneOnly, planTitles, planWeek, setUp, tab, tap, test, usePlan, visit } from './journey'

phoneOnly()

test('on a Monday: the card is on the fourth screen, and a check-in is one tap from opening', async ({ page }) => {
  // Screen 1 is age, 2 topics, 3 the plan. Three taps, and the card is there.
  await setUp(page)
  await usePlan(page)
  await expect(h1(page)).toHaveText('Monday')
  await expect(page.getByRole('img', { name: /^Week 1\./ })).toBeVisible()

  await visit(page, at(1, 1, '20:00'))
  await tap(page, 'Done for today')
  await expect(page.getByText('Done. 1 of')).toBeVisible()
  // Still there after opening again.
  await visit(page, at(1, 1, '21:00'))
  await expect(page.getByText('Done for today. See you tomorrow.')).toBeVisible()
})

test('on a Wednesday: the first card waits for Monday', async ({ page }) => {
  await setUp(page, at(0, 3, '09:00'))
  const [first] = await planTitles(page)
  await usePlan(page)
  await expect(h1(page)).toHaveText('Starts Monday')
  await expect(page.getByText('Your first card starts on Monday 4 January.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Done for today/ })).toHaveCount(0)

  await visit(page, at(1, 1, '20:00'))
  await expect(h1(page)).toHaveText('Monday')
  await expect(page.getByRole('img', { name: new RegExp(`^Week 1\\. ${first}\\b`) })).toBeVisible()
  await tap(page, 'Done for today')
  await expect(page.getByText('Done. 1 of')).toBeVisible()
})

test('a plan left to chance: 52 cards, and no card twice while others are left', async ({ page }) => {
  await setUp(page)
  const titles = await planTitles(page)
  expect(titles).toHaveLength(52)
  // Nothing comes back before the other cards have had their turn.
  const firstRepeat = titles.findIndex((t, i) => titles.indexOf(t) < i)
  expect(firstRepeat, 'weeks before a card repeats').toBeGreaterThanOrEqual(35)
  for (const risky of ['No alcohol', 'Overnight fast', 'Smoke-free and vape-free']) expect(titles).not.toContain(risky)
})

test('set up on a Monday, the card that runs already can be swapped or chosen until its first check-in (D23)', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: /Week 1 · / }).click()
  const week = page.getByRole('dialog', { name: 'Week 1', exact: true })
  await expect(week.getByRole('button', { name: 'Swap for another card' })).toBeVisible()
  await expect(week.getByRole('button', { name: 'Move to another week' })).toHaveCount(0)
  await chooseInWeek(page, 1, 'Go for a walk')
  await week.getByRole('button', { name: 'Done', exact: true }).click()
  expect((await planTitles(page))[0]).toBe('Go for a walk')
  await usePlan(page)
  await expect(page.getByRole('img', { name: /^Week 1\. Go for a walk\b/ })).toBeVisible()
  await tap(page, 'Done for today')
  await expect(page.getByText('Done. 1 of')).toBeVisible()

  await tab(page, 'Year')
  await expect(page.getByRole('region', { name: /^Week 1:/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Change this week' })).toHaveCount(0)
})

test('a plan chosen week by week keeps every choice', async ({ page }) => {
  await setUp(page, at(0, 3, '09:00'))
  const wanted = ['Go for a walk', 'Meditate', 'Write a journal', 'Tidy up', 'Eat vegetables', 'No impulse buys']
  for (const [i, title] of wanted.entries()) await planWeek(page, i + 1, title)
  expect((await planTitles(page)).slice(0, wanted.length)).toEqual(wanted)
  await usePlan(page)
  await tab(page, 'Year')
  const coming = page.getByRole('region', { name: 'Coming cards' }).getByRole('button')
  for (const [i, title] of wanted.slice(0, 3).entries()) await expect(coming.nth(i)).toContainText(title)
})

test('a mixed plan: chosen weeks stay, the same card twice is kept, the rest stays filled', async ({ page }) => {
  await setUp(page, at(0, 3, '09:00'))
  const before = await planTitles(page)
  // The first week, one in the middle and the last one, and one card twice.
  await planWeek(page, 1, 'Meditate')
  await planWeek(page, 26, 'Go for a walk')
  await planWeek(page, 52, 'Meditate')
  const after = await planTitles(page)
  expect(after).toHaveLength(52)
  expect([after[0], after[25], after[51]]).toEqual(['Meditate', 'Go for a walk', 'Meditate'])

  // Choosing in one week does not throw away what chance put into the others, except to avoid a repeat.
  const changed = after.filter((t, i) => t !== before[i]).length
  expect(changed, 'weeks that changed').toBeLessThanOrEqual(12)

  // Swapping gives another card, and the plan stays full.
  await page.getByRole('button', { name: /Week 2 · / }).click()
  const week = page.getByRole('dialog', { name: 'Week 2', exact: true })
  const was = (await week.getByRole('img').first().getAttribute('aria-label'))!
  await week.getByRole('button', { name: 'Swap for another card' }).click()
  await expect(week.getByRole('img').first()).not.toHaveAttribute('aria-label', was)
  await chooseInWeek(page, 2, 'Read')
  await week.getByRole('button', { name: 'Done', exact: true }).click()
  expect((await planTitles(page))[1]).toBe('Read')
})
