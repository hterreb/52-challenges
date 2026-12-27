import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

test.skip(({ isMobile }) => !isMobile, 'The phone layout.')

/** Sets up and takes cards through the real store, then opens the app at `now`. */
async function start(page: Page, now: string) {
  await page.goto(`/?now=${now}`)
}
