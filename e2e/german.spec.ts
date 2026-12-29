/** The app in German (D79): from set-up to a finished week. No English word may be left on the way. */
import { at, axe, expect, h1, phoneOnly, test, visit } from './journey'
import type { Page } from '@playwright/test'

phoneOnly()
test.use({ locale: 'de-DE' })

const tap = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).click()
const tab = (page: Page, name: 'Heute' | 'Karten' | 'Jahr') => page.getByRole('navigation').getByRole('button', { name, exact: true }).click()

/** Everything a person can read or hear on the screen, tested for common English words. */
async function onlyGerman(page: Page, name: string) {
  const words = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('[aria-label], [placeholder], [title]')].flatMap((e) =>
      ['aria-label', 'placeholder', 'title'].map((a) => e.getAttribute(a) ?? ''))
    return [document.body.innerText, ...labels].join('\n')
  })
  const english = /\b(the|your|you|and|is|are|with|week|weeks|day|days|card|cards|today|done|to|for|of|good|choose|light|settings|every|not|minutes?|hours?)\b/i
  expect.soft(words.split('\n').filter((line) => english.test(line)), name).toEqual([])
  expect.soft(words, name).not.toMatch(/\{\w+\}|undefined|\|theme/)
  await axe(page, name)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
}

test('a first week, all in German', async ({ page }) => {
  test.slow()
  await visit(page, at(1, 1, '08:00'))
  await expect(h1(page)).toHaveText('Bist du 18 oder älter?')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await onlyGerman(page, 'de-age')
  await tap(page, 'Ja, ich bin 18 oder älter')
  await onlyGerman(page, 'de-topics')
  await tap(page, 'Weiter')
  await onlyGerman(page, 'de-reminders')
  await tap(page, 'Mein Jahr planen')
  const plan = page.getByRole('dialog', { name: 'Dein Jahr planen' })
  await expect(plan.getByRole('listitem')).toHaveCount(52)
  await onlyGerman(page, 'de-plan')
  await plan.getByRole('button', { name: /Woche 1 · / }).click()
  await tap(page, 'Eine Karte wählen')
  await onlyGerman(page, 'de-choose')
  await page.getByRole('dialog', { name: 'Für Woche 1 wählen' }).getByRole('button', { name: /^Spazieren gehen\b/ }).click()
  await onlyGerman(page, 'de-amount')
  await tap(page, 'In Woche 1 legen')
  await tap(page, 'Fertig')
  await tap(page, 'Diesen Plan nehmen')
  await expect(h1(page)).toHaveText('Montag')
  await onlyGerman(page, 'de-today')

  await tab(page, 'Karten')
  // The search reads the German titles.
  await page.getByRole('searchbox').fill('Tagebuch')
  await expect(page.getByRole('button', { name: /Tagebuch schreiben/ })).toBeVisible()
  await onlyGerman(page, 'de-cards')
  await tab(page, 'Jahr')
  await onlyGerman(page, 'de-year')
  await tap(page, 'Einstellungen')
  await onlyGerman(page, 'de-settings')
  await tap(page, 'Datenschutz')
  await onlyGerman(page, 'de-privacy')

  await visit(page, at(1, 1))
  await tap(page, 'Für heute erledigt')
  await expect(page.getByText('Erledigt. 1 von 7.')).toBeVisible()
  await onlyGerman(page, 'de-done')
  await visit(page, at(2, 1))
  await onlyGerman(page, 'de-review-waiting')
  await tap(page, 'Reflektieren')
  await onlyGerman(page, 'de-review')
})

test('every sheet, in German', async ({ page }) => {
  test.slow()
  await visit(page, at(1, 1, '08:00'))
  for (const name of ['Ja, ich bin 18 oder älter', 'Weiter', 'Mein Jahr planen']) await tap(page, name)
  await page.getByRole('button', { name: /Woche 1 · / }).click()
  await tap(page, 'Eine Karte wählen')
  await page.getByRole('dialog', { name: 'Für Woche 1 wählen' }).getByRole('button', { name: /^Trainieren\b/ }).click()
  await tap(page, 'In Woche 1 legen')
  await onlyGerman(page, 'de-week')
  await tap(page, 'Fertig')
  await tap(page, 'Diesen Plan nehmen')
  const run = 'run:2027-01-04:lib:work-out'
  const sheets = [
    'boons', 'own', 'support', 'usage', 'reminders', 'saved', 'sync', 'drive', `safety&param=${run}`, `run&param=${run}`, `swap&param=${run}`,
    `notToday&param=${run}`, 'card&param=lib:morning-stretch', 'card&param=lib:overnight-fast', 'week&param=2027-03-01',
    'people', 'people&param=new', 'outings', 'outings&param=new', 'goodWeek&param=1:1', 'goodWeek&param=2:0', 'privacy',
  ]
  for (const sheet of sheets) {
    await visit(page, at(1, 3), `&sheet=${sheet}`)
    await expect(page.getByRole('dialog'), sheet).toBeVisible()
    await onlyGerman(page, `de-${sheet.replace(/&param=.*:/, '-')}`)
  }
})
