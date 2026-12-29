/** The backup to Google Drive (D87), with a stand-in for Google: turn it on, save by itself, and load it on a new phone. */
import type { Page } from '@playwright/test'
import { at, axe, expect, h1, PASSWORD, phoneOnly, startWith, tab, tap, test, visit, watchConsole } from './journey'

phoneOnly()

interface Drive {
  file?: { content: string; revision: number }
}

async function useGoogle(page: Page, drive: Drive) {
  const asked: URLSearchParams[] = []
  await page.route('https://accounts.google.com/**', (route) => {
    const query = new URL(route.request().url()).searchParams
    asked.push(query)
    const back = `${query.get('redirect_uri')}?${new URLSearchParams({ state: query.get('state')!, code: 'code' })}`
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` })
  })
  await page.route('**/api/drive/*', (route) => route.fulfill({ json: { access: 'access', seconds: 3600, permission: 'lasting' } }))
  await page.route('https://www.googleapis.com/**', (route) => {
    const request = route.request()
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const about = () => ({ id: 'file', headRevisionId: `r${drive.file!.revision}`, modifiedTime: '2027-01-05T09:00:00Z', trashed: false })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (request.method() !== 'GET') {
      drive.file = { content: request.postData()!.split('\r\n')[7]!, revision: (drive.file?.revision ?? 0) + 1 }
      return route.fulfill({ headers, json: about() })
    }
    const url = new URL(request.url())
    if (url.searchParams.has('alt')) return route.fulfill({ headers, body: drive.file!.content })
    return route.fulfill({ headers, json: url.pathname.endsWith('/file') ? about() : { files: drive.file ? [about()] : [] } })
  })
  return asked
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Google Drive backup' })
const shot = async (page: Page, name: string) => {
  await axe(page, name)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
}
async function connect(page: Page) {
  await page.getByRole('checkbox', { name: 'I agree to store all my information in my Google Drive' }).check()
  await tap(page, 'Connect Google Drive')
}

test('turned on in Settings, it saves by itself, and a new phone carries on from it', async ({ page, browser, consoleErrors }) => {
  test.slow()
  const drive: Drive = {}
  const asked = await useGoogle(page, drive)
  await startWith(page, 'Go for a walk')
  await tab(page, 'Year')
  await tap(page, 'Settings')
  await page.getByRole('button', { name: 'Google Drive backup Off' }).click()
  await expect(sheet(page).getByText('This stores everything in the cloud')).toBeVisible()
  await shot(page, 'drive-off')
  expect(asked).toEqual([])
  await connect(page)

  // Back from Google: the sheet is open, and the address holds no code.
  await expect(sheet(page).getByText('Choose a password for your backups')).toBeVisible()
  expect(new URL(page.url()).search).toBe('')
  expect(asked).toHaveLength(1)
  await shot(page, 'drive-password')
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('The same password again').fill(PASSWORD)
  await tap(page, 'Use this password')
  await expect(sheet(page).getByText(/Google Drive backup is on\. Last saved/)).toBeVisible()
  await shot(page, 'drive-on')
  await tap(page, 'Close')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const { revision } = drive.file!
  await visit(page, at(1, 1))
  await tap(page, 'Done for today')
  await expect.poll(() => drive.file!.revision, { timeout: 15_000 }).toBeGreaterThan(revision)
  expect(drive.file!.content).not.toContain('walk')

  const other = await (await browser.newContext({ ...test.info().project.use })).newPage()
  watchConsole(other, consoleErrors)
  await other.clock.setFixedTime(new Date('2027-01-05T09:00:00Z'))
  await useGoogle(other, drive)
  await visit(other, at(1, 2, '09:00'))
  await other.goto('/?sheet=drive')
  await connect(other)
  await expect(sheet(other).getByText(/There’s a backup from 5 Jan 2027/)).toBeVisible()
  await shot(other, 'drive-new-phone')
  await tap(other, 'Load from Google Drive')
  await other.getByLabel('Its password').fill(PASSWORD)
  await tap(other, 'Open the file')
  await tap(other, 'Replace with this backup')
  await expect(other.getByText('Your backup is loaded.')).toBeVisible()
  await visit(other, at(1, 2))
  await expect(h1(other)).toHaveText('Tuesday')
  await expect(other.getByText('Go for a walk').first()).toBeVisible()
})
