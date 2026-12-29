// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppState } from '../domain/types'
import { dispatch, eraseEverything, exportForSync, loadDevice, loadState } from '../store'
import { fakeServer } from '../test/server'
import { MAX_SYNC_COPIES } from './contract'
import { decrypt, deriveKeys, encrypt, newCode } from './crypto'
import { eraseWithReminders } from './reminders'
import { CopyLeft, deleteFromServer, disableSync, enableSync, noteChange, syncNow } from './sync'

let server: Awaited<ReturnType<typeof fakeServer>>
beforeAll(async () => {
  server = await fakeServer()
})
afterAll(() => server.stop())
beforeEach(async () => {
  server.env.SYNC_ENABLED = 'true'
  server.online = true
  await server.DB.prepare('DELETE FROM sync').run()
  await eraseEverything()
  server.seen.length = 0
})

const setUp = () => dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })
const addPerson = (name: string) => dispatch({ type: 'savePerson', person: { name, kind: 'friend' } })
const names = async () => (await loadState()).people.map((p) => p.name).sort()
const stored = async () => (await server.DB.prepare('SELECT * FROM sync').all()).results as { data: string; version: number }[]
const sync = async () => (await loadDevice()).sync

/** A phone is the content of the database. Switching saves this one and loads another. */
async function takeOut() {
  const { db } = await import('../store/db')
  const content = await Promise.all(db.tables.map(async (table) => [table.name, await table.toArray()] as const))
  await eraseEverything()
  return async () => {
    await eraseEverything()
    for (const [name, rows] of content) await db.table(name).bulkPut([...rows])
  }
}

