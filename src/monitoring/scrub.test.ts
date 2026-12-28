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
  )
  expect(JSON.stringify(event)).not.toMatch(/secret|1\.2\.3\.4/)
  expect(event.exception!.values![0]).toMatchObject({
    type: 'TypeError',
    stacktrace: { frames: [{ filename: 'https://app.example/assets/a.js', lineno: 3 }] },
  })
  expect(event.sdk).toMatchObject({ settings: { infer_ip: 'never' } })
})
