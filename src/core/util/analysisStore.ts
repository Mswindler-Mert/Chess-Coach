export interface AnalysisEntry {
  gameId: string
  username: string
}

export interface AnalysisStoreDeps<T extends AnalysisEntry> {
  loadAll: (username: string) => Promise<T[]>
  /** Cheap key-only read, used while the full store is not in memory. Defaults to `loadAll`. */
  loadIds?: (username: string) => Promise<string[]>
}

export interface AnalysisStore<T extends AnalysisEntry> {
  getMany(username: string, ids: readonly string[]): Promise<(Readonly<T> | undefined)[]>
  all(username: string): Promise<Readonly<T>[]>
  /** Game ids with a record: from memory when loaded (or loading), else a keys-only read. */
  ids(username: string): Promise<string[]>
  put(record: T): void
  remove(gameId: string): void
  invalidate(username?: string): void
  version(): number
}

type PendingWrite<T> = { kind: 'put'; record: T } | { kind: 'remove'; gameId: string }

/**
 * In-memory per-user store of full `AnalysisRecord` objects.
 *
 * Loads all analyses for the active user once on demand, shares in-flight loads,
 * keeps only the most recently accessed user's map to bound memory, and returns
 * records without cloning (callers must treat them as read-only).
 */
export function createAnalysisStore<T extends AnalysisEntry>(
  deps: AnalysisStoreDeps<T>,
): AnalysisStore<T> {
  let currentUser: string | null = null
  let cache: Map<string, T> | null = null
  let pending: Promise<Map<string, T>> | null = null
  let generation = 0
  let rev = 0
  let pendingWrites: PendingWrite<T>[] = []

  function ensureUser(username: string): Promise<Map<string, T>> {
    if (currentUser === username) {
      if (cache) return Promise.resolve(cache)
      if (pending) return pending
    } else {
      currentUser = username
      cache = null
      pending = null
      pendingWrites = []
      generation++
    }

    const loadGen = generation
    const request = deps
      .loadAll(username)
      .then((records) => {
        const map = new Map<string, T>()
        for (const r of records) map.set(r.gameId, r)
        if (loadGen === generation && currentUser === username) {
          for (const op of pendingWrites) {
            if (op.kind === 'put') {
              map.set(op.record.gameId, op.record)
            } else {
              map.delete(op.gameId)
            }
          }
          pendingWrites = []
          cache = map
          pending = null
        }
        return map
      })
      .catch((error: unknown) => {
        if (loadGen === generation && currentUser === username) {
          pending = null
          pendingWrites = []
        }
        throw error
      })

    pending = request
    return request
  }

  return {
    async getMany(username, ids) {
      if (ids.length === 0) return []
      const map = await ensureUser(username)
      return ids.map((id) => map.get(id))
    },

    async ids(username) {
      if (currentUser === username && (cache || pending)) {
        const map = await ensureUser(username)
        return [...map.keys()]
      }
      if (deps.loadIds) return deps.loadIds(username)
      const map = await ensureUser(username)
      return [...map.keys()]
    },

    async all(username) {
      const map = await ensureUser(username)
      return [...map.values()]
    },

    put(record) {
      rev++
      if (currentUser !== record.username) return
      if (cache) {
        cache.set(record.gameId, record)
      } else if (pending) {
        pendingWrites.push({ kind: 'put', record })
      }
    },

    remove(gameId) {
      rev++
      if (cache) {
        cache.delete(gameId)
      } else if (pending) {
        pendingWrites.push({ kind: 'remove', gameId })
      }
    },

    invalidate(username) {
      rev++
      if (username === undefined || username === currentUser) {
        currentUser = null
        cache = null
        pending = null
        pendingWrites = []
        generation++
      }
    },

    version() {
      return rev
    },
  }
}
