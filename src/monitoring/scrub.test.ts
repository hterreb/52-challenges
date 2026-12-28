import { expect, it } from 'vitest'
import { scrubApp } from './scrub'

it('keeps the kind of error and the place, and nothing else', () => {
  const event = scrubApp(
    {
      type: undefined,
      message: 'secret',
      user: { ip_address: '1.2.3.4' },
      extra: { note: 'secret' },
      breadcrumbs: [{ message: 'secret' }],
      request: { url: 'https://app.example/?q=secret#secret', headers: { Referer: 'secret' } },
      exception: {
        values: [
          {
            type: 'TypeError',
            value: 'secret',
            mechanism: { type: 'onerror', handled: false, data: { handler: 'secret' } },
            stacktrace: {
              frames: [{ filename: 'https://app.example/assets/a.js?v=secret#secret', lineno: 3, vars: { a: 'secret' } }],
            },
          },
        ],
      },
    },
    'Browser/1',
    'https://app.example',
  )
  expect(JSON.stringify(event)).not.toMatch(/secret|1\.2\.3\.4/)
  expect(event.exception!.values![0]).toMatchObject({
    type: 'TypeError',
    stacktrace: { frames: [{ filename: 'https://app.example/assets/a.js', lineno: 3 }] },
  })
  expect(event.sdk).toMatchObject({ settings: { infer_ip: 'never' } })
})

/** One error whose parts are texts, as they come from a message or from somebody who makes up a report. */
const made = (parts: { type?: string; frames?: object[]; images?: object[]; [key: string]: unknown }) => {
  const { type = 'Error', frames = [], images, ...rest } = parts
  const debug_meta = images && { images }
  const event = { ...rest, debug_meta, exception: { values: [{ type, stacktrace: { frames } }] } } as unknown as Parameters<typeof scrubApp>[0]
  return scrubApp(event, 'x'.repeat(5000), 'https://app.example')
}

it('keeps only places in the app’s own files, because a line of the message can look like one', () => {
  const ours = 'https://app.example/assets/index-Ab_1.js'
  const event = made({
    frames: [
      { filename: 'home with Anna Example, felt ill', function: '?' },
      { filename: 'cardiology, 3 pm', function: 'Dr Smith' },
      { filename: 'https://app.example/assets/ felt ill.js', function: 'a' },
      { filename: 'https://app.example.evil.example/assets/a.js', function: 'a' },
      { filename: '<anonymous>', function: 'Array.map' },
      { function: 'a' },
      { filename: ours, function: 'Dr Smith', lineno: 1, colno: 2, in_app: true },
      { filename: ours, function: 'async Object.<anonymous> [as run]', lineno: 3, colno: 4, in_app: true },
    ],
    images: [
      { type: 'sourcemap', code_file: ours, debug_id: '12345678-1234-1234-1234-123456789abc', note: 'secret' },
      { type: 'sourcemap', code_file: ours, debug_id: 'felt ill' },
      { type: 'sourcemap', code_file: 'cardiology', debug_id: '12345678-1234-1234-1234-123456789abc' },
    ],
  })
  expect(event.exception!.values![0].stacktrace!.frames).toEqual([
    { filename: ours, function: undefined, lineno: 1, colno: 2, in_app: true },
    { filename: ours, function: 'async Object.<anonymous> [as run]', lineno: 3, colno: 4, in_app: true },
  ])
  expect(event.debug_meta!.images).toEqual([{ type: 'sourcemap', code_file: ours, debug_id: '12345678-1234-1234-1234-123456789abc' }])
})

it('keeps no free text in any field, and no long one', () => {
  const text = 'Your account is locked, visit https://evil.example'
  const event = made({
    type: text, event_id: text, timestamp: text, platform: text, level: text, release: text, environment: text, sdk: { name: text, version: text },
  })
  expect(JSON.stringify(event)).not.toContain('evil')
  expect(event.exception!.values![0].type).toBe('Error')
  expect(event.request!.headers!['User-Agent']).toHaveLength(300)
  expect(made({ type: 'x'.repeat(41) }).exception!.values![0].type).toBe('Error')
  expect(made({ type: 'RangeError' }).exception!.values![0].type).toBe('RangeError')
})
