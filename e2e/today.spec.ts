import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { engine } from '../src/domain/engine'
import type { AppState } from '../src/domain/types'
import { withCard } from '../src/test/withCard'

test.skip(({ isMobile }) => !isMobile, 'The phone layout.')

const at = (day: number, time = '20:00') => `2027-01-${String(3 + day).padStart(2, '0')}T${time}`

/** A set-up person with these cards, built by the real rules. Monday 4 January 2027 is day 1. */
function stateWith(challenges: string[]): AppState {
  const sunday = new Date(at(0))
  let state = engine.initialState(sunday)
  const result = engine.reduce(state, { type: 'completeSetup', hiddenTopics: [], country: 'GB', seed: 1 }, sunday)
  if (!result.ok) throw new Error(result.reason)
  state = engine.apply(state, result.changes)
  for (const id of challenges) state = withCard(state, id, new Date(at(1, '08:00')), { cue: { text: 'After lunch' } }).state
  return state
}

/** Puts that state on the device and opens the app at `now`. */
async function open(page: Page, challenges: string[], now: string, change?: (state: AppState) => void) {
  await page.goto(`/?now=${now}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const state = stateWith(challenges)
  change?.(state)
  const { settings, ...tables } = state
  await page.evaluate(async (tables) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('fifty-two')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const write = db.transaction(Object.keys(tables), 'readwrite')
    for (const [name, records] of Object.entries(tables)) for (const record of records) write.objectStore(name).put(record)
    await new Promise((resolve) => (write.oncomplete = resolve))
    db.close()
  }, { ...tables, settings: [settings] })
  await page.reload()
}

/** Wholly on the first screen, above the bottom bar. */
async function reachable(page: Page, name: string | RegExp) {
  // Text is wider in the fallback font.
  await page.evaluate(() => document.fonts.ready)
  const button = (await page.getByRole('button', { name }).boundingBox())!
  const bar = (await page.getByRole('navigation').boundingBox())!
  expect(button.y + button.height, String(name)).toBeLessThanOrEqual(bar.y)
}

async function accessible(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations, colorScheme).toEqual([])
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

async function noSidewaysScroll(page: Page) {
  const wide = () =>
    page.evaluate(() => {
      const box = document.querySelector('dialog[open]') ?? document.documentElement
      return box.scrollWidth - box.clientWidth
    })
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 360, height: 800 })
  expect(await wide(), 'at 360 px').toBeLessThanOrEqual(0)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  expect(await wide(), 'at 200% text').toBeLessThanOrEqual(0)
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await page.setViewportSize(size)
}

/** For looking at, when SHOTS names a folder. */
async function shot(page: Page, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

test('one tap checks in, and the card has its details behind it', async ({ page }) => {
  await open(page, ['lib:walk'], at(1))
  await expect(page.getByRole('heading', { level: 1, name: 'Monday' })).toBeVisible()
  await shot(page, 'today')
  await reachable(page, 'Done for today')
  await accessible(page)
  await noSidewaysScroll(page)

  await page.getByRole('button', { name: 'Done for today' }).click()
  await expect(page.getByText('Done. 1 of 7.')).toBeVisible()
  await expect(page.getByText('Done for today. See you tomorrow.')).toBeVisible()
  await shot(page, 'done')
  await accessible(page)

  await page.getByRole('button', { name: 'Card details' }).click()
  await expect(page.getByRole('dialog', { name: 'Card details' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'How much' })).toBeVisible()
  await shot(page, 'details')
  await accessible(page)
  await noSidewaysScroll(page)
  // The phone's back button closes the sheet.
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a check-in in one tab shows in another one', async ({ page, context }) => {
  await open(page, ['lib:walk'], at(1))
  const other = await context.newPage()
  await other.goto(`/?now=${at(1)}`)
  await expect(other.getByRole('button', { name: 'Done for today' })).toBeVisible()
  await page.getByRole('button', { name: 'Done for today' }).click()
  await expect(other.getByText('Done for today. See you tomorrow.')).toBeVisible()
})

test('the day after a miss offers a way on without blocking today', async ({ page }) => {
  await open(page, ['lib:walk'], at(2, '09:00'), (state) => {
    state.boons = [{ id: 'start', kind: 'start', amount: 1, date: '2027-01-03', updatedAt: 1 }]
  })
  await expect(page.getByText('Yesterday is open')).toBeVisible()
  await reachable(page, 'Done for today')
  await shot(page, 'yesterday')
  await accessible(page)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Use a boon' }).click()
  await expect(page.getByText('Covered. The day counts.')).toBeVisible()
  await expect(page.getByRole('button', { name: '0 boons. Open boons' })).toBeVisible()
})

test('several open days are listed, and a workout offers a rest day (D47, D50)', async ({ page }) => {
  await open(page, ['lib:work-out'], at(4))
  await expect(page.getByText('Three days are open')).toBeVisible()
  await shot(page, 'open-days')
  await reachable(page, 'Done for today')
  await accessible(page)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Tuesday' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: 'How was Tuesday?' })).toBeVisible()
  await shot(page, 'open-day')
  await accessible(page)
  await noSidewaysScroll(page)
  await sheet.getByRole('button', { name: 'Rest day' }).click()
  await expect(sheet.getByText('Tuesday is filled in')).toBeVisible()
  await sheet.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: 'Leave them' }).click()
  await page.getByRole('button', { name: 'Rest day' }).click()
  await expect(page.getByText('Rest day. 2 of 7.')).toBeVisible()
  await shot(page, 'rest-day')
  await accessible(page)
})

test('a timer survives a reload', async ({ page }) => {
  await open(page, ['lib:meditate'], at(1))
  await page.getByRole('button', { name: 'Start 13-minute timer' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.goto(`/?now=${at(1, '20:05')}`)
  await expect(page.getByRole('timer')).toContainText(/^0:0\d$/)
  await shot(page, 'timer')
  await reachable(page, 'Pause')
  await accessible(page)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Done already' }).click()
  await expect(page.getByText('Done for today. See you tomorrow.')).toBeVisible()
})

for (const [name, challenge, now] of [
  ['number', 'lib:sleep-enough', at(1)],
  ['write', 'lib:journal', at(1)],
  ['person', 'lib:friend', at(1)],
  ['alcohol', 'lib:alcohol', at(1)],
  ['early', 'lib:smoking', at(1, '10:00')],
] as const) {
  test(`the ${name} card is readable and fits`, async ({ page }) => {
    await open(page, [challenge], now)
    await expect(page.getByRole('button', { name: 'Card details' })).toBeVisible()
    await shot(page, name)
    if (name !== 'early') await reachable(page, 'Done for today')
    await accessible(page)
    await noSidewaysScroll(page)
  })
}

test('the stack shows the older card as a strip with its own check', async ({ page }) => {
  // A second card needs four good weeks, so it is written onto the device directly.
  await open(page, ['lib:walk'], at(1), (state) => {
    const run = state.runs[0]!
    state.runs.push({ ...run, id: 'run:2027-01-04:lib:journal', challengeId: 'lib:journal' })
  })
  await expect(page.getByRole('button', { name: /Show this card/ })).toBeVisible()
  await shot(page, 'stack')
  await accessible(page)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: /Show this card/ }).click()
  await expect(page.getByRole('button', { name: /Show this card/ })).toBeVisible()
})

test('a paused card says when it comes back', async ({ page }) => {
  await open(page, ['lib:walk'], at(1), (state) => {
    state.pauses.push({ id: 'pause:x', updatedAt: 1, kind: 'holiday', from: '2027-01-04', backOn: '2027-01-09' })
  })
  await expect(page.getByRole('heading', { level: 1, name: 'Paused' })).toBeVisible()
  await shot(page, 'paused')
  await accessible(page)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Come back early' }).click()
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
})

test('people from the list can be picked without scrolling', async ({ page }) => {
  await open(page, ['lib:friend'], at(1), (state) => {
    state.people.push({ id: 'person:a', updatedAt: 1, name: 'Sam', kind: 'friend' })
    state.people.push({ id: 'person:b', updatedAt: 1, name: 'Alex', kind: 'friend' })
  })
  await expect(page.getByRole('radio', { name: 'Sam' })).toBeAttached()
  await shot(page, 'people')
  await reachable(page, 'Done for today')
  await accessible(page)
  await noSidewaysScroll(page)
})

for (const locale of ['en-GB', 'de-DE']) {
  test.describe(locale, () => {
    test.use({ locale })
    for (const [name, card, people] of [
      ['a plain card', 'lib:walk', false], ['an outing', 'lib:book-outing', false],
      ['an empty people list', 'lib:friend', false], ['a long people list', 'lib:friend', true],
    ] as const) {
      test(`Today does not scroll with ${name} (D59, D83)`, async ({ page }) => {
        await open(page, [card], at(1), (state) => {
          for (const [i, name] of (people ? ['Alexandra', 'Benedikt', 'Charlotte', 'Dominik', 'Eleonora'] : []).entries()) {
            state.people.push({ id: `person:${i}`, updatedAt: 1, name, kind: 'friend', phone: '+442079460958' })
          }
        })
        await expect(page.getByRole('navigation')).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/today-${name.replaceAll(' ', '-')}-${locale}.png` })
        const over = await page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight)
        expect(over).toBeLessThanOrEqual(0)
        if (!people) return
        // The last name is reached with the keyboard or by moving the row.
        await page.getByRole('radio', { name: 'Eleonora' }).check()
        await expect(page.getByRole('textbox')).toHaveValue('Eleonora')
      })
    }
  })
}

