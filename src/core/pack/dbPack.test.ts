import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PuzzleProgress } from '../training/leitner'
import {
  clearPackCache,
  loadPackBand,
  loadPackStats,
  nextPackPuzzle,
  savePackResult,
  savePackStats,
} from '../../db/pack'
import { NEW_STATS } from './session'
import { PACK_LICENSE, PACK_SOURCE, THEME_INDEX, type PackIndex, type PackRow } from './types'

const { settings, progressRows, recordCategoryActivityMock } = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  progressRows: new Map<string, PuzzleProgress>(),
  recordCategoryActivityMock: vi.fn<(category: string) => Promise<void>>(async () => undefined),
}))

vi.mock('../../db/schema', () => {
  const putSetting = async (row: { key: string; value: unknown }) => {
    settings.set(row.key, structuredClone(row.value))
  }
  return {
    db: {
      settings: {
        get: async (key: string) => {
          const value = settings.get(key)
          return value === undefined ? undefined : { key, value: structuredClone(value) }
        },
        put: putSetting,
      },
      puzzleProgress: {
        get: async (id: string) => {
          const row = progressRows.get(id)
          return row ? structuredClone(row) : undefined
        },
        put: async (row: PuzzleProgress) => {
          progressRows.set(row.puzzleId, structuredClone(row))
        },
        where: () => ({
          equals: (username: string) => ({
            toArray: async () =>
              [...progressRows.values()]
                .filter((row) => row.username === username)
                .map((row) => structuredClone(row)),
          }),
        }),
      },
      transaction: async (...args: unknown[]) => (args.at(-1) as () => Promise<unknown>)(),
    },
  }
})

vi.mock('../../db/daily', () => ({
  recordCategoryActivity: recordCategoryActivityMock,
}))

vi.mock('../../db/crossTab', () => ({
  broadcast: vi.fn<() => void>(),
  registerGamesInvalidator: vi.fn<() => void>(),
  registerRunnerSyncHooks: vi.fn<() => void>(),
}))

const MATE1_FEN = '6k1/5ppp/8/8/8/r7/5PPP/3R2K1 b - - 0 1'
const MATE1_MOVES = 'a3a2 d1d8'
const BLACK_FEN = '4k3/8/8/8/3n4/8/2Q3K1/8 w - - 0 1'
const BLACK_MOVES = 'g2f2 d4c2'

const IDX_MATE1 = THEME_INDEX.get('mateIn1')!
const IDX_FORK = THEME_INDEX.get('fork')!
const IDX_HANGING = THEME_INDEX.get('hangingPiece')!

const INDEX: PackIndex = {
  source: PACK_SOURCE,
  license: PACK_LICENSE,
  generatedAt: '2026-12-28T00:00:00.000Z',
  bands: [
    { band: 900, count: 1 },
    { band: 1000, count: 2 },
    { band: 1100, count: 1 },
  ],
}

const BAND_900: PackRow[] = [['p900', BLACK_FEN, BLACK_MOVES, 960, [IDX_FORK]]]
const BAND_1000: PackRow[] = [
  ['p1010', MATE1_FEN, MATE1_MOVES, 1010, [IDX_MATE1]],
  ['p1050', MATE1_FEN, MATE1_MOVES, 1050, [IDX_MATE1]],
]
const BAND_1100: PackRow[] = [['p1120', BLACK_FEN, BLACK_MOVES, 1120, [IDX_HANGING]]]

const FILES: Record<string, unknown> = {
  'index.json': INDEX,
  '900.json': BAND_900,
  '1000.json': BAND_1000,
  '1100.json': BAND_1100,
}

const DAY_MS = 24 * 60 * 60 * 1000

