import { isMotif, type Motif } from '../analysis/motifs'
import type { Game } from '../games/model'
import { forEachChunked, throwIfAborted } from '../util/chunked'
import {
  analysisKeyOf,
  gameKeyOf,
  type CachedAnalysis,
  type DerivedCache,
  type TrainingData,
} from '../util/derivedCache'

/**
 * Bump whenever the rules behind the persisted training data change: motif tagging
 * (`analysis/motifs.ts`, `analysis/tactics.ts`), static hangs (`analysis/hanging.ts`), puzzle
 * generation (`training/puzzles.ts`) or hanging drills (`training/hangingDrills.ts`).
 * Stored records with another version are recomputed lazily and overwritten in place.
 */
export const TRAINING_VERSION = 1

export const DEFAULT_TRAINING_BATCH_SIZE = 50

/** One row of the `trainingData` table; the primary key is `gameId` only. */
export interface StoredTrainingData extends TrainingData {
  gameId: string
  username: string
  /** TRAINING_VERSION at compute time. */
  trainingVersion: number
  /** `${analyzedAt}:${version}:${depth}` of the analysis it was computed from. */
  analysisKey: string
  /** `${userColor}:${pgn.length}` – cheap guard that the game record is the same one. */
  gameKey: string
}

type GameRef = Pick<Game, 'id' | 'username' | 'pgn' | 'userColor'>