test('a card asks its safety question again after a pause', async ({ page }) => {
  await open(page, ['lib:overnight-fast'], at(4), (state) => {
    state.pauses.push({ id: 'pause:x', updatedAt: 1, kind: 'health', from: '2027-01-05', backOn: '2027-01-06' })
  })
  await expect(page.getByText('Answer the safety question first. Then you can check in.')).toBeVisible()
  await reachable(page, 'Answer the safety question')
  await accessible(page)
  await page.getByRole('button', { name: 'Answer the safety question' }).click()
  await expect(page.getByRole('button', { name: 'None of these. I know the risk' })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'None of these. I know the risk' }).click()
  await expect(page.getByRole('button', { name: 'Done for today' })).toBeVisible()
})

test('a past day has its own sheet, and “Not today” its three choices (D36, D47)', async ({ page }) => {
  await open(page, ['lib:walk'], at(3))
  await expect(page.getByText('Monday and yesterday are open')).toBeVisible()
  await page.getByRole('button', { name: 'Monday' }).click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'How was Monday?' })).toBeVisible()
  await shot(page, 'past-day')
  await accessible(page)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Not today' }).click()
  await expect(page.getByRole('button', { name: /^Go lighter/ })).toBeVisible()
  await shot(page, 'not-today')
  await accessible(page)
  await noSidewaysScroll(page)
  // A toast is seen and announced above a sheet.
  await page.getByRole('button', { name: /^Go lighter/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Light version it is.' })).toBeVisible()
})

