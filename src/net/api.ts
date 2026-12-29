/** The one place the app calls `fetch`. Only the app’s own server, and Google Drive if the person turned that on (D87). Every answer is JSON. */
export interface Answer<T> {
  /** 0: no answer from the API (offline, or no server behind this site). */
  status: number
  body?: T
}

export async function api<T>(method: string, path: string, options: { body?: unknown; token?: string; type?: string } = {}): Promise<Answer<T>> {
  // A body with a `type` is sent as it is.
  const { body, token, type } = options
  try {
    const response = await fetch(path, {
      method,
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'content-type': type ?? 'application/json' }),
      },
      body: body === undefined ? undefined : type ? (body as string) : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    // A site without the API answers with a page, which is not JSON.
    return { status: response.status, body: (await response.json()) as T }
  } catch {
    return { status: 0 }
  }
}

/** Runs jobs one after the other. */
export function queue() {
  let last: Promise<unknown> = Promise.resolve()
  return <T>(job: () => Promise<T>): Promise<T> => {
    const next = last.then(job)
    last = next.catch(() => {})
    return next
  }
}
