import { cleanup, render, screen } from '@testing-library/react'
import Dexie from 'dexie'
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest'
import type { AppState } from '../domain/types'
import { engine } from '../domain/engine'
import { dispatch, loadDevice, loadState, now, readBackup, saveDevice } from '.'
import { App } from '../App'
import { setClock } from '../test/clock'
import { db, loadStored, TABLES } from './db'
import { parseState } from './validate'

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
  vi.useRealTimers()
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

/** What a phone held before D58 and D61: two outing cards, one of them running, and the old evening time. */
async function oldState() {
  setClock('2027-01-05')
  expect(await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })).toMatchObject({ ok: true })
  const state = await loadStored()
  const run = 'run:2027-01-04:lib:go-on-outing'
  const card = { level: 'standard' as const, updatedAt: 5 }
  const old = 'lib:go-on-outing'
  return {
    ...state,
    settings: { ...state.settings, startOn: '2027-01-04', eveningTime: '18:00', hiddenChallenges: [old] },
    plan: [{ ...card, id: '2027-01-11', challengeId: old }, { ...card, id: '2027-01-18', challengeId: 'lib:walk', skipped: [old], gaveWay: old }],
    saved: [{ ...card, id: old, challengeId: old }, { ...card, id: 'lib:book-outing', challengeId: 'lib:book-outing', updatedAt: 6 }],
    runs: [{ ...card, id: run, challengeId: old, startedOn: '2027-01-04', state: 'active' as const, askHabitAt: 10 }],
    checkIns: [{ id: `${run}:2027-01-04`, runId: run, date: '2027-01-04', text: 'lib:go-on-outing, a note', updatedAt: 5 }],
    boons: [{ id: 'start', kind: 'start' as const, amount: 1, date: '2027-01-04', updatedAt: 5 }],
  }
}
const expectRenewed = (state: AppState, old: AppState) => {
  expect(state.runs).toMatchObject([{ id: old.runs[0].id, challengeId: 'lib:book-outing', updatedAt: 5 }])
  expect(state.plan).toMatchObject([{ challengeId: 'lib:book-outing' }, { skipped: ['lib:book-outing'], gaveWay: 'lib:book-outing' }])
  expect(state.saved).toMatchObject([{ id: 'lib:book-outing', updatedAt: 6 }])
  expect(state.settings).toMatchObject({ hiddenChallenges: ['lib:book-outing'], updatedAt: old.settings.updatedAt })
  // Everything else stays, word for word.
  expect(state.checkIns).toEqual(old.checkIns)
  expect(state.boons).toEqual(old.boons)
}

it('keeps everything from version 3, with the new card and the new evening time (D58, D61)', async () => {
  const old = await oldState()
  db.close()
  await Dexie.delete('fifty-two')
  const before = new Dexie('fifty-two')
  before.version(3).stores(Object.fromEntries([...TABLES, 'device'].map((name) => [name, 'id'])))
  for (const name of TABLES) await before.table(name).bulkPut((name === 'settings' ? [old.settings] : old[name]) as object[])
  await before.table('device').put({ id: 'device', theme: 'dark' })
  before.close()
  await db.open()
  const state = await loadStored()
  expectRenewed(state, old)
  expect(state.settings.eveningTime).toBe('20:00')
  expect((await loadDevice()).theme).toBe('dark')
  // The card runs on, with its check-in.
  const [card] = engine.todayView(await loadState(), now()).cards
  expect(card).toMatchObject({ runId: old.runs[0].id, count: 1, challenge: { title: 'Plan an outing' } })
})

it('removes the people, the outings, the sync code and the usage counts of version 4, and keeps the rest (D91, D92)', async () => {
  setClock('2027-01-05')
  expect(await dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })).toMatchObject({ ok: true })
  const kept = await loadStored()
  db.close()
  await Dexie.delete('fifty-two')
  const before = new Dexie('fifty-two')
  before.version(4).stores(Object.fromEntries([...TABLES, 'people', 'outings', 'device'].map((name) => [name, 'id'])))
  for (const name of TABLES) await before.table(name).bulkPut((name === 'settings' ? [kept.settings] : kept[name]) as object[])
  await before.table('people').put({ id: 'h1', updatedAt: 1, name: 'Sam', kind: 'friend', phone: '000' })
  await before.table('outings').put({ id: 'o1', updatedAt: 1, what: 'Cinema', date: '2027-01-09' })
  await before.table('device').put({ id: 'device', theme: 'dark', sync: { consentAt: 1, code: 'secret' }, usageConsent: true, usage: { queue: {}, once: [] } })
  before.close()
  await db.open()
  expect(await loadStored()).toEqual(kept)
  expect(await loadDevice()).toEqual({ theme: 'dark', reminders: { on: false, asked: false, showNames: false } })
  expect([...db.backendDB().objectStoreNames].sort()).toEqual([...TABLES, 'device'].sort())
})

it('reads an older backup file in the same way', async () => {
  const old = await oldState()
  const file = (format: number) => new Blob([JSON.stringify({ app: 'fifty-two', format, data: old })])
  const restored = await readBackup(file(2))
  assert(restored.ok)
  expectRenewed(restored.data, old)
  expect(restored.data.settings.eveningTime).toBe('20:00')
  // Someone who chose 18:00 later keeps it.
  const today = await readBackup(file(3))
  assert(today.ok)
  expect(today.data.settings.eveningTime).toBe('18:00')
  expectRenewed(parseState(old)!, old)
})

it('never clears a database of the new version', async () => {
  expect(await dispatch({ type: 'completeSetup', hiddenTopics: ['money'], country: 'GB' })).toMatchObject({ ok: true })
  await saveDevice({ theme: 'dark' })
  localStorage.setItem('closed', '["day:a:2027-01-04"]')
  const before = await loadStored()
  expect(before.plan.length).toBeGreaterThan(50)

  db.close()
  await db.open()
  const local = await import('../screens/today/local')
  expect(await loadStored()).toEqual(before)
  expect((await loadDevice()).theme).toBe('dark')
  expect(local.loadClosed()).toEqual(['day:a:2027-01-04'])
})
