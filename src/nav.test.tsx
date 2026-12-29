import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NavProvider, useNav } from './nav'

const names = (nav: ReturnType<typeof useNav>) => nav.sheets.map((sheet) => sheet.name)

it('stacks sheets, and back closes the front one', async () => {
  const { result } = renderHook(useNav, { wrapper: NavProvider })
  act(() => result.current.open('settings'))
  act(() => result.current.open('reminders'))
  expect(names(result.current)).toEqual(['settings', 'reminders'])
  act(() => history.back())
  await waitFor(() => expect(names(result.current)).toEqual(['settings']))
  act(() => result.current.close())
  await waitFor(() => expect(names(result.current)).toEqual([]))
})

it('goTo closes everything and shows the tab', async () => {
  const { result } = renderHook(useNav, { wrapper: NavProvider })
  act(() => result.current.open('settings'))
  act(() => result.current.open('people'))
  act(() => result.current.goTo('cards'))
  await waitFor(() => expect(names(result.current)).toEqual([]))
  expect(result.current.tab).toBe('cards')
})

afterEach(() => {
  history.replaceState(null, '', '/')
  vi.unstubAllEnvs()
})

it('has an address for the privacy text and for no other sheet (D87)', () => {
  vi.stubEnv('DEV', false)
  const at = (query: string) => {
    history.replaceState(null, '', `/${query}`)
    return names(renderHook(useNav, { wrapper: NavProvider }).result.current)
  }
  expect(at('?sheet=privacy')).toEqual(['privacy'])
  expect(at('?sheet=settings')).toEqual([])
  expect(at('')).toEqual([])
})
