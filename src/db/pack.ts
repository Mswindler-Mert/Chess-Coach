import { isPackStats } from '../core/backup/backup'
import { orderBandsByRating, pickUnseenRow, readBand, readIndex, toPuzzle } from '../core/pack/pack'
import type { PuzzleTrack } from '../core/levels/levels'
import { applyResult, NEW_STATS, type PackStats } from '../core/pack/session'
import {
  bandOf,
  PACK_PROGRESS_PREFIX,
  THEME_INDEX,
  type PackIndex,
  type PackPuzzle,
  type PackRow,
  type PackTheme,
} from '../core/pack/types'
import { recordAttempt } from '../core/training/leitner'
import { broadcast } from './crossTab'
import { recordCategoryActivity } from './daily'
import { listPuzzleProgress } from './puzzles'
import { db } from './schema'

/** `settings` key for per-user puzzle pack Elo ratings and counters. */
export const PACK_STATS_KEY = 'packStats'

/** The same for endgame puzzles, which have their own rating and level. */
export const ENDGAME_STATS_KEY = 'endgameStats'

const STATS_KEYS: Record<PuzzleTrack, string> = {
  puzzles: PACK_STATS_KEY,
  endgame: ENDGAME_STATS_KEY,
}

/** Local `settings` cache mapping Lichess puzzle ids to their band, to speed up review lookups. */
const PACK_BANDS_KEY = 'packBands'

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const indexCache = new Map<string, Promise<PackIndex>>()
const bandCache = new Map<number, Promise<PackRow[]>>()

