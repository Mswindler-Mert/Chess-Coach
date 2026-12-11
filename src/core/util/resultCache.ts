export interface ResultCache<T> {
  get(key: string): T | undefined
  set(key: string, value: T): void
  clear(): void
}

/** Small in-memory LRU cache for stale-while-revalidate page bundles. */
export function createResultCache<T>(max = 8): ResultCache<T> {
  const entries = new Map<string, T>()

  return {
    get(key) {
      if (!entries.has(key)) return undefined
      const value = entries.get(key) as T
      entries.delete(key)
      entries.set(key, value)
      return value
    },

    set(key, value) {
      if (max <= 0) return
      if (entries.has(key)) entries.delete(key)
      entries.set(key, value)
      while (entries.size > max) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        entries.delete(oldest)
      }
    },

    clear() {
      entries.clear()
    },
  }
}
