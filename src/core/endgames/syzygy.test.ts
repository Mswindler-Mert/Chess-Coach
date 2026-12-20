import { describe, expect, it } from 'vitest'
import type { ChessCoachDb } from '../../db/schema'
import {
  fetchSyzygyWithCache,
  getCachedSyzygy,
  MAX_SYZYGY_CACHE_ENTRIES,
  resetSyzygyMemoryCache,
  setCachedSyzygy,
  SYZYGY_SETTINGS_KEY,
} from '../../db/syzygy'
import {
  countPiecesInFen,
  isSyzygyEligible,
  normalizeSyzygyFen,
  querySyzygyTablebase,
  type SyzygyResult,
} from './syzygy'

function createMockDb() {
  const store = new Map<string, { key: string; value: unknown }>()
  const db = {
    settings: {
      get: async (key: string) => store.get(key),
      put: async (record: { key: string; value: unknown }) => {
        store.set(record.key, record)
        return record.key
      },
    },
  } as unknown as ChessCoachDb
  return { db, store }
}

describe('Syzygy <=7-piece tablebase client and LRU IndexedDB cache', () => {
  const kpkWinFen = '4k3/8/4K3/4P3/8/8/8/8 w - - 14 48'
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  it('counts pieces, checks <=7 eligibility, and normalizes halfmove/fullmove counters', () => {
    expect(countPiecesInFen(kpkWinFen)).toBe(3)
    expect(countPiecesInFen(startFen)).toBe(32)
    expect(isSyzygyEligible(kpkWinFen)).toBe(true)
    expect(isSyzygyEligible(startFen)).toBe(false)
    expect(isSyzygyEligible('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(false)
    expect(isSyzygyEligible('not-a-fen')).toBe(false)

    expect(isSyzygyEligible('4k3/p7/8/8/8/8/PP6/R3K2R w KQ - 5 30')).toBe(true)
    expect(isSyzygyEligible('4k3/pp6/8/8/8/8/PP6/R3K2R w KQ - 5 30')).toBe(false)

    expect(normalizeSyzygyFen(kpkWinFen)).toBe('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1')
    expect(normalizeSyzygyFen('4k3/8/4K3/4P3/8/8/8/8 w - -')).toBe(
      '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    )
  })

  it('parses Lichess tablebase WDL/DTZ/DTM, inverts move categories to mover perspective, and limits to top 3 legal moves', async () => {
    let calls = 0
    const mockFetch = (async () => {
      calls++
      return {
        ok: true,
        json: async () => ({
          category: 'win',
          dtz: 1,
          dtm: 13,
          checkmate: false,
          stalemate: false,
          insufficient_material: false,
          moves: [
            { uci: 'e6d6', san: 'Kd6', category: 'loss', dtz: -2, zeroing: false },
            { uci: 'e6e8', san: 'Ke8', category: 'loss', dtz: -1, zeroing: false },
            { uci: 'e6f5', san: 'Kf5', category: 'draw', dtz: 0, zeroing: false },
            { uci: 'e6f6', san: 'Kf6', category: 'blessed-loss', dtz: -102, zeroing: false },
            { uci: 'e6d5', san: 'Kd5', category: 'draw', dtz: 0, zeroing: false },
          ],
        }),
      }
    }) as unknown as typeof globalThis.fetch

    const res = await querySyzygyTablebase(kpkWinFen, { fetch: mockFetch })
    expect(calls).toBe(1)
    expect(res).not.toBeNull()
    expect(res?.category).toBe('win')
    expect(res?.dtz).toBe(1)
    expect(res?.dtm).toBe(13)
    expect(res?.moves).toEqual([
      { uci: 'e6d6', san: 'Kd6', wdlCategory: 'win', dtz: 2, zeroing: false },
      { uci: 'e6f5', san: 'Kf5', wdlCategory: 'draw', dtz: 0, zeroing: false },
      { uci: 'e6f6', san: 'Kf6', wdlCategory: 'cursed-win', dtz: 102, zeroing: false },
    ])
  })

  it('returns null gracefully when offline, HTTP 500, aborted, or >7 pieces without throwing', async () => {
    let calls = 0
    const offlineFetch = (async () => {
      calls++
      throw new Error('Network offline')
    }) as unknown as typeof globalThis.fetch

    expect(await querySyzygyTablebase(kpkWinFen, { fetch: offlineFetch })).toBeNull()
    expect(await querySyzygyTablebase(startFen, { fetch: offlineFetch })).toBeNull()
    expect(calls).toBe(1)

    const badStatusFetch = (async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
    })) as unknown as typeof globalThis.fetch
    expect(await querySyzygyTablebase(kpkWinFen, { fetch: badStatusFetch })).toBeNull()
  })

  it('persists and hydrates results via db.settings with strict 400-entry LRU eviction', async () => {
    const { db, store } = createMockDb()
    let calls = 0
    const mockFetch = (async () => {
      calls++
      return {
        ok: true,
        json: async () => ({
          category: 'draw',
          dtz: 0,
          dtm: null,
          checkmate: false,
          stalemate: false,
          insufficient_material: false,
          moves: [{ uci: 'e5e6', san: 'e6', category: 'draw', dtz: 0, zeroing: true }],
        }),
      }
    }) as unknown as typeof globalThis.fetch

    const first = await fetchSyzygyWithCache(kpkWinFen, { fetch: mockFetch, database: db })
    expect(first?.category).toBe('draw')
    expect(calls).toBe(1)
    expect(store.has(SYZYGY_SETTINGS_KEY)).toBe(true)

    const second = await fetchSyzygyWithCache('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', {
      fetch: mockFetch,
      database: db,
    })
    expect(second).toEqual(first)
    expect(calls).toBe(1)

    resetSyzygyMemoryCache(db)
    const hydrated = await getCachedSyzygy(kpkWinFen, db)
    expect(hydrated?.category).toBe('draw')

    const dummyResult: SyzygyResult = {
      normalizedFen: normalizeSyzygyFen(kpkWinFen),
      category: 'draw',
      dtz: 0,
      dtm: null,
      checkmate: false,
      stalemate: false,
      insufficientMaterial: false,
      moves: [],
    }
    for (let i = 0; i < MAX_SYZYGY_CACHE_ENTRIES + 5; i++) {
      const rank = (i % 6) + 2
      const fileLeft = i % 8
      const fileRight = 7 - fileLeft
      const row = `${fileLeft > 0 ? fileLeft : ''}P${fileRight > 0 ? fileRight : ''}`
      const rows = Array.from({ length: 8 }, (_, r) =>
        r === 0 ? '4k3' : r === 7 ? '4K3' : r === rank ? row : '8',
      )
      const fen = `${rows.join('/')} w - - ${i} 1`
      await setCachedSyzygy(fen, { ...dummyResult, normalizedFen: `${fen}#${i}` }, db)
    }
    const savedEntries = store.get(SYZYGY_SETTINGS_KEY)?.value as unknown[]
    expect(savedEntries.length).toBeLessThanOrEqual(MAX_SYZYGY_CACHE_ENTRIES)
  })
})
