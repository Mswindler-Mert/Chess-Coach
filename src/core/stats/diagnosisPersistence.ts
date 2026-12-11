import type { Game } from '../games/model'
import { forEachChunked, throwIfAborted } from '../util/chunked'
import {
  analysisKeyOf,
  gameKeyOf,
  type CachedAnalysis,
  type DerivedCache,
} from '../util/derivedCache'
import {
  cloneGameDiagnosis,
  DIAGNOSIS_VERSION,
  type GameDiagnosis,
  type HungPieceType,
  type MoveRangeKey,
  type ReplyKey,
} from './diagnosis'

export const DEFAULT_DIAGNOSIS_BATCH_SIZE = 50

const HUNG_PIECE_KEYS: readonly HungPieceType[] = ['q', 'r', 'b', 'n']
const MOVE_RANGE_KEYS: readonly MoveRangeKey[] = ['1-5', '6-10', '11-20', '21+']
const VALID_REPLY_KEYS: ReadonlySet<string> = new Set<ReplyKey>([
  'e4-e5',
  'e4-d5',
  'e4-c5',
  'e4-e6',
  'e4-c6',
  'e4-other',
  'vs-early-queen',
  'vs-e4',
  'vs-d4',
])

export interface StoredDiagnosis {
  gameId: string
  username: string
  /** DIAGNOSIS_VERSION at compute time. */
  diagnosisVersion: number
  /** `${analyzedAt}:${version}:${depth}` of the analysis it was computed from. */
  analysisKey: string
  /** `${userColor}:${pgn.length}` – cheap guard that the game record is the same one. */
  gameKey: string
  diagnosis: GameDiagnosis
}

export function toStoredDiagnosis(
  game: Pick<Game, 'id' | 'username' | 'pgn' | 'userColor'>,
  analysis: CachedAnalysis,
  diagnosis: GameDiagnosis,
): StoredDiagnosis {
  return {
    gameId: game.id,
    username: game.username,
    diagnosisVersion: DIAGNOSIS_VERSION,
    analysisKey: analysisKeyOf(analysis),
    gameKey: gameKeyOf(game),
    diagnosis: cloneGameDiagnosis(diagnosis),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonNegFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function hasValidCounts(obj: unknown, keys: readonly string[]): boolean {
  if (!isRecord(obj)) return false
  for (const key of keys) {
    if (!isNonNegFinite(obj[key])) return false
  }
  return true
}

function isValidGameDiagnosis(value: unknown): value is GameDiagnosis {
  if (!isRecord(value)) return false
  if (
    !isNonNegFinite(value.hungTotal) ||
    !isNonNegFinite(value.totalErrors) ||
    !isNonNegFinite(value.gameBlunders)
  ) {
    return false
  }
  if (value.outcome !== 'win' && value.outcome !== 'loss' && value.outcome !== 'draw') {
    return false
  }
  if (
    value.replyKey !== null &&
    (typeof value.replyKey !== 'string' || !VALID_REPLY_KEYS.has(value.replyKey))
  ) {
    return false
  }
  return (
    hasValidCounts(value.hungPieces, HUNG_PIECE_KEYS) &&
    hasValidCounts(value.errors, MOVE_RANGE_KEYS) &&
    hasValidCounts(value.blunders, MOVE_RANGE_KEYS)
  )
}

/** Validates stored record metadata, keys, and `GameDiagnosis` shape against the current game/analysis. */
export function isStoredDiagnosisValid(
  stored: unknown,
  game: Pick<Game, 'id' | 'username' | 'pgn' | 'userColor'>,
  analysis: CachedAnalysis,
): stored is StoredDiagnosis {
  if (!isRecord(stored)) return false
  if (stored.gameId !== game.id || stored.username !== game.username) return false
  if (stored.diagnosisVersion !== DIAGNOSIS_VERSION) return false
  if (stored.analysisKey !== analysisKeyOf(analysis)) return false
  if (stored.gameKey !== gameKeyOf(game)) return false
  return isValidGameDiagnosis(stored.diagnosis)
}

export interface DiagnosisResolverDeps {
  cache: Pick<DerivedCache, 'peekDiagnosis' | 'primeDiagnosis' | 'diagnosisOf'>
  loadMany: (ids: string[]) => Promise<(unknown | undefined)[]>
  saveMany: (records: StoredDiagnosis[]) => Promise<void>
  batchSize?: number
}

export interface DiagnosisResolverItem {
  game: Game
  analysis: CachedAnalysis
}

export interface DiagnosisResolver {
  resolve: (
    items: readonly DiagnosisResolverItem[],
    options?: { signal?: AbortSignal },
  ) => Promise<GameDiagnosis[]>
  /** Waits for all queued background writes to finish (for tests and diagnostics). */
  flush: () => Promise<void>
}

/**
 * Resolves per-game diagnoses in three tiers:
 * 1) In-memory `DerivedCache` (`peekDiagnosis`),
 * 2) Persistent store (`loadMany`, priming memory cache on hit),
 * 3) Chunked computation (`diagnosisOf`) with fire-and-forget batched writes (`saveMany`).
 */
export function createDiagnosisResolver(deps: DiagnosisResolverDeps): DiagnosisResolver {
  const batchSize = Math.max(1, deps.batchSize ?? DEFAULT_DIAGNOSIS_BATCH_SIZE)
  let writeChain: Promise<void> = Promise.resolve()

  function queueBatch(batch: StoredDiagnosis[]): void {
    writeChain = writeChain
      .then(() => deps.saveMany(batch))
      .catch((error: unknown) => {
        console.warn('Failed to persist game diagnoses:', error)
      })
  }

  return {
    async resolve(items, options) {
      const signal = options?.signal
      throwIfAborted(signal)
      if (items.length === 0) return []

      const results = new Array<GameDiagnosis>(items.length)
      const diskIndices: number[] = []

      for (let i = 0; i < items.length; i++) {
        const { game, analysis } = items[i]!
        const cached = deps.cache.peekDiagnosis(game, analysis)
        if (cached !== undefined) {
          results[i] = cached
        } else {
          diskIndices.push(i)
        }
      }

      if (diskIndices.length === 0) {
        return results
      }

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
        if (isStoredDiagnosisValid(stored, game, analysis)) {
          deps.cache.primeDiagnosis(game, analysis, stored.diagnosis)
          results[idx] = cloneGameDiagnosis(stored.diagnosis)
        } else {
          computeIndices.push(idx)
        }
      }

      if (computeIndices.length === 0) {
        return results
      }

      let pendingBatch: StoredDiagnosis[] = []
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
            const diagnosis = deps.cache.diagnosisOf(game, analysis)
            results[idx] = diagnosis
            pendingBatch.push(toStoredDiagnosis(game, analysis, diagnosis))
            if (pendingBatch.length >= batchSize) {
              flushBatch()
            }
          },
          { signal },
        )
      } finally {
        flushBatch()
      }

      return results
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
