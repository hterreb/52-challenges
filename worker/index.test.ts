import { expect, it } from 'vitest'
import worker, { type Env } from './index'
import { ctx } from './test-env'

const call = (path: string) =>
  worker.fetch(new Request(`http://localhost${path}`) as Parameters<typeof worker.fetch>[0], {} as Env, ctx)

it('answers the health check', async () => {
  const response = await call('/api/health')
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ ok: true })
})

it('answers other API paths with a JSON 404', async () => {
  const response = await call('/api/nothing')
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'not_found' })
})
