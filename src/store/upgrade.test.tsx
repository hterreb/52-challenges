import { cleanup, render, screen } from '@testing-library/react'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { dispatch, loadDevice, saveDevice } from '.'
import { App } from '../App'
import { db, loadStored, TABLES } from './db'

const PREVIEW_TABLES = [
  'settings', 'own', 'runs', 'weeks', 'runWeeks', 'checkIns', 'boons', 'pauses', 'badges', 'keptChecks', 'people', 'outings', 'device',
]

/** A database as an older app left it, with data in every table. */
async function leaveOld(version: number, tables: string[]) {
  db.close()
  await Dexie.delete('fifty-two')
  const old = new Dexie('fifty-two')
  old.version(version).stores(Object.fromEntries(tables.map((name) => [name, 'id'])))
  for (const name of tables) await old.table(name).put({ id: `old-${name}`, updatedAt: 9e14 })
  await old.table('settings').put({
    id: 'settings', updatedAt: 9e14, adult: true, startOn: '2026-12-21', country: 'GB', hiddenTopics: ['money'], hiddenChallenges: [], eveningTime: '18:00',
  })
  await old.table('runs').put({ id: 'r1', updatedAt: 1, challengeId: 'lib:walk', level: 'standard', days: 5, startedOn: '2026-12-23', state: 'active' })
  await old.table('device').put({ id: 'device', theme: 'dark', installSkipped: true, reminders: { on: true, asked: true, showNames: true } })
  old.close()
  await db.open()
}

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})
afterEach(async () => {
  cleanup()
  db.close()
  await Dexie.delete('fifty-two')
  await db.open()
})

it.each([
  ['the preview', 1, PREVIEW_TABLES],
  ['the version between', 2, [...PREVIEW_TABLES, 'clearances']],
])('clears the data of %s and starts with set-up (D53)', async (_, version, tables) => {
  localStorage.setItem('today:closed', '["day:r1:2026-12-24"]')
  localStorage.setItem('today:timer:r1', '{"date":"2026-12-24","elapsed":5}')
  await leaveOld(version, tables)
  for (const name of [...TABLES, 'device']) expect(await db.table(name).count(), name).toBe(0)
  expect(await loadDevice()).toEqual({ theme: 'system', reminders: { on: false, asked: false, showNames: false } })

  const local = await import('../screens/today/local')
  expect(localStorage).toHaveLength(0)
  expect(local.loadClosed()).toEqual([])

  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Are you 18 or over?' })
})

it('never clears a database of the new version', async () => {
  expect(await dispatch({ type: 'completeSetup', hiddenTopics: ['money'], country: 'GB' })).toMatchObject({ ok: true })
  await saveDevice({ theme: 'dark' })
  localStorage.setItem('closed', '["day:a:2027-01-04"]')
  const before = await loadStored()
  expect(before.plan).toHaveLength(52)

  db.close()
  await db.open()
  const local = await import('../screens/today/local')
  expect(await loadStored()).toEqual(before)
  expect((await loadDevice()).theme).toBe('dark')
  expect(local.loadClosed()).toEqual(['day:a:2027-01-04'])
})
