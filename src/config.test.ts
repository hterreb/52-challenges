import { expect, it } from 'vitest'
import { APP_NAME, THEME_COLOR, THEME_COLOR_DARK } from './config'

// The app build has no Node types, so the styles are read from disk without them.
// @ts-ignore
import { readFileSync } from 'node:fs'

it('has a name for the app', () => {
  expect(APP_NAME.trim()).not.toBe('')
})

it('uses the app background as theme colour in both modes (D46)', () => {
  const css: string = readFileSync(new URL('./ui/tokens.css', import.meta.url), 'utf8')
  const tables = [...css.matchAll(/--table:\s*(#\w+)/g)].map((m) => m[1])
  expect(tables).toEqual([THEME_COLOR, THEME_COLOR_DARK, THEME_COLOR_DARK])
})