describe('db/pack', () => {
  let fetchMock: ReturnType<typeof vi.fn<(url: string) => Promise<Response>>>

  beforeEach(() => {
    settings.clear()
    progressRows.clear()
    clearPackCache()
    recordCategoryActivityMock.mockClear()
    fetchMock = vi.fn<(url: string) => Promise<Response>>(async (url) => {
      const file = url.split('/puzzles/').at(-1) ?? ''
      const body = FILES[file]
      if (!body) return new Response('not found', { status: 404 })
      return new Response(JSON.stringify(body), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads default stats and saves per-user stats', async () => {
    expect(await loadPackStats('alice')).toEqual(NEW_STATS)
    const updated = { rating: 1140, solved: 6, attempts: 8, streak: 2, best: 4 }
    await savePackStats('alice', updated)
    expect(await loadPackStats('alice')).toEqual(updated)
    expect(await loadPackStats('bob')).toEqual(NEW_STATS)
  })

  it('does not cache failed band fetches and retries cleanly on the next call', async () => {
    fetchMock.mockResolvedValueOnce(new Response('fail', { status: 503 }))
    await expect(loadPackBand(1000)).rejects.toThrow('HTTP 503')

    const rows = await loadPackBand(1000)
    expect(rows).toEqual(BAND_1000)
    // Second call uses memory cache.
    await loadPackBand(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('picks unseen puzzles near rating, uses randomness, and expands across bands', async () => {
    const a = await nextPackPuzzle('alice', {
      rating: 1020,
      theme: null,
      exclude: new Set(),
      now: 1000,
      random: () => 0,
    })
    const b = await nextPackPuzzle('alice', {
      rating: 1020,
      theme: null,
      exclude: new Set(),
      now: 1000,
      random: () => 0.99,
    })
    expect(a?.review).toBe(false)
    expect(b?.review).toBe(false)
    expect(a?.puzzle.lichessId).toBe('p1010')
    expect(b?.puzzle.lichessId).toBe('p1050')

    // Theme `fork` does not exist in band 1000 → expands to neighbor band 900.
    const fork = await nextPackPuzzle('alice', {
      rating: 1020,
      theme: 'fork',
      exclude: new Set(),
      now: 1000,
      random: () => 0,
    })
    expect(fork?.puzzle.lichessId).toBe('p900')
    expect(fork?.review).toBe(false)

    // Excluding the only matching fork returns null.
    const none = await nextPackPuzzle('alice', {
      rating: 1020,
      theme: 'fork',
      exclude: new Set(['pack:p900']),
      now: 1000,
    })
    expect(none).toBeNull()
  })

  it('returns due reviews first, saves progress, and keeps rating on review', async () => {
    const now = 1_700_000_000_000
    const first = await nextPackPuzzle('alice', {
      rating: 1010,
      theme: null,
      exclude: new Set(),
      now,
      random: () => 0,
    })
    expect(first?.puzzle.lichessId).toBe('p1010')

    // Failing a rated puzzle drops it to box 1 (due in 1 day) and lowers rating.
    const afterMiss = await savePackResult('alice', first!.puzzle, false, NEW_STATS, {
      review: false,
      now,
    })
    expect(afterMiss.rating).toBeLessThan(NEW_STATS.rating)
    expect(afterMiss.attempts).toBe(1)
    expect(recordCategoryActivityMock).toHaveBeenCalledTimes(1)
    expect(recordCategoryActivityMock).toHaveBeenCalledWith('puzzles')

    // Before due time, it is not returned again (unseen p1050 is returned instead).
    const beforeDue = await nextPackPuzzle('alice', {
      rating: 1010,
      theme: null,
      exclude: new Set(),
      now: now + DAY_MS - 1,
      random: () => 0,
    })
    expect(beforeDue?.puzzle.lichessId).toBe('p1050')
    expect(beforeDue?.review).toBe(false)

    // Once due, it comes back first as a review!
    const due = await nextPackPuzzle('alice', {
      rating: 1010,
      theme: null,
      exclude: new Set(),
      now: now + DAY_MS,
      random: () => 0,
    })
    expect(due?.puzzle.lichessId).toBe('p1010')
    expect(due?.review).toBe(true)

    // Even if `packBands` cache is cleared (e.g. restored from backup), fallback scan still finds it.
    settings.delete('packBands')
    const dueNoHint = await nextPackPuzzle('alice', {
      rating: 1120,
      theme: null,
      exclude: new Set(),
      now: now + DAY_MS,
      random: () => 0,
    })
    expect(dueNoHint?.puzzle.lichessId).toBe('p1010')
    expect(dueNoHint?.review).toBe(true)

    // Solving a review moves it to box 2 (3 days), counts daily activity once, and does NOT change rating.
    const afterReview = await savePackResult('alice', due!.puzzle, true, afterMiss, {
      review: true,
      now: now + DAY_MS,
    })
    expect(afterReview).toEqual(afterMiss)
    expect(await loadPackStats('alice')).toEqual(afterMiss)
    expect(progressRows.get('pack:p1010')?.box).toBe(2)
    expect(recordCategoryActivityMock).toHaveBeenCalledTimes(2)
  })

  const solvable = async () => {
    const next = await nextPackPuzzle('alice', {
      rating: 1010,
      theme: null,
      exclude: new Set(),
      now: 1000,
      random: () => 0,
    })
    return next!.puzzle
  }

  it('does not count a puzzle solved with a hint, but brings it back the next day', async () => {
    const before = { rating: 1000, solved: 4, attempts: 9, streak: 2, best: 3 }
    await savePackStats('alice', before)
    const after = await savePackResult('alice', await solvable(), true, before, {
      review: false,
      hinted: true,
      now: 1000,
    })
    expect(after).toEqual(before)
    expect(await loadPackStats('alice')).toEqual(before)
    expect(progressRows.get('pack:p1010')).toMatchObject({ box: 1, dueAt: 1000 + DAY_MS })
    expect(recordCategoryActivityMock).toHaveBeenCalledTimes(1)
  })

  it('still counts a wrong answer after a hint', async () => {
    const after = await savePackResult('alice', await solvable(), false, NEW_STATS, {
      review: false,
      hinted: true,
      now: 1000,
    })
    expect(after.attempts).toBe(1)
    expect(after.rating).toBeLessThan(NEW_STATS.rating)
  })

  it('keeps endgame stats apart, starting from the puzzle rating', async () => {
    const puzzles = { rating: 1140, solved: 6, attempts: 8, streak: 2, best: 4 }
    await savePackStats('alice', puzzles)
    const start = await loadPackStats('alice', 'endgame')
    expect(start).toEqual({ ...NEW_STATS, rating: 1140 })

    const after = await savePackResult('alice', await solvable(), true, start, {
      review: false,
      track: 'endgame',
      now: 1000,
    })
    expect(after.solved).toBe(1)
    expect(await loadPackStats('alice', 'endgame')).toEqual(after)
    expect(await loadPackStats('alice')).toEqual(puzzles)
  })
})
