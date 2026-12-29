/** Past days, rest days, boons and their limits (D3, D47, D48), and when the review opens and applies (D27, D52). */
import type { Page } from '@playwright/test'
import {
  answerReview, at, boons, checkInAll, expect, giveBoon, h1, openReview, phoneOnly, planWeek, playDays, setUp, startWith, startWorkouts, tab, tap,
  test, usePlan, visit,
} from './journey'

phoneOnly()

/** Fills every open day of this week that Today lists, one sheet after the other. */
async function fillOpenDays(page: Page) {
  const show = page.getByRole('button', { name: 'Show the days' })
  const day = page.getByRole('button', { name: /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Yesterday)$/ })
  await expect(show.or(day).first()).toBeVisible()
  if (await show.isVisible()) await show.click()
  // The last two have their own notice.
  const last = page.getByRole('button', { name: 'I did it' })
  while ((await day.count()) || (await last.count())) {
    if (await day.count()) {
      const before = await day.count()
      await day.first().click()
      const sheet = page.getByRole('dialog')
      await sheet.getByRole('button', { name: 'I did it' }).click()
      await sheet.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(sheet).toHaveCount(0)
      await expect.poll(() => day.count()).toBeLessThan(before)
    } else {
      await last.click()
      await expect(last).toHaveCount(0)
    }
    if (await show.isVisible()) await show.click()
  }
}

/** The whole week, filled in on Sunday evening. */
async function fillOnSunday(page: Page, week: number) {
  await visit(page, at(week, 7))
  await checkInAll(page)
  // The review shows without opening the app again.
  await fillOpenDays(page)
}

async function closeWeek(page: Page) {
  await openReview(page)
  return (await answerReview(page)).join('\n')
}

/** In the boons window since D90. */
async function badges(page: Page) {
  await page.getByRole('button', { name: /Open boons and badges$/ }).click()
  const said = await page.getByRole('dialog', { name: 'Boons and badges' }).getByRole('heading', { name: /^\d+ badges?$/ }).innerText()
  await tap(page, 'Close')
  return said
}

test('no boon and no badge before the review, and never more than four boons (D48)', async ({ page }) => {
  test.slow()
  await startWith(page, 'Go for a walk')
  await boons(page, 0)

  for (const week of [1, 2, 3, 4, 5]) {
    const before = week - 1
    await fillOnSunday(page, week)
    // Every day is filled, but nothing is given yet.
    await expect(page.getByText('Your week is ready')).toBeVisible()
    await boons(page, before)
    if (week === 1) {
      expect(await badges(page)).toBe('0 badges')
    }
    const said = await closeWeek(page)
    if (week === 5) expect(said).toContain('You’re holding four, the most you can.')
    await boons(page, Math.min(4, before + 1))
  }
  expect(await badges(page)).not.toBe('0 badges')

  await test.step('boons cover two days of a week, and no third', async () => {
    await visit(page, at(6, 4))
    await checkInAll(page)
    await page.getByRole('button', { name: /Open boons and badges$/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Boons and badges' })
    const covers = sheet.getByRole('radio', { name: /^Cover / })
    await expect(covers).toHaveCount(3)
    for (const left of [3, 2]) {
      await covers.first().check()
      await sheet.getByRole('button', { name: 'Cover for 1 boon' }).click()
      await expect(sheet.getByRole('img', { name: `${left} of 4 boons` })).toBeVisible()
    }
    await expect(covers).toHaveCount(0)
    await expect(sheet.getByText('No missed day needs covering right now.')).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()
    // The third day can still be checked in, and only that.
    await expect(page.getByRole('button', { name: 'Use a boon' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'I did it' })).toBeVisible()
  })
})

test('past days stay open until the review, and a boon waits for the rest days (D47)', async ({ page }) => {
  await startWorkouts(page)
  await giveBoon(page)
  await playDays(page, 1, [1])

  await test.step('with rest days left, no boon is offered', async () => {
    await visit(page, at(1, 4))
    await expect(page.getByText('Tuesday and Yesterday are open')).toBeVisible()
    await tap(page, 'Tuesday')
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('button', { name: 'Rest day' })).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'Use a boon' })).toHaveCount(0)
    await sheet.getByRole('button', { name: 'Back' }).click()
  })

  await test.step('the rest days are used up, and then the boon covers an active day', async () => {
    await playDays(page, 1, [4, 5, 6, 7], 4)
    // Monday and Sunday are the only active days so far: Tuesday and Wednesday are open.
    await tap(page, 'Tuesday')
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('button', { name: 'Rest day' })).toHaveCount(0)
    await sheet.getByRole('button', { name: 'Use a boon' }).click()
    await expect(sheet).toHaveCount(0)
    await boons(page, 0)
    // None left: the last open day can be checked in, not covered.
    await expect(page.getByText('Wednesday is open')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Use a boon' })).toHaveCount(0)
    await page.getByRole('button', { name: /Open boons and badges$/ }).click()
    await expect(page.getByRole('dialog').getByRole('radio', { name: /^Cover / })).toHaveCount(0)
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  })

  await test.step('two weeks later the day is still open, in the review', async () => {
    await visit(page, at(3, 3))
    await openReview(page)
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('button', { name: 'Show the days' }).click()
    await sheet.getByRole('button', { name: 'Wednesday 6 January' }).click()
    const past = page.getByRole('dialog', { name: 'Wednesday 6 January' })
    await past.getByRole('button', { name: 'I did it' }).click()
    await past.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(sheet.getByText('3 of 4 days')).toHaveCount(0)
  })
})

