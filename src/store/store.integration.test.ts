import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applySync, createBackup, dispatch, eraseEverything, exportForSync, loadDevice, loadState, newLock, readBackup, restoreBackup, saveDevice } from '.'
import { db, loadStored, replaceStored, TABLES } from './db'
import { emptyState, fullState } from './testData'

vi.mock('../domain/engine', async () => ({ engine: (await import('./testData')).fakeEngine }))

const seed = () => db.transaction('rw', TABLES, () => replaceStored(fullState()))
const file = (content: unknown) => new Blob([typeof content === 'string' ? content : JSON.stringify(content)])
const PASSWORD = 'four small words'
/** A file from before D84, which is also what lies inside a locked one. */
const backupOf = async (edit: (json: any) => void = () => {}) => {
  const json = JSON.parse(JSON.stringify({ app: 'fifty-two', format: 3, createdAt: new Date().toISOString(), data: await loadStored() }))
  edit(json)
  return file(json)
}
const setUp = () => dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })

beforeEach(async () => {
  vi.restoreAllMocks()
  await eraseEverything()
})

describe('dispatch', () => {
  it('gives defaults with time 0 before set-up, so that they never win a merge', async () => {
    expect((await loadState()).settings).toMatchObject({ adult: false, updatedAt: 0 })
  })

  it('saves what the engine returns', async () => {
    expect((await setUp()).ok).toBe(true)
    const state = await loadState()
    expect(state.settings.adult).toBe(true)
    expect(state.boons).toHaveLength(1)
  })

  it('spends one boon only once when two commands arrive together', async () => {
    await setUp()
    const results = await Promise.all([
      dispatch({ type: 'coverDay', runId: 'r1', date: '2027-01-04' }),
      dispatch({ type: 'coverDay', runId: 'r2', date: '2027-01-04' }),
    ])
    expect(results.map((r) => r.ok).sort()).toEqual([false, true])
    expect((await loadState()).boons.reduce((sum, e) => sum + e.amount, 0)).toBe(0)
  })

  it('keeps no content of a deleted record, and hides it from the app', async () => {
    await dispatch({ type: 'savePerson', person: { name: 'Sam', kind: 'friend', phone: '000' } })
    await dispatch({ type: 'deletePerson', id: 'h1' })
    expect((await loadState()).people).toEqual([])
    expect((await loadStored()).people).toEqual([{ id: 'h1', deleted: true, updatedAt: expect.any(Number) }])
  })

  it('gives a newer write a later time even if the clock went back', async () => {
    await seed()
    await db.table('people').update('h1', { updatedAt: 8e14 })
    await dispatch({ type: 'savePerson', id: 'h1', person: { name: 'Ana', kind: 'friend' } })
    expect((await loadStored()).people[0]).toMatchObject({ name: 'Ana', updatedAt: 8e14 + 1 })
  })

  it('asks for persistent storage after set-up only', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('navigator', { storage: { persist } })
    await dispatch({ type: 'savePerson', person: { name: 'Sam', kind: 'friend' } })
    expect(persist).not.toHaveBeenCalled()
    await setUp()
    expect(persist).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })
})