test('a toast lies above an open sheet', async ({ page }) => {
  await open(page, ['lib:walk'], at(1))
  await page.getByRole('button', { name: 'Card details' }).click()
  await page.getByRole('button', { name: 'Switch to the light version' }).click()
  const toast = page.getByRole('dialog').getByRole('status')
  await expect(toast).toHaveText('Light version it is.')
  const onTop = await toast.locator('p').evaluate((p) => {
    const box = p.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    ;(p.parentElement!.parentElement as HTMLElement).style.pointerEvents = 'auto'
    p.style.pointerEvents = 'auto'
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === p || hit === p
  })
  expect(onTop).toBe(true)
})

test('a card asks for its detail before the first check-in (D40)', async ({ page }) => {
  await open(page, ['lib:pray'], at(1))
  await expect(page.getByText('One thing first')).toBeVisible()
  await shot(page, 'detail-ask')
  await reachable(page, 'Save')
  await accessible(page)
  await noSidewaysScroll(page)
})

test('in a stack of three, the check-in of a writing card is on the first screen', async ({ page }) => {
  // Older cards are written onto the device directly: each would need four good weeks.
  await open(page, ['lib:journal'], at(1), (state) => {
    const run = state.runs[0]!
    for (const challengeId of ['lib:walk', 'lib:friend']) {
      state.runs.push({ ...run, id: `run:2026-12-28:${challengeId}`, challengeId, startedOn: '2026-12-28' })
    }
  })
  await expect(page.getByLabel('Write it here')).toBeVisible()
  await shot(page, 'stack-write')
  await reachable(page, /^Done for today$/)
  await accessible(page)
  await noSidewaysScroll(page)
})

test('with the alcohol warning and a stack of two, the check-in is on the first screen (D19)', async ({ page }) => {
  await open(page, ['lib:journal'], at(1), (state) => {
    const run = state.runs[0]!
    // Started today, so the warning shows. The older card is written onto the device directly.
    state.runs.push({ ...run, id: 'run:2027-01-04:lib:alcohol', challengeId: 'lib:alcohol' })
  })
  await expect(page.getByText('Please keep an eye out')).toBeVisible()
  await shot(page, 'stack-alcohol')
  await reachable(page, /^Done for today$/)
  await accessible(page)
  await noSidewaysScroll(page)
})

test('after a pause the light version is suggested (D33)', async ({ page }) => {
  await open(page, ['lib:walk'], at(3), (state) => {
    state.pauses.push({ id: 'pause:x', updatedAt: 1, kind: 'health', from: '2027-01-04', backOn: '2027-01-06' })
  })
  await expect(page.getByText('A lighter first week helps: 10 minutes.')).toBeVisible()
  await shot(page, 'light-after-pause')
  await reachable(page, 'Done for today')
  await accessible(page)
  await noSidewaysScroll(page)
})

test('after a bad start a boon restarts the week, and the sheet fits (D67)', async ({ page }) => {
  await open(page, ['lib:walk'], at(4), (state) => {
    state.boons.push({ id: 'earned:x', kind: 'earned', amount: 1, date: '2027-01-04', updatedAt: 1 })
  })
  await page.getByRole('button', { name: /boons?\. Open boons/ }).click()
  await page.getByRole('radio', { name: 'Restart this week' }).check()
  await accessible(page)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Restart for 1 boon' }).click()
  await expect(page.getByText('Your week starts again today.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
