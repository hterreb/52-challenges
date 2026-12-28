import { expect, test } from '@playwright/test'
import { APP_NAME } from '../src/config'

test('the page loads without console errors', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/')
  await expect(page).toHaveTitle(APP_NAME)
  await expect(page.locator('#root')).not.toBeEmpty()
  await page.waitForLoadState('networkidle')
  expect(errors).toEqual([])
})

test('two fingers do not zoom the page (D59)', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Pinch zoom is a touch gesture.')
  await page.goto('/')
  await expect(page.locator('#root')).not.toBeEmpty()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.synthesizePinchGesture', { x: 195, y: 400, scaleFactor: 2, gestureSourceType: 'touch' })
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1)
})