describe('private sync', () => {
  it('sends nothing while it is off', async () => {
    await setUp()
    await syncNow()
    expect(await noteChange(await exportForSync())).toBe(false)
    expect(server.seen).toEqual([])
  })

  it('stores only ciphertext, and never sends the code', async () => {
    await setUp()
    await addPerson('Margaret Secretname')
    expect(await enableSync()).toBeUndefined()
    const { code, version, pending } = (await sync())!
    expect([version, pending]).toEqual([1, false])
    const [row] = await stored()
    expect(row.data).not.toContain('Secretname')
    expect(atob(row.data)).not.toContain('Secretname')
    const traffic = JSON.stringify(server.seen)
    for (const group of code.split('-')) expect(traffic).not.toContain(group)
    expect(traffic).not.toContain('Secretname')
  })

  it('brings two phones to the same data, and then stops writing', async () => {
    await setUp()
    await addPerson('Ada')
    await enableSync()
    const { code } = (await sync())!
    const first = await takeOut()

    await setUp()
    await addPerson('Bo')
    expect(await enableSync(code)).toBeUndefined()
    expect(await names()).toEqual(['Ada', 'Bo'])

    await first()
    await syncNow()
    expect(await names()).toEqual(['Ada', 'Bo'])
    const { version } = (await stored())[0]
    server.seen.length = 0
    await syncNow()
    expect(server.seen.map((s) => s.method)).toEqual(['GET'])
    expect((await stored())[0].version).toBe(version)
  })

  it('pulls and merges again after a conflict', async () => {
    await setUp()
    await enableSync()
    const keys = await deriveKeys((await sync())!.code)
    await addPerson('This phone')
    // Another phone writes between our read and our write.
    server.before = {
      method: 'PUT',
      run: async () => {
        const [row] = await stored()
        const theirs = (await decrypt(keys, row.version, row.data)) as AppState
        theirs.people = [{ id: 'person:other', updatedAt: 1, name: 'Other phone', kind: 'friend' }]
        const data = await encrypt(keys, row.version + 1, theirs)
        await server.DB.prepare('UPDATE sync SET version = version + 1, data = ?').bind(data).run()
      },
    }
    server.seen.length = 0
    expect(await syncNow()).toBeUndefined()
    expect(await names()).toEqual(['Other phone', 'This phone'])
    expect(server.seen.map((s) => s.method)).toEqual(['GET', 'PUT', 'GET', 'PUT'])
    expect((await stored())[0].version).toBe(3)
  })

  it('refuses data that was changed on the server and leaves this phone alone', async () => {
    await setUp()
    await enableSync()
    await addPerson('Ada')
    await server.DB.prepare("UPDATE sync SET data = 'AAAA' || substr(data, 5), version = version + 1").run()
    expect(await syncNow()).toBe('unreadable')
    expect(await names()).toEqual(['Ada'])
  })

  it('refuses an old version played back, however it is numbered', async () => {
    await setUp()
    await enableSync()
    const [old] = await stored()
    await addPerson('Ada')
    await syncNow()
    await server.DB.prepare('UPDATE sync SET data = ?, version = ?').bind(old.data, 1).run()
    expect(await syncNow()).toBe('stale')
    await server.DB.prepare('UPDATE sync SET data = ?, version = ?').bind(old.data, 9).run()
    expect(await syncNow()).toBe('unreadable')
  })

  it('does not join with a mistyped or unknown code', async () => {
    await setUp()
    expect(await enableSync('not a code')).toBe('badCode')
    expect(await enableSync(newCode())).toBe('notFound')
    expect(await sync()).toBeUndefined()
    expect(await stored()).toEqual([])
  })

  it('says when the server has sync switched off', async () => {
    await setUp()
    server.env.SYNC_ENABLED = 'false'
    expect(await enableSync()).toBe('off')
    expect(await sync()).toBeUndefined()
  })

  it('keeps changes while offline and sends them later', async () => {
    await setUp()
    await enableSync()
    await addPerson('Ada')
    server.online = false
    expect(await noteChange(await exportForSync())).toBe(true)
    expect(await syncNow()).toBe('unreachable')
    expect((await sync())!.pending).toBe(true)
    server.online = true
    await syncNow()
    expect((await sync())!.pending).toBe(false)
    expect((await stored())[0].version).toBe(2)
  })

  it('turns off and keeps the copy', async () => {
    await setUp()
    await enableSync()
    await disableSync()
    expect(await sync()).toBeUndefined()
    expect(await stored()).toHaveLength(1)
  })

  it('deletes from the server, and another phone does not put it back', async () => {
    await setUp()
    await enableSync()
    const { code } = (await sync())!
    const first = await takeOut()
    await setUp()
    await enableSync(code)
    server.online = false
    expect(await deleteFromServer()).toBe(false)
    expect(await sync()).toBeDefined()
    server.online = true
    server.env.SYNC_ENABLED = 'false'
    expect(await deleteFromServer()).toBe(true)
    expect(await sync()).toBeUndefined()
    expect(await stored()).toEqual([])

    server.env.SYNC_ENABLED = 'true'
    await first()
    expect(await syncNow()).toBe('deleted')
    await syncNow()
    expect(await stored()).toEqual([])
  })

  it('erasing everything deletes the copy too, or erases nothing (D78)', async () => {
    await setUp()
    await enableSync()
    server.online = false
    await expect(eraseWithReminders()).rejects.toBeInstanceOf(CopyLeft)
    expect((await loadState()).settings.adult).toBe(true)
    expect(await sync()).toBeDefined()
    server.online = true
    await eraseWithReminders()
    expect(await stored()).toEqual([])
    expect(await sync()).toBeUndefined()
    expect((await loadState()).settings.adult).toBe(false)
  })

  it('an answer that comes after erasing brings nothing back (D78)', async () => {
    await setUp()
    await addPerson('Ana')
    await enableSync()
    // Another window erases while this one waits for the copy.
    server.before = { method: 'GET', run: () => eraseEverything() }
    await syncNow()
    expect(await names()).toEqual([])
    expect(await sync()).toBeUndefined()
    expect(server.seen.filter((r) => r.method === 'PUT')).toHaveLength(1)
  })

  it('erasing waits for a sync that runs, and wins', async () => {
    await setUp()
    await addPerson('Ana')
    await enableSync()
    await addPerson('Ben')
    await Promise.all([syncNow(), eraseWithReminders()])
    expect(await names()).toEqual([])
    expect(await stored()).toEqual([])
  })

  it('says when the server has no room (D78)', async () => {
    await setUp()
    await server.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${MAX_SYNC_COPIES})
       INSERT INTO sync SELECT 'made-up-' || i, 'x', 1, 'x', 0 FROM n`,
    ).run()
    expect(await enableSync()).toBe('full')
    expect(await stored()).toHaveLength(MAX_SYNC_COPIES)
    // It goes out as soon as there is room.
    await server.DB.prepare('DELETE FROM sync WHERE id = ?').bind('made-up-1').run()
    expect(await syncNow()).toBeUndefined()
    // A copy that is there can still be written.
    await addPerson('Ana')
    expect(await syncNow()).toBeUndefined()
  })
})
