// Example backend as a Cloudflare Worker: a keyed API proxy, a Widget endpoint and a notification queue.
// The handlers use only Request, Response and a KV-style store, so they port to other runtimes.
//
// Bindings: STORE (KV namespace), UPSTREAM_KEY (secret).
// This is a starting point. Before real use, add sign-in and rate limits: anything shipped in the
// package can be read by anyone, so an app token does not protect the proxy.

const UPSTREAM = 'https://api.example.com'
const ALLOWED_PATHS = new Set(['/v1/forecast']) // never forward arbitrary paths with your key
const EVENT_TTL = 24 * 3600 // seconds

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } })

/** Called by the WebView, so it needs CORS. */
async function proxy(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const path = url.pathname.slice('/api'.length)
  if (request.method !== 'GET' || !ALLOWED_PATHS.has(path)) return json({ error: 'not found' }, 404, CORS)
  const res = await fetch(UPSTREAM + path + url.search, { headers: { Authorization: `Bearer ${env.UPSTREAM_KEY}` }, signal: AbortSignal.timeout(10_000) })
  return new Response(res.body, { status: res.status, headers: { ...CORS, 'Content-Type': res.headers.get('Content-Type') ?? 'application/json' } })
}

const recipientOf = request => {
  const id = request.headers.get('X-EvenHub-Recipient-Id')
  return id && id.length <= 256 ? encodeURIComponent(id) : null
}

/** Called by the phone app, not the WebView: no CORS. Must match defaultData.response in manifest.json. */
async function widget(request, env, url) {
  // Link a signed-in user to these glasses: the settings page saves a one-time code, the manifest maps it to ?code=
  const recipient = recipientOf(request)
  const code = url.searchParams.get('code')
  const user = code && /^[\w-]{8,64}$/.test(code) ? await env.STORE.get(`code:${code}`) : null
  if (user && recipient) await env.STORE.put(`recipient:${user}`, recipient)
  return json({ headline: '3 tasks left', detail: 'Next: call the plumber' })
}

/** Phone app polls this. Remove what it acknowledges, return the oldest event WITHOUT removing it. */
async function notifications(request, env) {
  const recipient = recipientOf(request)
  if (request.method !== 'POST' || !recipient) return json({ error: 'bad request' }, 400)
  const body = await request.json().catch(() => null)
  const received = Array.isArray(body?.receivedIds) ? body.receivedIds.filter(id => typeof id === 'string').slice(0, 64) : []
  await Promise.all(received.map(id => env.STORE.delete(`event:${recipient}:${id}`)))
  // One key per event, so enqueueing and acknowledging cannot overwrite each other. Deletes can take a
  // moment to show in the list, so skip acknowledged IDs explicitly.
  const { keys } = await env.STORE.list({ prefix: `event:${recipient}:`, limit: 100 })
  const next = keys.find(k => !received.includes(k.name.slice(`event:${recipient}:`.length)))
  const event = next && JSON.parse((await env.STORE.get(next.name)) ?? 'null')
  return json({ notification: event ? { available: true, ...event } : { available: false } })
}

/** Call from your own code when something happens. IDs sort by time, so the oldest is delivered first. */
export async function enqueue(env, user, { title, description }) {
  const recipient = await env.STORE.get(`recipient:${user}`)
  if (!recipient || !description?.trim()) return null
  const id = `${String(Date.now()).padStart(14, '0')}-${crypto.randomUUID()}`
  await env.STORE.put(`event:${recipient}:${id}`, JSON.stringify({ id, title, description }), { expirationTtl: EVENT_TTL })
  return id
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    try {
      if (url.pathname.startsWith('/api/')) return await proxy(request, env, url)
      if (url.pathname === '/widget' && request.method === 'GET') return await widget(request, env, url)
      if (url.pathname === '/notifications') return await notifications(request, env)
      return json({ error: 'not found' }, 404)
    } catch (err) {
      console.error(err)
      return json({ error: 'server error' }, 502, url.pathname.startsWith('/api/') ? CORS : {})
    }
  },
}
