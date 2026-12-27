/** Plain daily counters (D13): no ID, no IP address, no user agent. */
import { MAX_USAGE_ENTRIES, MAX_USAGE_N, USAGE_COUNTERS, type UsageRequest } from '../src/net/contract'
import { fail, isObject, json, readJson, type Env } from './http'

const isKey = (key: unknown) =>
  typeof key === 'string' &&
  ((USAGE_COUNTERS as readonly string[]).includes(key) || /^(hidden|swapped):(own|lib:[a-z0-9-]{1,40})$/.test(key))

function parse(body: unknown): UsageRequest['counts'] | undefined {
  if (!isObject(body, ['counts'])) return
  const { counts } = body
  if (!Array.isArray(counts) || counts.length < 1 || counts.length > MAX_USAGE_ENTRIES) return
  const valid = counts.every(
    (c) => isObject(c, ['key', 'n']) && isKey(c.key) && Number.isInteger(c.n) && (c.n as number) >= 1 && (c.n as number) <= MAX_USAGE_N,
  )
  if (!valid || new Set(counts.map((c) => c.key)).size !== counts.length) return
  return counts
}

export async function usage(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return fail(404, 'not_found')
  const read = await readJson(request, 4096)
  if (read instanceof Response) return read
  const counts = parse(read.body)
  if (!counts) return fail(400, 'bad_request')
  // One statement for all entries, to stay within the query limit.
  await env.DB.prepare(
    `INSERT INTO usage (day, key, count)
     SELECT ?1, value ->> 'key', value ->> 'n' FROM json_each(?2) WHERE true
     ON CONFLICT (day, key) DO UPDATE SET count = count + excluded.count`,
  )
    .bind(new Date().toISOString().slice(0, 10), JSON.stringify(counts))
    .run()
  return json({ ok: true })
}