export function toStoredTraining(
  game: GameRef,
  analysis: CachedAnalysis,
  data: TrainingData,
): StoredTrainingData {
  // Exactly one motif row per analysed move (an unreadable PGN gives empty rows, not `[]`),
  // otherwise the record would fail validation and be recomputed on every open.
  const motifs = analysis.moves.map((_, i) => [...(data.motifs[i] ?? [])])
  return {
    gameId: game.id,
    username: game.username,
    trainingVersion: TRAINING_VERSION,
    analysisKey: analysisKeyOf(analysis),
    gameKey: gameKeyOf(game),
    motifs,
    puzzles: [...data.puzzles],
    drills: [...data.drills],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isMotifRow(value: unknown): value is Motif[] {
  return Array.isArray(value) && value.every(isMotif)
}

/** Items must be objects of this game with a string id (enough to trust the rest of the record). */
function isItemList(value: unknown, gameId: string): boolean {
  return (
    Array.isArray(value) &&
    value.every((item) => isRecord(item) && typeof item.id === 'string' && item.gameId === gameId)
  )
}

/** Validates metadata, keys and shape of a stored record against the current game/analysis. */
export function isStoredTrainingValid(
  stored: unknown,
  game: GameRef,
  analysis: CachedAnalysis,
): stored is StoredTrainingData {
  if (!isRecord(stored)) return false
  if (stored.gameId !== game.id || stored.username !== game.username) return false
  if (stored.trainingVersion !== TRAINING_VERSION) return false
  if (stored.analysisKey !== analysisKeyOf(analysis)) return false
  if (stored.gameKey !== gameKeyOf(game)) return false
  const { motifs } = stored
  if (!Array.isArray(motifs) || motifs.length !== analysis.moves.length) return false
  if (!motifs.every(isMotifRow)) return false
  return isItemList(stored.puzzles, game.id) && isItemList(stored.drills, game.id)
}

export interface TrainingResolverDeps {
  cache: Pick<DerivedCache, 'hasMotifs' | 'hasTraining' | 'primeTraining' | 'trainingOf'>
  loadMany: (ids: string[]) => Promise<(unknown | undefined)[]>
  saveMany: (records: StoredTrainingData[]) => Promise<void>
  batchSize?: number
}

export interface TrainingResolverItem {
  game: Game
  analysis: CachedAnalysis
}

/**
 * - `full`: stored records are loaded into memory; missing ones are computed (motifs, puzzles and
 *   drills) and written.
 * - `read-only`: stored records are loaded into memory; nothing is computed or written. Callers
 *   that need only motifs (the dashboard) compute missing ones in memory, so the expensive drill
 *   search never runs on their path.
 */
export type TrainingResolveMode = 'full' | 'read-only'

export interface TrainingResolver {
  /**
   * Makes the per-game training data available in the derived cache, so `motifsOf`, `puzzlesOf`
   * and `drillsOf` return without replaying the game.
   */
  resolve: (
    items: readonly TrainingResolverItem[],
    options?: { signal?: AbortSignal; mode?: TrainingResolveMode },
  ) => Promise<void>
  /** Computes (if needed) and queues the record of a freshly analysed game. */
  store: (game: Game, analysis: CachedAnalysis) => void
  /** Waits for all queued background writes to finish (for tests and diagnostics). */
  flush: () => Promise<void>
  /**
   * Called after a `full` resolve computed missing records (they are in memory then), so
   * read-only readers such as the sidebar badges can refresh. Returns an unsubscribe function.
   */
  subscribe: (listener: () => void) => () => void
}

/**
 * Same three tiers as the diagnosis resolver: in-memory derived cache, one `loadMany` for the
 * rest, then chunked computation with fire-and-forget batched writes (`full` mode only).
 */
export function createTrainingResolver(deps: TrainingResolverDeps): TrainingResolver {
  const batchSize = Math.max(1, deps.batchSize ?? DEFAULT_TRAINING_BATCH_SIZE)
  let writeChain: Promise<void> = Promise.resolve()
  const listeners = new Set<() => void>()

  function queueBatch(batch: StoredTrainingData[]): void {
    writeChain = writeChain
      .then(() => deps.saveMany(batch))
      .catch((error: unknown) => {
        console.warn('Failed to persist training data:', error)
      })
  }

  return {
    async resolve(items, options) {
      const signal = options?.signal
      const mode = options?.mode ?? 'full'
      throwIfAborted(signal)

      const inMemory =
        mode === 'full'
          ? (item: TrainingResolverItem) => deps.cache.hasTraining(item.game, item.analysis)
          : (item: TrainingResolverItem) => deps.cache.hasMotifs(item.game, item.analysis)
      const diskIndices: number[] = []
      for (let i = 0; i < items.length; i++) {
        if (!inMemory(items[i]!)) diskIndices.push(i)
      }
      if (diskIndices.length === 0) return

      let storedRows: (unknown | undefined)[] = []
      try {
        storedRows = await deps.loadMany(diskIndices.map((idx) => items[idx]!.game.id))
      } catch {
        storedRows = []
      }
      throwIfAborted(signal)

      const computeIndices: number[] = []
      for (let k = 0; k < diskIndices.length; k++) {
        const idx = diskIndices[k]!
        const { game, analysis } = items[idx]!
        const stored = storedRows[k]
        if (isStoredTrainingValid(stored, game, analysis)) {
          deps.cache.primeTraining(game, analysis, stored)
        } else {
          computeIndices.push(idx)
        }
      }
      if (mode === 'read-only' || computeIndices.length === 0) return

      let pendingBatch: StoredTrainingData[] = []
      const flushBatch = (): void => {
        if (pendingBatch.length === 0) return
        const batch = pendingBatch
        pendingBatch = []
        queueBatch(batch)
      }
      try {
        await forEachChunked(
          computeIndices,
          (idx) => {
            const { game, analysis } = items[idx]!
            const data = deps.cache.trainingOf(game, analysis)
            pendingBatch.push(toStoredTraining(game, analysis, data))
            if (pendingBatch.length >= batchSize) flushBatch()
          },
          { signal },
        )
      } finally {
        flushBatch()
      }
      for (const listener of [...listeners]) {
        try {
          listener()
        } catch (error) {
          console.warn('Training data listener failed:', error)
        }
      }
    },

    store(game, analysis) {
      let record: StoredTrainingData
      try {
        record = toStoredTraining(game, analysis, deps.cache.trainingOf(game, analysis))
      } catch (error) {
        console.warn('Failed to compute training data:', error)
        return
      }
      queueBatch([record])
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    async flush() {
      while (true) {
        const current = writeChain
        await current
        if (writeChain === current) return
      }
    },
  }
}
