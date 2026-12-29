import { expect, test } from '@playwright/test'
import { APP_NAME } from '../src/config'

test('the app opens with no connection after one visit', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.locator('#root')).not.toBeEmpty()
  // Active means the whole app is stored.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null))

  await context.setOffline(true)
  await page.reload()
  await expect(page).toHaveTitle(APP_NAME)
  await expect(page.locator('#root')).not.toBeEmpty()
  // Any address of the app gets the app.
  await page.goto('/some/deep/address')
  await expect(page.locator('#root')).not.toBeEmpty()
  // The server's addresses are never answered from the device.
  await expect(page.goto('/api/health')).rejects.toThrow()
})

/** The service worker's requests for the app's script get the start page, as from a server that a deploy has not reached yet. */
const START_PAGE = { contentType: 'text/html', body: '<!doctype html><div id="root"></div>' }

test('a wrong file is never stored, so the app still opens afterwards (D89)', async ({ page, context }) => {
  let wrong = 0
  await context.route('**/assets/index-*.js', (route) => {
    if (!route.request().serviceWorker()) return route.continue()
    wrong += 1
    return route.fulfill(START_PAGE)
  })
  await page.goto('/')
  await expect.poll(() => wrong).toBeGreaterThan(0)
  await expect.poll(() => page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration()
    return !!(found?.installing || found?.waiting || found?.active)
  })).toBe(false)
  await page.reload()
  await expect(page.locator('#root')).not.toBeEmpty()
})

test('a phone that stored a wrong file repairs itself with the next version (D89)', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null))
  await page.evaluate(async (html) => {
    const script = document.querySelector<HTMLScriptElement>('script[type=module]')!.src
    for (const name of await caches.keys()) await (await caches.open(name)).put(script, new Response(html, { headers: { 'content-type': 'text/html' } }))
  }, START_PAGE.body)
  await page.reload()
  await expect(page.locator('#root')).toBeEmpty()

  // Another address makes the browser take the same file for a new version.
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js?next').then(() => null))
  await expect(page.locator('#root')).not.toBeEmpty({ timeout: 10_000 })
})
