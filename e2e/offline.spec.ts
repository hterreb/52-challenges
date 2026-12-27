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
