// node --test "maintenance/tests/*.mjs"
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker, { enqueue } from '../../skills/even-g2-apps/assets/backend/worker.js'

const kv = () => {
  const data = new Map()
  return { data, get: async k => data.get(k) ?? null, put: async (k, v) => void data.set(k, v), delete: async k => void data.delete(k),
    list: async ({ prefix, limit }) => ({ keys: [...data.keys()].filter(k => k.startsWith(prefix)).sort().slice(0, limit).map(name => ({ name })) }) }
}
const call = (env, path, init) => worker.fetch(new Request('https://w.test' + path, init), env)
const poll = async (env, receivedIds, id = 'rcpt/1') => (await call(env, '/notifications', { method: 'POST', headers: { 'X-EvenHub-Recipient-Id': id }, body: JSON.stringify({ receivedIds }) })).json()

test('queue: oldest first, repeats until acknowledged, then moves on', async () => {
  const env = { STORE: kv() }
  await env.STORE.put('code:abcdefgh', 'kim')
  await call(env, '/widget?code=abcdefgh', { headers: { 'X-EvenHub-Recipient-Id': 'rcpt/1' } })
  const a = await enqueue(env, 'kim', { title: 'A', description: 'first' })
  await new Promise(r => setTimeout(r, 5))
  const b = await enqueue(env, 'kim', { title: 'B', description: 'second' })
  assert.equal((await poll(env, [])).notification.id, a)
  assert.equal((await poll(env, [])).notification.id, a)
  assert.equal((await poll(env, [a])).notification.id, b)
  assert.equal((await poll(env, [a])).notification.id, b)
  assert.deepEqual(await poll(env, [b]), { notification: { available: false } })
})

test('queue: another recipient sees nothing, and bad input is refused', async () => {
  const env = { STORE: kv() }
  await env.STORE.put('recipient:kim', 'rcpt%2F1')
  await enqueue(env, 'kim', { title: 'A', description: 'first' })
  assert.equal((await poll(env, [], 'rcpt/2')).notification.available, false)
  assert.equal((await call(env, '/notifications', { method: 'POST', body: '{}' })).status, 400)
  assert.equal(await enqueue(env, 'kim', { description: '  ' }), null)
  assert.equal(await enqueue(env, 'nobody', { description: 'x' }), null)
})

test('widget: response matches the sample data in the manifest', async () => {
  const { readFileSync } = await import('node:fs')
  const manifest = JSON.parse(readFileSync(new URL('../../skills/even-g2-apps/assets/widget/manifest.json', import.meta.url)))
  const res = await call({ STORE: kv() }, '/widget')
  assert.deepEqual(Object.keys(await res.json()).sort(), Object.keys(manifest.defaultData.response).sort())
})

test('proxy: adds the key, only for allowed paths, and always sends CORS', async t => {
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url, init) => { seen.push([url, init.headers.Authorization]); return new Response('{"ok":1}', { headers: { 'Content-Type': 'application/json' } }) })
  const env = { STORE: kv(), UPSTREAM_KEY: 'k' }
  const ok = await call(env, '/api/v1/forecast?q=1')
  assert.deepEqual(seen, [['https://api.example.com/v1/forecast?q=1', 'Bearer k']])
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), '*')
  for (const [path, method] of [['/api/v1/admin', 'GET'], ['/api/v1/forecast', 'DELETE'], ['/api//evil.test', 'GET']]) assert.equal((await call(env, path, { method })).status, 404)
  assert.equal(seen.length, 1)
  assert.equal((await call(env, '/api/v1/forecast', { method: 'OPTIONS' })).status, 204)
})
