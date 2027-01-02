/**
 * For the Android app, which carries the files of the day it was built: what the owner publishes
 * later is read from the web, and the last good copy is kept for offline starts.
 */
const CACHE = 'site-data'
const TIMEOUT_MS = 5000

/**
 * `url` from the web, else its kept copy, else null. `read` throws for anything this version of the
 * app does not understand, so a newer format never replaces what works.
 */
export async function readFresh<T>(url: string, read: (json: unknown) => T): Promise<T | null> {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (response.ok) {
      const value = read(await response.clone().json())
      await cache.put(url, response)
      return value
    }
  } catch {
    // Offline, too slow or not readable: use the kept copy.
  }
  const kept = await cache.match(url)
  if (!kept) return null
  try {
    return read(await kept.json())
  } catch {
    return null
  }
}
