// Network helpers for an Even Hub WebView. Copy into src/.
// Every origin needs a whitelist entry in app.json AND CORS headers from the server.
import type { Glasses } from './glasses'

export class NetError extends Error {
  constructor(readonly kind: 'offline' | 'timeout' | 'http' | 'blocked' | 'format', message: string, readonly status = 0) {
    super(message)
  }
}

export async function getJson<T>(url: string, init: Omit<RequestInit, 'signal'> = {}, timeoutMs = 10_000): Promise<T> {
  const signal = AbortSignal.timeout(timeoutMs)
  let res: Response
  try {
    res = await fetch(url, { ...init, signal })
  } catch {
    // WebKit reports a timeout as a plain abort, so ask the signal instead of reading the error.
    if (signal.aborted) throw new NetError('timeout', `No answer from ${new URL(url).host}`)
    if (!navigator.onLine) throw new NetError('offline', 'No connection')
    // The browser hides the reason: a missing whitelist entry and missing CORS headers look the same.
    throw new NetError('blocked', `Blocked: check whitelist and CORS for ${new URL(url).origin}`)
  }
  if (!res.ok) throw new NetError('http', `${new URL(url).host} answered ${res.status}`, res.status)
  try {
    return (await res.json()) as T
  } catch {
    throw new NetError('format', `Unreadable answer from ${new URL(url).host}`)
  }
}

export interface Cached<T> { data: T; at: number; /** Shown because the refresh failed. */ stale: boolean }

/** Fresh cache, else load, else the old copy. Throws only when there is nothing to show. */
export async function cached<T>(glasses: Glasses, key: string, maxAgeMs: number, load: () => Promise<T>): Promise<Cached<T>> {
  const old = await glasses.load<{ data: T; at: number } | null>(key, null)
  if (old && Date.now() - old.at < maxAgeMs) return { ...old, stale: false }
  try {
    const next = { data: await load(), at: Date.now() }
    await glasses.save(key, next).catch(err => console.warn(err)) // showing data matters more than caching it
    return { ...next, stale: false }
  } catch (err) {
    if (old) return { ...old, stale: true }
    throw err
  }
}
