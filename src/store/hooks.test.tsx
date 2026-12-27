import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dispatch, eraseEverything, useBoons, useDevice, useNow, useStorageProblem, useToday, useYear, saveDevice } from '.'
import { db } from './db'

vi.mock('../domain/engine', async () => ({ engine: (await import('./testData')).fakeEngine }))

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await eraseEverything()
})

const setUp = () => dispatch({ type: 'completeSetup', hiddenTopics: [], startOn: '2027-01-04', country: 'GB' })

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
