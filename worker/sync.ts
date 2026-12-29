/** One encrypted blob for each sync ID (D14). The server only ever sees ciphertext. */
import { MAX_SYNC_DATA, SYNC_EXPIRY_MONTHS, SYNC_ROOM } from '../src/net/contract'
import { bearer, fail, hash, isObject, json, matches, readJson, type Env } from './http'

interface Row {
  token_hash: string
  version: number
  data: string
}

export async function sync(request: Request, env: Env, id: string): Promise<Response> {
  const { method } = request
  if (!['GET', 'PUT', 'DELETE'].includes(method)) return fail(404, 'not_found')
  // Deleting stays possible after sync is switched off.
  if (env.SYNC_ENABLED !== 'true' && method !== 'DELETE') return fail(503, 'sync_off')
  const token = bearer(request)
  if (!/^[A-Za-z0-9_-]{22,64}$/.test(id) || !token || !/^[A-Za-z0-9_-]{43,64}$/.test(token)) return fail(400, 'bad_request')

  const { results, meta } = await env.DB.prepare('SELECT token_hash, version, data FROM sync WHERE id = ?').bind(id).run<Row>()
  const row = results[0]
  if (row && !(await matches(token, row.token_hash))) return fail(403, 'forbidden')

  if (method === 'DELETE') {
    await env.DB.prepare('DELETE FROM sync WHERE id = ?').bind(id).run()
    return json({ ok: true })
  }
  if (method === 'GET') {
    if (!row) return fail(404, 'not_found')
    await env.DB.prepare('UPDATE sync SET used_at = ? WHERE id = ?').bind(Date.now(), id).run()
    return json({ version: row.version, data: row.data })
  }

  const read = await readJson(request, MAX_SYNC_DATA + 100)
  if (read instanceof Response) return read
  if (!isObject(read.body, ['version', 'data'])) return fail(400, 'bad_request')
  const { version, data } = read.body
  if (!Number.isSafeInteger(version) || (version as number) < 0) return fail(400, 'bad_request')
  if (typeof data !== 'string' || !/^[A-Za-z0-9+/_=-]+$/.test(data)) return fail(400, 'bad_request')
  if (data.length > MAX_SYNC_DATA) return fail(413, 'too_large')
  // Each person has one copy, and a new one replaces it. So only the size of all of them has a limit (D81).
  if (meta.size_after > (row ? SYNC_ROOM.change : SYNC_ROOM.create)) return fail(507, 'full')

  // The version is checked in the write itself, so two phones cannot both win.
  const write =
    version === 0
      ? env.DB.prepare(
          `INSERT INTO sync (id, token_hash, version, data, used_at)
           VALUES (?, ?, 1, ?, ?) ON CONFLICT (id) DO NOTHING`,
        ).bind(id, await hash(token), data, Date.now())
      : env.DB.prepare(
          'UPDATE sync SET version = version + 1, data = ?, used_at = ? WHERE id = ? AND version = ?',
        ).bind(data, Date.now(), id, version)
  if ((await write.run()).meta.changes) return json({ version: (version as number) + 1 })
  const current = await env.DB.prepare('SELECT version FROM sync WHERE id = ?').bind(id).first<{ version: number }>()
  return json({ error: 'conflict', version: current?.version ?? 0 }, 409)
}

export async function deleteUnused(env: Env, now: number): Promise<void> {
  const limit = new Date(now)
  limit.setUTCMonth(limit.getUTCMonth() - SYNC_EXPIRY_MONTHS)
  await env.DB.prepare('DELETE FROM sync WHERE used_at < ?').bind(limit.getTime()).run()
}
