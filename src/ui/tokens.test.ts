import { describe, expect, it } from 'vitest'

// The app build has no Node types, and Vitest empties CSS imports, so the files are read from disk.
// @ts-ignore
import { readFileSync } from 'node:fs'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = read('./tokens.css')
const ui = read('./ui.css')
const guide = read('../../docs/design-guide.html')

/** The declarations of the block that starts with `selector {`. */
function block(source: string, selector: string): Record<string, string> {
  const start = source.indexOf(`${selector} {`)
  expect(start, selector).toBeGreaterThanOrEqual(0)
  const body = source.slice(start, source.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}

const light = block(css, ':root')
const forced = block(css, ":root[data-theme='dark']")
const followed = block(css, ":root:not([data-theme='light'])")

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[0-9A-F]{6}$/i)
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const SUITS = ['body', 'without', 'mind', 'people']

/* Text needs 4.5 to 1; shapes and control edges need 3 to 1. */
const PAIRS: [string, string, number][] = [
  ['ink', 'card', 4.5],
  ['ink', 'table', 4.5],
  ['ink-soft', 'card', 4.5],
  ['ink-soft', 'table', 4.5],
  ['on-ink', 'ink', 4.5],
  // Corner numbers and week cards.
  ...SUITS.map((s): [string, string, number] => [s, 'card', 4.5]),
  ...SUITS.map((s): [string, string, number] => [s, 'table', 3]),
  // Outlines of missed and coming days.
  ['waiting', 'card', 3],
  ['boon-edge', 'card', 3],
  ['boon-edge', 'table', 3],
  ['boon-ink', 'boon', 4.5],
]

describe.each([
  ['light', light],
  ['dark', { ...light, ...forced }],
])('contrast, %s', (_, tokens) => {
  it.each(PAIRS)('%s on %s is at least %s to 1', (fg, bg, min) => {
    expect(contrast(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min)
  })
})

describe('tokens', () => {
  it('follows the phone with the same dark colours that data-theme forces', () => {
    expect(followed).toEqual(forced)
  })

  it('gives every light colour a dark one', () => {
    const colours = Object.keys(light).filter((k) => light[k]!.startsWith('#'))
    expect(Object.keys(forced)).toEqual(colours)
  })

  it('matches the block to copy in the design guide', () => {
    const copy = guide.slice(guide.indexOf('<pre'), guide.indexOf('</pre>'))
    expect(block(copy, ':root')).toEqual(light)
    expect(block(copy, ":root[data-theme='dark']")).toEqual(forced)
  })

  it('defines every variable the stylesheet uses', () => {
    const own = new Set(['suit', 'pip', 'art', 'ground'])
    const missing = [...ui.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]!).filter((n) => !(n in light) && !own.has(n))
    expect(missing).toEqual([])
  })
})