describe('backup', () => {
  it('restores every table on an empty phone, and no device data', async () => {
    await seed()
    await saveDevice({ theme: 'dark', sync: { consentAt: 1, code: 'secret-code' }, drive: { consentAt: 1, permission: 'secret-permission' } })
    const before = await loadStored()
    const { filename, blob } = await createBackup(await newLock(PASSWORD))
    expect(filename).toMatch(/^52-chaser-backup-\d{4}-\d\d-\d\d\.52b$/)
    const read = await readBackup(blob, PASSWORD)
    expect(read).toMatchObject({ ok: true, createdAt: expect.any(String) })
    expect(JSON.stringify(read)).not.toMatch(/secret-code|secret-permission/)
    expect(Object.keys((read as any).data).sort()).toEqual([...TABLES].sort())

    await eraseEverything()
    expect(await restoreBackup(blob, PASSWORD)).toEqual({ ok: true })
    expect(await loadStored()).toEqual(before)
  })

  it('locks the file: without the password it says nothing, and no change goes unseen (D84)', async () => {
    await seed()
    const { blob } = await createBackup(await newLock(PASSWORD))
    const outside = JSON.parse(await blob.text())
    expect(Object.keys(outside).sort()).toEqual(['app', 'data', 'format', 'iv', 'salt'])
    expect(await readBackup(blob)).toEqual({ ok: false, reason: 'locked' })
    expect(await restoreBackup(blob, 'four small word')).toEqual({ ok: false, reason: 'wrongPassword' })
    // One other letter somewhere in the middle.
    const at = outside.data.length >> 1
    const data = outside.data.slice(0, at) + (outside.data[at] === 'A' ? 'B' : 'A') + outside.data.slice(at + 1)
    expect((await readBackup(file({ ...outside, data }), PASSWORD)).ok).toBe(false)
    expect(await readBackup(file({ ...outside, iv: 1 }), PASSWORD)).toEqual({ ok: false, reason: 'damaged' })
    expect(await readBackup(file({ ...outside, salt: '?' }), PASSWORD)).toEqual({ ok: false, reason: 'damaged' })
  })

  it('makes another file each time, from the same password too', async () => {
    const [one, two] = [await newLock(PASSWORD), await newLock(PASSWORD)]
    expect(one.key).not.toBe(two.key)
    const texts = [await createBackup(one), await createBackup(one)].map(({ blob }) => blob.text())
    expect(await texts[0]).not.toBe(await texts[1])
  })

  it('opens the files of this phone without the password, and a new phone takes over the lock (D84)', async () => {
    const lock = await newLock(PASSWORD)
    await saveDevice({ backupLock: lock })
    await setUp()
    const { blob } = await createBackup(lock)
    expect(await readBackup(blob)).toMatchObject({ ok: true })
    // The key opens the files, so it must not be in one.
    expect(JSON.stringify(await readBackup(blob, PASSWORD).then((r) => r.ok && r.data))).not.toContain(lock.key)
    await eraseEverything()
    expect(await readBackup(blob)).toEqual({ ok: false, reason: 'locked' })
    await restoreBackup(blob, PASSWORD)
    expect((await loadDevice()).backupLock).toEqual(lock)
    // A phone that has a password of its own keeps it.
    const own = await newLock('another few words')
    await saveDevice({ backupLock: own })
    await restoreBackup(blob, PASSWORD)
    expect((await loadDevice()).backupLock).toEqual(own)
  })

  it('can restore a backup made before set-up', async () => {
    expect(await restoreBackup(await backupOf())).toEqual({ ok: true })
  })

  it('replaces what is there and keeps the settings of this device', async () => {
    await seed()
    const backup = await backupOf()
    await dispatch({ type: 'savePerson', id: 'later', person: { name: 'Later', kind: 'other' } })
    await saveDevice({ theme: 'dark' })
    await restoreBackup(backup)
    expect((await loadState()).people.map((p) => p.id)).toEqual(['h1'])
    expect((await loadDevice()).theme).toBe('dark')
  })

  it('drops unknown fields', async () => {
    await seed()
    const backup = await backupOf((json) => {
      json.extra = 1
      json.data.extra = [1]
      json.data.settings.extra = 1
      json.data.runs[0].extra = 1
      json.data.runs[0].cue.extra = 1
      json.data.people[1].name = 'left over'
      json.data.people[0]['__proto__x'] = 1
    })
    expect(await restoreBackup(backup)).toEqual({ ok: true })
    expect(await loadStored()).toEqual(fullState())
  })

  const damage: [string, (data: any) => void][] = [
    ['a missing table', (d) => delete d.checkIns],
    ['a table that is not a list', (d) => (d.runs = {})],
    ['no settings', (d) => delete d.settings],
    ['deleted settings', (d) => (d.settings.deleted = true)],
    ['a record that is not an object', (d) => d.runs.push(null)],
    ['a missing field', (d) => delete d.runs[0].startedOn],
    ['a wrong type', (d) => (d.settings.adult = 'yes')],
    ['a number as text', (d) => (d.boons[0].amount = '-1')],
    ['null', (d) => (d.checkIns[0].value = null)],
    ['a value out of range', (d) => (d.runWeeks[0].amount.activeDays = 8)],
    ['a negative time', (d) => (d.runs[0].updatedAt = -1)],
    ['an unknown choice', (d) => (d.runs[0].state = 'paused')],
    ['a date that does not exist', (d) => (d.weeks[0].reviewedOn = '2027-02-30')],
    ['a date with a time', (d) => (d.weeks[0].reviewedOn = '2027-01-04T00:00:00Z')],
    ['a wrong time of day', (d) => (d.settings.eveningTime = '24:00')],
    ['an empty ID', (d) => (d.people[0].id = '')],
    ['a repeated ID', (d) => d.people.push(d.people[0])],
    ['a wrong tombstone mark', (d) => (d.people[1].deleted = false)],
    ['an unknown badge', (d) => (d.badges[0].id = 'streak')],
    ['a run of a missing own challenge', (d) => (d.runs[0].challengeId = 'own:none')],
    ['a check-in of a missing run', (d) => Object.assign(d.checkIns[0], { runId: 'no', id: 'no:2027-01-04' })],
    ['a week that does not start on a Monday', (d) => (d.weeks[0].id = '2027-01-05')],
    ['a run that does not start on a Monday', (d) => (d.runs[0].startedOn = '2027-01-05')],
    ['a run from before the app', (d) => (d.runs[0].startedOn = '2025-12-29')],
    ['a day after 2100', (d) => (d.pauses[0].backOn = '2101-01-01')],
    ['a time stamp from the future', (d) => (d.runs[0].updatedAt = Date.now() + 90_000_000)],
    ['the highest time stamp there is', (d) => (d.settings.updatedAt = 8.64e15)],
    ['a planned week that does not start on a Monday', (d) => (d.plan[0].id = '2027-01-12')],
    ['an unknown end of a planned week', (d) => (d.plan[0].outcome = 'kept')],
    ['a saved card filed under another one', (d) => (d.saved[0].id = 'lib:x')],
    ['a seed that is not a whole number', (d) => (d.settings.planSeed = 0.5)],
    ['a rest day that is not one', (d) => (d.checkIns[0].rest = false)],
    ['a check-in ID that does not fit', (d) => (d.checkIns[0].id = 'r1:2027-01-08')],
    ['a week record of a missing run', (d) => Object.assign(d.runWeeks[0], { runId: 'no', id: '2027-01-04:no' })],
    ['a kept check filed under another week', (d) => (d.keptChecks[0].id = 'r1:2027-01-04')],
    ['a boon of a missing pause', (d) => (d.boons[1].pauseId = 'no')],
    ['a huge text', (d) => (d.people[0].name = 'x'.repeat(10_001))],
  ]
  it.each(damage)('refuses %s and changes nothing', async (_, edit) => {
    await seed()
    const backup = await backupOf((json) => edit(json.data))
    expect(await restoreBackup(backup)).toEqual({ ok: false, reason: 'damaged' })
    expect(await loadStored()).toEqual(fullState())
  })

  it('takes the first and the last day of the app, and the clock of a phone that is a little ahead', async () => {
    await seed()
    const backup = await backupOf(({ data }) => {
      Object.assign(data.pauses[0], { from: '2026-01-01', backOn: '2100-12-31' })
      data.pauses[0].updatedAt = Date.now() + 80_000_000
    })
    expect(await restoreBackup(backup)).toEqual({ ok: true })
  })

  it.each([
    ['unreadable', 'not json'],
    ['unreadable', '{"app":"fifty-two","format":2,"data":'],
    ['notABackup', 'null'],
    ['notABackup', '[]'],
    ['notABackup', '{"app":"other","format":1}'],
    ['preview', '{"app":"fifty-two","format":1,"data":{"settings":{}}}'],
    ['newerFormat', '{"app":"fifty-two","format":5}'],
    ['damaged', '{"app":"fifty-two","format":4}'],
    ['damaged', '{"app":"fifty-two","format":0.5}'],
  ])('refuses as %s: %s', async (reason, content) => {
    await seed()
    expect(await restoreBackup(file(content))).toEqual({ ok: false, reason })
    expect(await loadStored()).toEqual(fullState())
  })

  it('refuses a file that is too large without reading it', async () => {
    const text = vi.fn()
    expect(await restoreBackup({ size: 50 * 1024 * 1024 + 1, text } as never)).toEqual({ ok: false, reason: 'tooLarge' })
    expect(text).not.toHaveBeenCalled()
  })

  it('changes nothing if writing fails half way', async () => {
    await seed()
    const backup = await backupOf((json) => (json.data.people[0].name = 'New'))
    await db.table('people').update('h1', { name: 'Old' })
    const before = await loadStored()
    // `outings` is written last: all other tables are already replaced by then.
    const fail = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    db.table('outings').hook('creating', fail)
    await expect(restoreBackup(backup)).rejects.toThrow()
    db.table('outings').hook('creating').unsubscribe(fail)
    expect(await loadStored()).toEqual(before)
  })

  it('still hands out the file when the phone is full', async () => {
    await seed()
    vi.spyOn(db.Table.prototype, 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    expect((await createBackup(await newLock(PASSWORD))).blob.size).toBeGreaterThan(100)
  })
})

describe('sync', () => {
  it('merges the other phone in, tombstones included', async () => {
    await seed()
    const remote = await exportForSync()
    remote.people = [{ id: 'h1', updatedAt: 100, deleted: true } as never]
    remote.outings.push({ id: 'o2', updatedAt: 100, what: 'Film', date: '2027-01-10' })
    expect(await applySync(remote, undefined)).toBe('applied')
    const state = await loadState()
    expect(state.people).toEqual([])
    expect(state.outings.map((o) => o.id)).toEqual(['o1', 'o2'])
  })

  it('takes the other phone’s settings on a phone that is not set up', async () => {
    expect(await applySync(fullState(), undefined)).toBe('applied')
    expect((await loadState()).settings.country).toBe('GB')
  })

  it('refuses data that is not valid', async () => {
    await seed()
    expect(await applySync({ ...emptyState(), runs: [{ id: 'x' }] }, undefined)).toBe('invalid')
    expect(await loadStored()).toEqual(fullState())
  })
})

describe('erase', () => {
  it('removes all data, device settings included', async () => {
    await seed()
    await saveDevice({ theme: 'dark' })
    await eraseEverything()
    for (const table of db.tables) expect(await table.count()).toBe(0)
    expect((await loadDevice()).theme).toBe('system')
  })
})
