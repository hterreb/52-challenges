/** A stand-in for Google Drive and for our sign-in route, in place of `fetch`. For tests only. */
import { vi } from 'vitest'

interface Kept {
  id: string
  revision: number
  modifiedTime: string
  trashed: boolean
  content: string
}

export function fakeGoogle() {
  const google = {
    files: [] as Kept[],
    seen: [] as { method: string; url: string; body?: string }[],
    online: true,
    /** Google takes the permission. */
    accepts: true,
    full: false,
    /** Runs once before the next upload, to stage a race. */
    beforeUpload: undefined as undefined | (() => Promise<unknown>),
    /** Another phone writes the file, or the first one. */
    writeElsewhere(content: string) {
      const [file] = google.files
      if (file) Object.assign(file, { content, revision: file.revision + 1 })
      else google.files.push({ id: 'elsewhere', revision: 1, modifiedTime: '2027-01-02T10:00:00Z', trashed: false, content })
    },
  }
  const about = ({ id, revision, modifiedTime, trashed }: Kept) => ({ id, headRevisionId: `r${revision}`, modifiedTime, trashed })
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const method = init.method!
    const url = new URL(path, 'https://app.example')
    if (!google.online) throw new TypeError('offline')
    google.seen.push({ method, url: path, body: init.body as string | undefined })
    if (url.pathname.startsWith('/api/drive/')) {
      const permission = url.pathname.endsWith('sign-in') ? { permission: 'lasting' } : {}
      return google.accepts ? json({ access: 'access', seconds: 3600, ...permission }) : json({ error: 'forbidden' }, 403)
    }
    if (url.origin !== 'https://www.googleapis.com') return json({ error: 'not_found' }, 404)
    if ((init.headers as Record<string, string>).authorization !== 'Bearer access') return json({}, 401)
    const id = url.pathname.split('/files/')[1]
    const file = google.files.find((f) => f.id === id)
    if (id && !file) return json({}, 404)
    if (method === 'GET') {
      if (!file) return json({ files: google.files.filter((f) => !f.trashed).slice(0, 1).map(about) })
      return url.searchParams.get('alt') === 'media' ? new Response(file.content) : json(about(file))
    }
    await google.beforeUpload?.()
    google.beforeUpload = undefined
    if (google.full) return json({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 403)
    // The second part of the body, after its own header.
    const content = (init.body as string).split('\r\n')[7]!
    if (file) {
      Object.assign(file, { content, revision: file.revision + 1 })
      return json(about(file))
    }
    google.files.push({ id: `file${google.files.length + 1}`, revision: 1, modifiedTime: '2027-01-02T10:00:00Z', trashed: false, content })
    return json(about(google.files.at(-1)!))
  })
  return google
}
