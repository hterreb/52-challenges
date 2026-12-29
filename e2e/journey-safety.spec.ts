/** Safety checks (D8, D24, D54, D55), and that no answer is kept anywhere. */
import type { Page } from '@playwright/test'
import {
  answerReview, at, axe, checkInAll, everythingStored, expect, h1, openReview, phoneOnly, planTitles, planWeek, setUp, tab, tap, test, usePlan, visit,
} from './journey'

phoneOnly()

/** Words of the questions, the buttons and the advice. None may end up on the device. */
const ANSWER = /suitable|not sure|none of these|answerSafety|shaking|seizure|pregnan|doctor|eating disorder|diabet|heart|symptom/i

const ask = (page: Page) => page.getByRole('button', { name: 'Answer the safety question' })
const closed = (page: Page) => expect(page.getByRole('dialog')).toHaveCount(0)

async function chosenFor1(page: Page, title: string) {
  await setUp(page, at(0, 6, '09:00'))
  await planWeek(page, 1, title)
  await usePlan(page)
}

for (const [card, advice, blocks] of [
  ['No alcohol', 'Talk to a doctor first', true],
  ['Overnight fast', 'This one isn’t for you', true],
  ['Strength training', 'Speak to a doctor first', false],
] as const) {
  test(`${card} asks first, and “Yes, or I’m not sure” ${blocks ? 'hides it and shows help' : 'only advises'}`, async ({ page }) => {
    const said: string[] = []
    page.on('console', (m) => said.push(m.text()))
    await chosenFor1(page, card)
    await expect(page.getByText('There’s a short question before it starts.')).toBeVisible()
    await ask(page).click()
    await tap(page, 'Yes, or I’m not sure')
    await expect(page.getByRole('heading', { name: advice })).toBeVisible()
    // Read now, with the advice still open, and again once it is gone.
    const open = await everythingStored(page)
    if (blocks) {
      await expect(page.getByRole('button', { name: 'Find support near me' })).toBeVisible()
      await tap(page, 'Choose another card')
      // The week opens, with another card in it already.
      const week = page.getByRole('dialog', { name: 'Week 1', exact: true })
      await expect(week.getByRole('img').first()).not.toHaveAttribute('aria-label', new RegExp(card))
      await tap(page, 'Done')
      await closed(page)
      await visit(page, at(1, 1))
      await expect(page.getByRole('img', { name: new RegExp(card) })).toHaveCount(0)
      await tab(page, 'Cards')
      await page.getByRole('button', { name: /^Hidden|hidden/i }).or(page.getByText(/hidden/i)).first().waitFor()
    } else {
      await tap(page, 'Take this card')
      await closed(page)
      await visit(page, at(1, 1))
      await expect(page.getByRole('img', { name: new RegExp(card) })).toBeVisible()
    }
    const kept = open + (await everythingStored(page)) + page.url() + said.join()
    expect(kept.match(ANSWER)?.[0], 'a trace of the answer').toBeUndefined()
  })
}

test('a card chosen in its own week waits for the answer before the first check-in (D23, D32)', async ({ page }) => {
  await setUp(page, at(1, 1))
  await planWeek(page, 1, 'No alcohol')
  await usePlan(page)
  await expect(page.getByText('Answer the safety question first. Then you can check in.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Done for today' })).toHaveCount(0)
  await ask(page).click()
  await expect(page.getByText('Your first check-in waits for the answer.')).toBeVisible()
  await tap(page, 'None of these. I know the risk')
  await closed(page)
  await tap(page, 'Done for today')
  await expect(page.getByText('Done. 1 of')).toBeVisible()
  expect((await everythingStored(page)).match(ANSWER)?.[0]).toBeUndefined()
})

