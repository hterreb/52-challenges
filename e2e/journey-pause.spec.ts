/** Holiday and health pauses (D28, D32, D33). */
import type { Page } from '@playwright/test'
import {
  answerReview, at, boons, checkInAll, expect, giveBoon, h1, openReview, passSafety, phoneOnly, playDays, setUp, planWeek, startWith,
  startWorkouts, tab, tap, test, usePlan, visit,
} from './journey'

phoneOnly()

async function pause(page: Page, kind: 'Holiday' | 'Health', from: string, backOn?: string) {
  await page.getByRole('button', { name: /Open boons and badges$/ }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Boons and badges' })
  await sheet.getByRole('radio', { name: `${kind} pause` }).check()
  await sheet.getByLabel('From').fill(from.slice(0, 10))
  if (backOn) await sheet.getByLabel('Back on').fill(backOn.slice(0, 10))
  await sheet.getByRole('button', { name: /^Pause( for (free|\d boons?))?$/ }).click()
  await expect(sheet).toHaveCount(0)
}

test('a holiday over a week boundary: one boon, and a week that reached its goal counts, without a boon (D28, D48)', async ({ page }) => {
  await startWorkouts(page)
  await giveBoon(page)
  await playDays(page, 1, [1, 2, 3, 4])
  await visit(page, at(1, 5, '08:00'))
  await pause(page, 'Holiday', at(1, 5), at(2, 2))
  await expect(h1(page)).toHaveText('Paused')
  await expect(page.getByText('Paused until Tuesday 12 January. No reminders until then')).toBeVisible()
  await boons(page, 0)

  await visit(page, at(2, 2))
  await expect(h1(page)).toHaveText('Tuesday')
  // A workout asks its safety question again after a pause (D32).
  await passSafety(page)
  await openReview(page)
  const said = (await answerReview(page)).join('\n')
  // Four workouts were the goal, and the paused days count as rest days.
  expect(said).toContain('4 workouts and 3 rest days. It counts. A week with a paused day earns no boon.')
  await boons(page, 0)
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
})

test('a long holiday costs two boons, and one comes back when it ends within seven days', async ({ page }) => {
  await startWith(page, 'Go for a walk')
  await giveBoon(page)
  await playDays(page, 1, [1, 2, 3, 4, 5, 6, 7])
  await openReview(page)
  await answerReview(page)
  await boons(page, 2)
  await visit(page, at(2, 1, '08:00'))
  await pause(page, 'Holiday', at(2, 1), at(3, 5))
  await boons(page, 0)

  await visit(page, at(2, 3))
  await page.getByRole('button', { name: /Open boons and badges$/ }).click()
  await expect(page.getByRole('dialog').getByText('Come back now and 1 boon comes back.')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await tap(page, 'Come back early')
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
  await boons(page, 1)
})

test('a health pause: free, ended early, then the safety question and the light suggestion (D32, D33)', async ({ page }) => {
  await setUp(page, at(0, 6, '09:00'))
  await planWeek(page, 1, 'Overnight fast')
  await usePlan(page)
  await passSafety(page)

  await playDays(page, 1, [1])
  await visit(page, at(1, 2, '08:00'))
  // No end date: as long as it takes.
  await pause(page, 'Health', at(1, 2))
  await expect(page.getByText('Paused for as long as you need.')).toBeVisible()
  await boons(page, 0)
  await expect(page.getByRole('button', { name: /^Done for today/ })).toHaveCount(0)

  await visit(page, at(1, 4))
  await tap(page, 'Come back early')
  await expect(page.getByText('Answer the safety question first. Then you can check in.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Done for today' })).toHaveCount(0)
  // Also after opening the app again.
  await visit(page, at(1, 4, '20:30'))
  await tap(page, 'Answer the safety question')
  await expect(page.getByRole('dialog', { name: 'Welcome back' })).toBeVisible()
  await tap(page, 'None of these. I know the risk')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await expect(page.getByText('A lighter first week helps: 12 hours, such as 7 pm to 7 am. This week then earns no boon.')).toBeVisible()
  await tap(page, 'Go lighter')
  await expect(page.getByRole('img', { name: /12 hours, such as 7 pm to 7 am/ })).toBeVisible()
  await checkInAll(page)
})

test('nothing checked in yet after a pause: the lighter week costs nothing (D33, D52)', async ({ page }) => {
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1])
  await visit(page, at(1, 2, '08:00'))
  await pause(page, 'Health', at(1, 2), at(2, 1))
  await visit(page, at(2, 1))
  const leave = page.getByRole('button', { name: /^Leave (it|them)$/ })
  const offer = page.getByText('A lighter first week helps')
  await expect(leave.or(offer).or(page.getByRole('button', { name: 'Look back' })).first()).toBeVisible()
  await openReview(page)
  await answerReview(page)
  await expect(offer).toContainText('10 minutes.')
  await expect(offer).not.toContainText('earns no boon')
})

test('a pause planned for later can be cancelled, or starts by itself; a whole week saves its card (D28)', async ({ page }) => {
  await startWith(page, 'Go for a walk')
  await giveBoon(page)
  await pause(page, 'Holiday', at(1, 4), at(1, 6))
  await boons(page, 0)
  // Today is not paused yet.
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
  await page.getByRole('button', { name: /Open boons and badges$/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Boons and badges' })
  await expect(sheet.getByText('Planned from Thursday 7 January until Saturday 9 January.')).toBeVisible()
  await sheet.getByRole('button', { name: 'Cancel this pause' }).click()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await boons(page, 1)

  // A health pause for a later day, over all of week 2.
  await pause(page, 'Health', at(1, 6), at(3, 1))
  await visit(page, at(1, 5))
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
  await visit(page, at(1, 6))
  await expect(h1(page)).toHaveText('Paused')
  await visit(page, at(3, 1))
  await openReview(page)
  await answerReview(page)
  await tab(page, 'Year')
  // The walk carries on, so the card planned for the paused week is not lost.
  await expect(page.getByRole('button', { name: /^Saved for later \(\d+\)$/ })).toBeVisible()
})
