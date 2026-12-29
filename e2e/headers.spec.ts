import { expect, test } from '@playwright/test'

test('pages carry the security headers and the app runs under them', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (/content security policy|permissions.policy/i.test(message.text())) problems.push(message.text())
  })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.log(`Content Security Policy: ${e.violatedDirective}`))
  })

  const response = await page.goto('/')
  const headers = response!.headers()
  expect(headers['content-security-policy']).toContain("default-src 'self'")
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  // Google Drive is the only other server, and only for the backup that a person turned on (D87). No script comes from there.
  expect(headers['content-security-policy'].match(/https?:[^ ;]+/g)).toEqual(['https://www.googleapis.com'])
  expect(headers['strict-transport-security']).toContain('max-age=')
  expect(headers['referrer-policy']).toBe('no-referrer')
  expect(headers['permissions-policy']).toContain('camera=()')

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.waitForLoadState('networkidle')
  expect(problems).toEqual([])
})