test('smoke-free asks nothing: it points to help and starts', async ({ page }) => {
  await chosenFor1(page, 'Smoke-free and vape-free')
  await ask(page).click()
  await expect(page.getByRole('dialog').getByRole('link').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Yes, or I’m not sure' })).toHaveCount(0)
  await tap(page, 'Take this card')
  await closed(page)
  await visit(page, at(1, 1))
  await expect(page.getByRole('img', { name: /Smoke-free/ })).toBeVisible()
})

test('“None of these” lets the card start, and the answer itself is not kept', async ({ page }) => {
  const said: string[] = []
  page.on('console', (m) => said.push(m.text()))
  await chosenFor1(page, 'No alcohol')
  await ask(page).click()
  await tap(page, 'None of these. I know the risk')
  await closed(page)
  await visit(page, at(1, 1))
  await expect(page.getByRole('img', { name: /No alcohol/ })).toBeVisible()
  expect(((await everythingStored(page)) + said.join()).match(ANSWER)?.[0]).toBeUndefined()
})

test('an unanswered question gives the week to another card, and stops after two weeks (D24, D55)', async ({ page }) => {
  await chosenFor1(page, 'No alcohol')
  await visit(page, at(1, 1))
  // Another card runs, and the chosen one waits for the next week that chance filled.
  await expect(h1(page)).toHaveText('Monday')
  await expect(page.getByRole('img', { name: /No alcohol/ })).toHaveCount(0)
  // The card that runs instead may first need a detail (D40), which comes before the question on Today.
  await checkInAll(page)
  await expect(ask(page)).toBeVisible()

  await visit(page, at(3, 1))
  // The two weeks behind are looked back on first, so that nothing hides the question.
  await openReview(page)
  await answerReview(page)
  await expect(ask(page)).toHaveCount(0)
  await tab(page, 'Year')
  await page.getByRole('button', { name: /^Saved for later/ }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /^No alcohol/ })).toBeVisible()

  // Planned again, it is asked again.
  await page.getByRole('dialog').getByRole('button', { name: /^No alcohol/ }).click()
  await page.getByRole('dialog').last().getByRole('button', { name: /^Week 4 · / }).click()
  await tap(page, 'Put it in week 4')
  await expect(page.getByRole('status')).toContainText('There’s a short safety check before its Monday.')
  await tap(page, 'Close')
  await closed(page)
  await tab(page, 'Today')
  await expect(ask(page)).toBeVisible()
})

test('your own card with a fasting word gets the same check, and a 16-hour fast cannot be saved (D8)', async ({ page }) => {
  await setUp(page, at(0, 6, '09:00'))
  const write = async (title: string, standard: string) => {
    await page.getByLabel('What will you do, or go without?').fill(title)
    await page.getByRole('textbox', { name: 'Standard' }).fill(standard)
    await page.getByRole('textbox', { name: 'Light' }).fill('Weekdays')
    await tap(page, 'Save card')
  }
  await tap(page, 'Write your own card')
  for (const [title, standard] of [
    ['Fast for 16 hours', 'Every day'],
    ['Evening fast', 'From 8 pm to 12 noon'],
    ['16:8 fasting', 'Every day'],
  ]) {
    await write(title!, standard!)
    await expect(page.getByRole('alert')).toContainText('12 hours is the most')
  }
  await write('Morning fast', 'Until 9 am')
  await page.getByRole('dialog', { name: 'Plan Morning fast' }).getByRole('button', { name: /^Week 1 · / }).click()
  await tap(page, 'Put it in week 1')
  await usePlan(page)
  await expect(page.getByText('Next week: Morning fast')).toBeVisible()
  await ask(page).click()
  await tap(page, 'Yes, or I’m not sure')
  await expect(page.getByRole('heading', { name: 'This one isn’t for you' })).toBeVisible()
  const stored = await everythingStored(page)
  expect(stored).not.toContain('16 hours')
  expect(stored.match(ANSWER)?.[0]).toBeUndefined()
})

test('chance can plan a card with a safety check, but it does not start without an answer (D73)', async ({ page }) => {
  test.slow()
  await setUp(page, at(0, 6, '09:00'))
  await page.getByRole('button', { name: /Week 1 · / }).click()
  const week = page.getByRole('dialog', { name: 'Week 1', exact: true })
  const answer = week.getByRole('button', { name: /I know the risk|Take this card/ })
  for (let i = 0; i < 85 && !(await answer.isVisible()); i++) {
    const before = await week.innerText()
    await tap(page, 'Swap for another card')
    await expect.poll(() => week.innerText()).not.toBe(before)
  }
  // The swap asks at once (D82). Leaving without an answer keeps the card in the plan, and the question open.
  await expect(answer).toBeVisible()
  const title = await week.getByRole('heading', { level: 3 }).innerText()
  await axe(page, 'the check after a swap')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/swap-check.png` })
  await week.getByRole('button', { name: 'Close' }).click()
  await usePlan(page)

  await expect(page.getByText(`Next week: ${title}`)).toBeVisible()
  await ask(page).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /I know the risk|Take this card/ })).toBeVisible()
  await tap(page, 'Ask me later')
  await closed(page)

  // Another card runs, and the app asks no more.
  await visit(page, at(1, 1))
  await expect(page.getByRole('img', { name: /^Week 1\./ })).toBeVisible()
  await expect(page.getByRole('img', { name: new RegExp(title) })).toHaveCount(0)
  await checkInAll(page)
  await expect(ask(page)).toHaveCount(0)
})
