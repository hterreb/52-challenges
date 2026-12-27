export interface Env {
  DB: D1Database
}

export default {
  async fetch(request, _env, _ctx) {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/health') return Response.json({ ok: true })
    return Response.json({ error: 'not_found' }, { status: 404 })
  },
  async scheduled(_controller, _env, _ctx) {
    // Reminders are sent from here. Not built yet.
  },
} satisfies ExportedHandler<Env>