async function fetchJson(file: string): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}puzzles/${file}`)
  if (!response.ok) throw new Error(`puzzles/${file}: HTTP ${response.status}`)
  return response.json()
}

/** Shares one request per key; a failed one is forgotten so the next call tries again. */
function loadMemoized<K, V>(cache: Map<K, Promise<V>>, key: K, load: () => Promise<V>): Promise<V> {
  let promise = cache.get(key)
  if (!promise) {
    promise = load()
    cache.set(key, promise)
    promise.catch(() => {
      if (cache.get(key) === promise) cache.delete(key)
    })
  }
  return promise
}

/** Loads and validates `public/puzzles/index.json` once per session. */
export function loadPackIndex(): Promise<PackIndex> {
  return loadMemoized(indexCache, 'index.json', async () =>
    readIndex(await fetchJson('index.json')),
  )
}

/** Loads and validates one band file once per session; failed fetches are not cached. */
export function loadPackBand(band: number): Promise<PackRow[]> {
  return loadMemoized(bandCache, band, async () => readBand(await fetchJson(`${band}.json`), band))
}

/** Clears the in-memory band and index caches (used by tests). */
export function clearPackCache(): void {
  indexCache.clear()
  bandCache.clear()
}

/** All users' pack stats on this device, keyed by username. */
export async function getAllPackStats(
  track: PuzzleTrack = 'puzzles',
): Promise<Record<string, PackStats>> {
  const record = await db.settings.get(STATS_KEYS[track])
  if (!record?.value || typeof record.value !== 'object' || Array.isArray(record.value)) return {}
  const out: Record<string, PackStats> = {}
  for (const [key, value] of Object.entries(record.value as Record<string, unknown>)) {
    if (!UNSAFE_KEYS.has(key) && isPackStats(value)) out[key] = { ...value }
  }
  return out
}

/** A section not played yet starts at the puzzle rating, so its first questions already fit. */
export async function loadPackStats(
  username: string,
  track: PuzzleTrack = 'puzzles',
): Promise<PackStats> {
  const all = await getAllPackStats(track)
  if (Object.hasOwn(all, username)) return { ...all[username]! }
  if (track === 'puzzles') return { ...NEW_STATS }
  return { ...NEW_STATS, rating: (await loadPackStats(username)).rating }
}

export async function savePackStats(username: string, stats: PackStats): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const all = await getAllPackStats()
    await db.settings.put({ key: PACK_STATS_KEY, value: { ...all, [username]: { ...stats } } })
  })
  broadcast({ type: 'progress-changed', username })
}

async function getPackBands(): Promise<Record<string, number>> {
  const record = await db.settings.get(PACK_BANDS_KEY)
  if (!record?.value || typeof record.value !== 'object' || Array.isArray(record.value)) return {}
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(record.value as Record<string, unknown>)) {
    if (!UNSAFE_KEYS.has(key) && typeof value === 'number' && Number.isInteger(value)) {
      out[key] = value
    }
  }
  return out
}

async function findRowById(
  lichessId: string,
  orderedBands: readonly number[],
  hintBand: number | undefined,
): Promise<PackRow | null> {
  const checked = new Set<number>()
  if (hintBand !== undefined && orderedBands.includes(hintBand)) {
    checked.add(hintBand)
    const rows = await loadPackBand(hintBand)
    const found = rows.find((row) => row[0] === lichessId)
    if (found) return found
  }
  for (const band of orderedBands) {
    if (checked.has(band)) continue
    const rows = await loadPackBand(band)
    const found = rows.find((row) => row[0] === lichessId)
    if (found) return found
  }
  return null
}

/** Next puzzle: a due review first, else an unseen one near `rating`; null when nothing matches. */
export async function nextPackPuzzle(
  username: string,
  options: {
    rating: number
    theme: PackTheme | null
    exclude: ReadonlySet<string>
    now: number
    random?: () => number
  },
): Promise<{ puzzle: PackPuzzle; review: boolean } | null> {
  const themeIdx = options.theme ? (THEME_INDEX.get(options.theme) ?? -1) : null
  if (themeIdx === -1) return null

  const [index, progress, packBands] = await Promise.all([
    loadPackIndex(),
    listPuzzleProgress(username),
    getPackBands(),
  ])
  const orderedBands = orderBandsByRating(index.bands, options.rating)
  if (orderedBands.length === 0) return null

  const due = [...progress.values()]
    .filter(
      (p) =>
        p.puzzleId.startsWith(PACK_PROGRESS_PREFIX) &&
        p.dueAt <= options.now &&
        !options.exclude.has(p.puzzleId),
    )
    .sort((a, b) => a.dueAt - b.dueAt || (a.puzzleId < b.puzzleId ? -1 : 1))

  for (const item of due) {
    const lichessId = item.puzzleId.slice(PACK_PROGRESS_PREFIX.length)
    const hint = Object.hasOwn(packBands, lichessId) ? packBands[lichessId] : undefined
    const row = await findRowById(lichessId, orderedBands, hint)
    if (!row) continue
    if (themeIdx !== null && !row[4].includes(themeIdx)) continue
    return { puzzle: toPuzzle(row), review: true }
  }

  const seen = new Set<string>()
  for (const id of progress.keys()) {
    if (id.startsWith(PACK_PROGRESS_PREFIX)) seen.add(id)
  }

  for (const band of orderedBands) {
    const rows = await loadPackBand(band)
    const row = pickUnseenRow(rows, {
      rating: options.rating,
      theme: options.theme,
      seen,
      exclude: options.exclude,
      random: options.random,
    })
    if (row) return { puzzle: toPuzzle(row), review: false }
  }

  return null
}

/**
 * Records a pack puzzle attempt in `puzzleProgress` (Leitner) and counts one puzzle toward the daily
 * goal. Rating and level move only on a new puzzle: not on a review, and not when it was solved with
 * a hint (that one comes back tomorrow).
 */
export async function savePackResult(
  username: string,
  puzzle: PackPuzzle,
  correct: boolean,
  stats: PackStats,
  options: { review: boolean; now: number; hinted?: boolean; track?: PuzzleTrack },
): Promise<PackStats> {
  const track = options.track ?? 'puzzles'
  const helped = correct && options.hinted === true
  const counts = !options.review && !helped
  const nextStats = counts ? applyResult(stats, puzzle.rating, correct) : stats
  await db.transaction('rw', db.puzzleProgress, db.settings, async () => {
    const previous = await db.puzzleProgress.get(puzzle.id)
    const nextProgress = recordAttempt(
      previous,
      { puzzleId: puzzle.id, username },
      correct && !helped,
      options.now,
    )
    await db.puzzleProgress.put(nextProgress)

    const bands = await getPackBands()
    const band = bandOf(puzzle.rating)
    if (bands[puzzle.lichessId] !== band) {
      await db.settings.put({
        key: PACK_BANDS_KEY,
        value: { ...bands, [puzzle.lichessId]: band },
      })
    }

    if (counts) {
      const allStats = await getAllPackStats(track)
      await db.settings.put({
        key: STATS_KEYS[track],
        value: { ...allStats, [username]: { ...nextStats } },
      })
    }
  })
  await recordCategoryActivity('puzzles')
  return nextStats
}