test('on Sunday the review opens only once all seven days are filled (D27)', async ({ page }) => {
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1, 2, 3, 4, 5, 6])
  await visit(page, at(1, 7, '09:00'))
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Look back' })).toHaveCount(0)
  await tap(page, 'Done for today')
  await expect(page.getByText('Your week is ready')).toBeVisible()
  await visit(page, at(2, 1))
  await expect(page.getByText('Last week is ready')).toBeVisible()
  expect(await closeWeek(page)).toContain('All 7 days done.')
})

test('a short Sunday waits for Monday', async ({ page }) => {
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1, 7])
  await expect(page.getByRole('button', { name: 'Look back' })).toHaveCount(0)
  await visit(page, at(2, 1, '00:05'))
  await expect(page.getByText('Last week is ready')).toBeAttached()
})

for (const checked of [false, true]) {
  test(`finished on a Wednesday ${checked ? 'with' : 'without'} a check-in in the new week (D52)`, async ({ page }) => {
    // Week 2 is chosen too: chance may have put a walk there, which would start as this one leaves.
    await setUp(page, at(0, 7, '09:00'))
    await planWeek(page, 1, 'Go for a walk')
    await planWeek(page, 2, 'Read')
    await usePlan(page)
    await playDays(page, 1, [1, 2])
    await visit(page, at(2, 3))
    if (checked) await checkInAll(page)
    await openReview(page)
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('radio', { name: 'Finish it' }).check()
    await sheet.getByRole('button', { name: 'Finish it' }).click()
    await expect(sheet).toHaveCount(0)
    const walk = page.getByRole('img', { name: /^Week \d+\. Go for a walk/ })
    if (checked) {
      // This week goes on as it was, and the card leaves on Monday.
      await expect(walk).toBeVisible()
      await expect(page.getByText('Done for today. See you tomorrow.')).toBeVisible()
      await visit(page, at(3, 1))
      await expect(h1(page)).toHaveText('Monday')
      await expect(walk).toHaveCount(0)
    } else {
      // The card leaves at once. No check-in is thrown away, because there was none.
      await expect(walk).toHaveCount(0).catch(async (e) => {
        console.log('DEBUG', await page.evaluate(async () => {
          const db = await new Promise<IDBDatabase>((d) => { const q = indexedDB.open('fifty-two'); q.onsuccess = () => d(q.result) })
          const all = (t: string) => new Promise((d) => { const q = db.transaction(t).objectStore(t).getAll(); q.onsuccess = () => d(q.result) })
          return JSON.stringify([await all('runs'), await all('weeks'), await all('runWeeks'), (await all('checkIns') as any).map((c: any) => c.date), document.body.innerText])
        }))
        throw e
      })
    }
  })

  test(`a lighter amount chosen on a Wednesday ${checked ? 'with' : 'without'} a check-in (D52)`, async ({ page }) => {
    await startWith(page, 'Go for a walk')
    await playDays(page, 1, [1, 2])
    await visit(page, at(2, 3))
    if (checked) await checkInAll(page)
    await openReview(page)
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('radio', { name: 'Go lighter' }).check()
    await sheet.getByRole('button', { name: 'Go lighter' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(page.getByRole('img', { name: new RegExp(`Go for a walk,? ${checked ? '20' : '10'} minutes`) })).toBeVisible()
    await visit(page, at(3, 1))
    await expect(page.getByRole('img', { name: /Go for a walk,? 10 minutes/ })).toBeVisible()
  })
}

test('after four weeks away there is one review, and nothing is taken away', async ({ page }) => {
  await startWith(page, 'Go for a walk')
  await playDays(page, 1, [1, 2, 3, 4, 5, 6, 7])
  await visit(page, at(6, 2))
  // Yesterday comes first, and the review waits behind it.
  await tap(page, 'Leave it')
  await expect(page.getByText(/^(Four|Five) weeks are ready$/)).toBeVisible()
  const said = await closeWeek(page)
  expect(said).toContain('Empty: nothing checked in')
  expect(said).toContain('Your good week still counts.')
  await boons(page, 1)
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
})
