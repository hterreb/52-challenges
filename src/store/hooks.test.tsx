import { act, renderHook, waitFor } from '@testing-library/react'
import Dexie, { type Table } from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  applySync, dispatch, eraseEverything, exportForSync, saveDevice, useAppState, useBoons, useDevice, useNow, useStorageProblem, useToday,
  useYear, watchStored,
} from '.'
import { db } from './db'

vi.mock('../domain/engine', async () => ({ engine: (await import('./testData')).fakeEngine }))

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await eraseEverything()
})

const setUp = () => dispatch({ type: 'completeSetup', hiddenTopics: [], country: 'GB' })

describe('hooks', () => {
  it('are undefined while loading, then follow the data', async () => {
    const { result } = renderHook(() => ({ today: useToday(), year: useYear(2), boons: useBoons(), device: useDevice() }))
    expect(result.current.today).toBeUndefined()
    expect(result.current.device).toBeUndefined()
    await waitFor(() => expect(result.current.today?.mode).toBe('setup'))
    expect(result.current.year?.year).toBe(2)
    await act(async () => {
      await setUp()
      await saveDevice({ theme: 'dark' })
    })
    await waitFor(() => expect(result.current.today?.mode).toBe('choose'))
    expect(result.current.boons?.balance).toBe(1)
    await waitFor(() => expect(result.current.device?.theme).toBe('dark'))
  })

  it('share one read of the data, however many there are', async () => {
    const seen = vi.fn()
    const stop = watchStored(seen)
    const { result } = renderHook(() => ({ today: useToday(), again: useToday(), year: useYear(), boons: useBoons(), state: useAppState() }))
    await waitFor(() => expect(result.current.today?.mode).toBe('setup'))
    const read = vi.spyOn(db.Table.prototype, 'toArray')
    await act(setUp)
    await waitFor(() => expect(result.current.again?.mode).toBe('choose'))
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ settings: expect.objectContaining({ adult: true }) }))
    // Once for the command and once for everyone who reads.
    expect(read.mock.contexts.filter((table) => (table as Table).name === 'checkIns')).toHaveLength(2)
    stop()
  })

  it('show what another tab and a sync write', async () => {
    await setUp()
    const { result } = renderHook(() => ({ state: useAppState(), today: useToday() }))
    await waitFor(() => expect(result.current.today?.mode).toBe('choose'))
    const otherTab = await new Dexie('fifty-two').open()
    await act(() => otherTab.table('people').put({ id: 'p1', updatedAt: 1, name: 'Ana', kind: 'friend' }))
    await waitFor(() => expect(result.current.state?.people).toHaveLength(1))
    otherTab.close()
    const stored = await exportForSync()
    await act(() => applySync({ ...stored, people: [{ id: 'p2', updatedAt: 2, name: 'Ben', kind: 'friend' }] }, undefined))
    await waitFor(() => expect(result.current.state?.people.map((p) => p.name).sort()).toEqual(['Ana', 'Ben']))
  })

  it('tick on the minute, at midnight and when the app comes back', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2027, 0, 2, 23, 59, 30))
    const { result, unmount } = renderHook(() => useNow())
    act(() => void vi.advanceTimersByTime(30_000))
    expect(result.current).toEqual(new Date(2027, 0, 3, 0, 0, 0))
    act(() => void vi.advanceTimersByTime(60_000))
    expect(result.current).toEqual(new Date(2027, 0, 3, 0, 1, 0))
    // A sleeping phone: the time moves but no timer fires.
    vi.setSystemTime(new Date(2027, 0, 4, 9, 0, 0))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(result.current).toEqual(new Date(2027, 0, 4, 9, 0, 0))
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('storage problems', () => {
  it('reports a full phone and saves nothing, until a write works again', async () => {
    const { result } = renderHook(() => useStorageProblem())
    const put = vi.spyOn(db.Table.prototype, 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    await act(async () => {
      await expect(setUp()).rejects.toThrow()
    })
    expect(result.current).toBe('full')
    put.mockRestore()
    expect(await db.table('boons').count()).toBe(0)
    await act(async () => {
      await setUp()
    })
    expect(result.current).toBeUndefined()
  })

  it('reports blocked storage, on reading and on writing', async () => {
    db.close({ disableAutoOpen: false })
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('no', 'SecurityError')
    })
    const { result } = renderHook(() => ({ problem: useStorageProblem(), today: useToday() }))
    await waitFor(() => expect(result.current.problem).toBe('blocked'))
    expect(result.current.today).toBeUndefined()
    await expect(setUp()).rejects.toThrow()
    open.mockRestore()
    db.close({ disableAutoOpen: false })
    await db.open()
  })
})
