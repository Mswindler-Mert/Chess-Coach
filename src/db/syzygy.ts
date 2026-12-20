import {
  isSyzygyEligible,
  normalizeSyzygyFen,
  querySyzygyTablebase,
  type SyzygyCacheAdapter,
  type SyzygyQueryOptions,
  type SyzygyResult,
} from '../core/endgames/syzygy'
import { db, type ChessCoachDb } from './schema'

export const SYZYGY_SETTINGS_KEY = 'syzygyCache:v1'
export const MAX_SYZYGY_CACHE_ENTRIES = 400

interface CacheState {
  map: Map<string, SyzygyResult>
  hydrated: boolean
  hydrating: Promise<void> | null
}

const states = new WeakMap<ChessCoachDb, CacheState>()

function stateFor(database: ChessCoachDb): CacheState {
  let st = states.get(database)
  if (!st) {
    st = { map: new Map(), hydrated: false, hydrating: null }
    states.set(database, st)
  }
  return st
}

function isValidStoredEntry(entry: unknown): entry is [string, SyzygyResult] {
  if (!Array.isArray(entry) || entry.length !== 2) return false
  const [fen, val] = entry
  if (typeof fen !== 'string' || !val || typeof val !== 'object') return false
  const rec = val as Record<string, unknown>
  return typeof rec.category === 'string' && Array.isArray(rec.moves)
}

async function ensureHydrated(database: ChessCoachDb): Promise<CacheState> {
  const st = stateFor(database)
  if (st.hydrated) return st
  if (!st.hydrating) {
    st.hydrating = (async () => {
      try {
        const record = await database.settings.get(SYZYGY_SETTINGS_KEY)
        if (Array.isArray(record?.value)) {
          const restored = new Map<string, SyzygyResult>()
          for (const item of record.value) {
            if (isValidStoredEntry(item)) {
              restored.set(item[0], item[1])
            }
          }
          // Merge any entries written before hydration completed on top (most-recent last).
          for (const [k, v] of st.map) {
            restored.delete(k)
            restored.set(k, v)
          }
          while (restored.size > MAX_SYZYGY_CACHE_ENTRIES) {
            const oldest = restored.keys().next().value
            if (oldest === undefined) break
            restored.delete(oldest)
          }
          st.map = restored
        }
      } catch {
        // Keep operating with the in-memory Map if IndexedDB is unavailable.
      } finally {
        st.hydrated = true
        st.hydrating = null
      }
    })()
  }
  await st.hydrating
  return st
}

function touchLru(map: Map<string, SyzygyResult>, key: string, value: SyzygyResult): void {
  map.delete(key)
  map.set(key, value)
  while (map.size > MAX_SYZYGY_CACHE_ENTRIES) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

async function persistMap(database: ChessCoachDb, map: Map<string, SyzygyResult>): Promise<void> {
  try {
    await database.settings.put({
      key: SYZYGY_SETTINGS_KEY,
      value: [...map.entries()],
    })
  } catch {
    // Ignore persistence failures so UI never crashes.
  }
}

/** Looks up a normalized FEN in the in-memory + IndexedDB (`db.settings`) LRU Syzygy cache. */
export async function getCachedSyzygy(
  fen: string,
  database: ChessCoachDb = db,
): Promise<SyzygyResult | null> {
  if (!isSyzygyEligible(fen)) return null
  const key = normalizeSyzygyFen(fen)
  const st = await ensureHydrated(database)
  const hit = st.map.get(key)
  if (!hit) return null
  touchLru(st.map, key, hit)
  return hit
}

/** Stores a Syzygy tablebase result in the LRU cache (bounded to `MAX_SYZYGY_CACHE_ENTRIES`). */
export async function setCachedSyzygy(
  fen: string,
  result: SyzygyResult,
  database: ChessCoachDb = db,
): Promise<void> {
  const key = normalizeSyzygyFen(fen)
  const st = await ensureHydrated(database)
  touchLru(st.map, key, result)
  await persistMap(database, st.map)
}

/** Creates a `SyzygyCacheAdapter` backed by `database.settings` + the in-memory LRU Map. */
export function createSyzygyDbCache(database: ChessCoachDb = db): SyzygyCacheAdapter {
  return {
    get: (normalizedFen) => getCachedSyzygy(normalizedFen, database),
    set: (normalizedFen, result) => setCachedSyzygy(normalizedFen, result, database),
  }
}

/** Fetches a `<= 7`-piece position from Syzygy tablebase with persistent IndexedDB LRU caching. */
export async function fetchSyzygyWithCache(
  fen: string,
  options?: Omit<SyzygyQueryOptions, 'cache'> & { database?: ChessCoachDb },
): Promise<SyzygyResult | null> {
  const database = options?.database ?? db
  return querySyzygyTablebase(fen, {
    ...options,
    cache: createSyzygyDbCache(database),
  })
}

/** Resets the in-memory Syzygy cache state for `database` (primarily for unit tests). */
export function resetSyzygyMemoryCache(database: ChessCoachDb = db): void {
  states.delete(database)
}
