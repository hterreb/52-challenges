// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { eraseEverything, loadDevice } from '../store'
import { fakeServer } from '../test/server'
import { countSwap, flushUsage, record, setUsageConsent } from './usage'

let server: Awaited<ReturnType<typeof fakeServer>>
beforeAll(async () => {
  server = await fakeServer()
})
afterAll(() => server.stop())
beforeEach(async () => {
  server.online = true
  await server.DB.prepare('DELETE FROM usage').run()
  await eraseEverything()
  server.seen.length = 0
})

const totals = async () =>
  Object.fromEntries((await server.DB.prepare('SELECT key, count FROM usage').all()).results.map((r: any) => [r.key, r.count]))

describe('sending usage counts', () => {
  it('keeps and sends nothing without consent', async () => {
    await countSwap('lib:walk')
    await record([{ key: 'week1.done', n: 1 }])
    await flushUsage()
    expect((await loadDevice()).usage).toBeUndefined()
    expect(server.seen).toEqual([])
  })

  it('sends in batches, with an own challenge only as “own”', async () => {
    await setUsageConsent(true)
    for (let i = 0; i < 12; i++) await countSwap('lib:walk')
    await countSwap('own:abc')
    expect(server.seen).toEqual([])
    await flushUsage()
    expect(await totals()).toEqual({ 'swapped:lib:walk': 12, 'swapped:own': 1 })
    expect(server.seen).toHaveLength(2)
    expect((await loadDevice()).usage!.queue).toEqual({})
  })

  it('never counts the swap of a card with a safety check', async () => {
    await setUsageConsent(true)
    await countSwap('lib:alcohol')
    await countSwap('lib:overnight-fast')
    await flushUsage()
    expect(server.seen).toEqual([])
  })

  it('counts a once-only counter once, and shares only with their base', async () => {
    await setUsageConsent(true)
    await record([{ key: 'steady.first', n: 1 }])
    await record([{ key: 'week1.done', n: 1 }, { key: 'week1.good', n: 1 }])
    await record([{ key: 'week1.done', n: 1 }, { key: 'steady.first', n: 1 }])
    await flushUsage()
    expect(await totals()).toEqual({ 'week1.done': 1, 'week1.good': 1, 'steady.first': 1 })
  })

  it('keeps counts while offline, without trying again by itself', async () => {
    await setUsageConsent(true)
    await countSwap('lib:walk')
    server.online = false
    await flushUsage()
    server.online = true
    expect(await totals()).toEqual({})
    await flushUsage()
    expect(await totals()).toEqual({ 'swapped:lib:walk': 1 })
  })

  it('writes nothing back when everything is erased while a batch is on its way', async () => {
    await setUsageConsent(true)
    for (let i = 0; i < 12; i++) await countSwap('lib:walk')
    server.before = { method: 'POST', run: eraseEverything }
    await flushUsage()
    expect(server.seen).toHaveLength(1)
    expect(await loadDevice()).not.toHaveProperty('usage')
  })

  it('throws unsent counts away when consent is withdrawn', async () => {
    await setUsageConsent(true)
    await countSwap('lib:walk')
    await setUsageConsent(false)
    await setUsageConsent(true)
    await flushUsage()
    expect(server.seen).toEqual([])
  })
})
