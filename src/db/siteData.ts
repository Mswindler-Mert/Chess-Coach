/**
 * For the Android app, which carries the files of the day it was built: what the owner publishes
 * later is read from the web, and the last good copy is kept for offline starts.
 */
declare const __BUILD_ID__: string

const TIMEOUT_MS = 5000
const PREFIX = 'site-data'
// One per build: after an update the files inside the new APK are newer than the kept copies.
const CACHE = `${PREFIX}-${__BUILD_ID__}`

/** The cache of this build, without those of earlier ones; null when the phone refuses storage. */
async function openCache(): Promise<Cache | null> {
  try {
    const old = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE)
    await Promise.all(old.map((key) => caches.delete(key)))
    return await caches.open(CACHE)
  } catch {
    return null
  }
}

/**
 * `url` from the web, else its kept copy, else null. `read` throws for anything this version of the
 * app does not understand, so a newer format never replaces what works.
 */
export async function readFresh<T>(url: string, read: (json: unknown) => T): Promise<T | null> {
  const cache = await openCache()
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (response.ok) {
      const copy = response.clone()
      const value = read(await response.json())
      // A full phone keeps no copy, but what was just read is still good.
      await cache?.put(url, copy).catch(() => undefined)
      return value
    }
  } catch {
    // Offline, too slow or not readable: use the kept copy.
  }
  try {
    const kept = await cache?.match(url)
    return kept ? read(await kept.json()) : null
  } catch {
    return null
  }
}
