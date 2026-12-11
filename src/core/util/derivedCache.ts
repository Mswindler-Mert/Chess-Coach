import type { Motif } from '../analysis/motifs'
import type { GameAnalysis } from '../analysis/types'
import type { OwnEndgame } from '../endgames/fromGames'
import type { Color, Game } from '../games/model'
import type { Replay } from '../games/replay'
import type { PrincipleWarning } from '../openings/principles'
import { cloneGameDiagnosis, emptyGameDiagnosis, type GameDiagnosis } from '../stats/diagnosis'
import type { HangingDrill } from '../training/hangingDrills'
import type { Puzzle } from '../training/puzzles'

export const MAX_REPLAYS = 300
export const MAX_ENTRIES = 5000

/** Minimal analysis shape needed to key and compute analysis-derived values. */
export interface CachedAnalysis extends GameAnalysis {
  gameId: string
  analyzedAt: number
  version: number
  depth: number
}

export interface DerivedCacheDeps {
  buildReplay: (pgn: string) => Replay
  tagGame: (game: Game, replay: Replay, analysis: GameAnalysis) => Motif[][]
  generatePuzzles: (
    game: Game,
    replay: Replay,
    analysis: GameAnalysis,
    precomputedMotifs?: readonly Motif[][],
  ) => Puzzle[]
  generateHangingDrills: (
    game: Game,
    replay: Replay,
    analysis: GameAnalysis,
    motifs: readonly Motif[][],
  ) => HangingDrill[]
  blownEndgames: (game: Game, replay: Replay, analysis: GameAnalysis) => OwnEndgame[]
  checkPrinciples: (replay: Replay, color: Color) => PrincipleWarning[]
  gameAccuracy: (
    analysis: Pick<GameAnalysis, 'positions' | 'moves'>,
  ) => Record<Color, number | null>
  diagnoseGame: (game: Game, analysis: GameAnalysis, replay?: Replay | null) => GameDiagnosis
}

/** The per-game training outputs that are persisted together (P7). */
export interface TrainingData {
  motifs: Motif[][]
  puzzles: Puzzle[]
  drills: HangingDrill[]
}

export interface DerivedCacheLimits {
  maxReplays?: number
  maxEntries?: number
}

export interface DerivedCache {
  replayOf(game: Game): Replay | null
  motifsOf(game: Game, analysis: CachedAnalysis): Motif[][]
  puzzlesOf(game: Game, analysis: CachedAnalysis): Puzzle[]
  drillsOf(game: Game, analysis: CachedAnalysis): HangingDrill[]
  endgamesOf(game: Game, analysis: CachedAnalysis): OwnEndgame[]
  principlesOf(game: Game): PrincipleWarning[] | null
  accuracyOf(analysis: CachedAnalysis): Record<Color, number | null>
  diagnosisOf(game: Game, analysis: CachedAnalysis): GameDiagnosis
  peekDiagnosis(game: Game, analysis: CachedAnalysis): GameDiagnosis | undefined
  primeDiagnosis(game: Game, analysis: CachedAnalysis, diagnosis: GameDiagnosis): void
  /** Motifs, puzzles and drills together (computed as needed). */
  trainingOf(game: Game, analysis: CachedAnalysis): TrainingData
  /** True when motifs for this analysis are in memory (no computation). */
  hasMotifs(game: Game, analysis: CachedAnalysis): boolean
  /** True when motifs, puzzles and drills for this analysis are all in memory. */
  hasTraining(game: Game, analysis: CachedAnalysis): boolean
  /** Stores persisted training data so the getters return it without a replay. */
  primeTraining(game: Game, analysis: CachedAnalysis, data: TrainingData): void
  clear(): void
}

interface CacheEntry {
  pgn?: string
  userColor?: Color
  /** `undefined` = not parsed (or evicted), `null` = unreadable PGN (cached failure). */
  replay?: Replay | null
  analysisKey?: string
  motifs?: Motif[][]
  puzzles?: Puzzle[]
  drills?: HangingDrill[]
  ownEndgames?: OwnEndgame[]
  accuracy?: Record<Color, number | null>
  diagnosis?: GameDiagnosis
  /** `undefined` = not computed, `null` = unreadable PGN. */
  principles?: PrincipleWarning[] | null
}

/** A derivation that throws counts as "nothing derived" so one bad game never breaks a page. */
function attempt<T>(compute: () => T, fallback: T): T {
  try {
    return compute()
  } catch {
    return fallback
  }
}

export function analysisKeyOf(analysis: CachedAnalysis): string {
  return `${analysis.analyzedAt}:${analysis.version}:${analysis.depth}`
}

export function gameKeyOf(game: Pick<Game, 'pgn' | 'userColor'>): string {
  return `${game.userColor}:${game.pgn.length}`
}

function resetAnalysisFields(entry: CacheEntry): void {
  entry.motifs = undefined
  entry.puzzles = undefined
  entry.drills = undefined
  entry.ownEndgames = undefined
  entry.accuracy = undefined
  entry.diagnosis = undefined
}

/**
 * In-memory per-game cache for expensive pure derivations (PGN replay, motifs, puzzles,
 * hanging drills, blown endgames, opening principles, game accuracy).
 *
 * Uses two LRU bounds: a smaller one for heavy `Replay` objects (keeping lightweight outputs
 * when a replay is evicted) and a larger bound for total game entries. Always returns fresh
 * shallow copies of arrays/objects so callers cannot corrupt cached data.
 */
export function createDerivedCache(
  deps: DerivedCacheDeps,
  limits?: DerivedCacheLimits,
): DerivedCache {
  const maxReplays = limits?.maxReplays ?? MAX_REPLAYS
  const maxEntries = limits?.maxEntries ?? MAX_ENTRIES

  const entries = new Map<string, CacheEntry>()
  const replayLru = new Set<string>()

  function touchEntry(id: string): CacheEntry {
    let entry = entries.get(id)
    if (entry) {
      entries.delete(id)
      entries.set(id, entry)
      return entry
    }
    entry = {}
    entries.set(id, entry)
    while (entries.size > maxEntries) {
      const oldest = entries.keys().next().value
      if (oldest === undefined) break
      entries.delete(oldest)
      replayLru.delete(oldest)
    }
    return entry
  }

  function touchReplayLru(id: string): void {
    replayLru.delete(id)
    if (maxReplays <= 0) {
      const current = entries.get(id)
      if (current && current.replay !== null) current.replay = undefined
      return
    }
    replayLru.add(id)
    while (replayLru.size > maxReplays) {
      const oldest = replayLru.values().next().value
      if (oldest === undefined) break
      replayLru.delete(oldest)
      const evicted = entries.get(oldest)
      if (evicted && evicted.replay !== null) {
        evicted.replay = undefined
      }
    }
  }

  function entryForGame(game: Game): CacheEntry {
    const entry = touchEntry(game.id)
    if (
      entry.pgn !== undefined &&
      (entry.pgn !== game.pgn ||
        (entry.userColor !== undefined && entry.userColor !== game.userColor))
    ) {
      replayLru.delete(game.id)
      entry.replay = undefined
      entry.analysisKey = undefined
      entry.principles = undefined
      resetAnalysisFields(entry)
    }
    entry.pgn = game.pgn
    entry.userColor = game.userColor
    return entry
  }

  function syncAnalysis(entry: CacheEntry, analysis: CachedAnalysis): void {
    const key = analysisKeyOf(analysis)
    if (entry.analysisKey !== key) {
      entry.analysisKey = key
      resetAnalysisFields(entry)
    }
  }

  function ensureReplay(entry: CacheEntry, game: Game): Replay | null {
    if (entry.replay === undefined) {
      try {
        entry.replay = deps.buildReplay(game.pgn)
      } catch {
        entry.replay = null
      }
    }
    const replay = entry.replay
    if (replay !== null) {
      touchReplayLru(game.id)
    }
    return replay
  }

  function ensureMotifs(entry: CacheEntry, game: Game, analysis: CachedAnalysis): Motif[][] {
    syncAnalysis(entry, analysis)
    if (entry.motifs === undefined) {
      const replay = ensureReplay(entry, game)
      // One (empty) row per move even without a replay, so persisted rows line up with the analysis.
      const empty = (): Motif[][] => analysis.moves.map(() => [])
      entry.motifs = replay ? attempt(() => deps.tagGame(game, replay, analysis), empty()) : empty()
    }
    return entry.motifs
  }

  const api: DerivedCache = {
    replayOf(game) {
      const entry = entryForGame(game)
      return ensureReplay(entry, game)
    },

    motifsOf(game, analysis) {
      const entry = entryForGame(game)
      const motifs = ensureMotifs(entry, game, analysis)
      return motifs.map((row) => [...row])
    },

    puzzlesOf(game, analysis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      if (entry.puzzles === undefined) {
        const replay = ensureReplay(entry, game)
        if (!replay) {
          entry.puzzles = []
        } else {
          const motifs = ensureMotifs(entry, game, analysis)
          entry.puzzles = attempt(() => deps.generatePuzzles(game, replay, analysis, motifs), [])
        }
      }
      return [...entry.puzzles]
    },

    drillsOf(game, analysis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      if (entry.drills === undefined) {
        const replay = ensureReplay(entry, game)
        if (!replay) {
          entry.drills = []
        } else {
          const motifs = ensureMotifs(entry, game, analysis)
          entry.drills = attempt(
            () => deps.generateHangingDrills(game, replay, analysis, motifs),
            [],
          )
        }
      }
      return [...entry.drills]
    },

    endgamesOf(game, analysis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      if (entry.ownEndgames === undefined) {
        const replay = ensureReplay(entry, game)
        entry.ownEndgames = replay
          ? attempt(() => deps.blownEndgames(game, replay, analysis), [])
          : []
      }
      return [...entry.ownEndgames]
    },

    principlesOf(game) {
      const entry = entryForGame(game)
      if (entry.principles === undefined) {
        const replay = ensureReplay(entry, game)
        entry.principles = replay
          ? attempt(() => deps.checkPrinciples(replay, game.userColor), null)
          : null
      }
      return entry.principles === null ? null : [...entry.principles]
    },

    accuracyOf(analysis) {
      const entry = touchEntry(analysis.gameId)
      syncAnalysis(entry, analysis)
      if (entry.accuracy === undefined) {
        entry.accuracy = attempt(() => deps.gameAccuracy(analysis), { white: null, black: null })
      }
      return { ...entry.accuracy }
    },

    diagnosisOf(game, analysis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      if (entry.diagnosis === undefined) {
        const replay = ensureReplay(entry, game)
        entry.diagnosis = attempt(
          () => deps.diagnoseGame(game, analysis, replay),
          emptyGameDiagnosis(game.outcome),
        )
      }
      return cloneGameDiagnosis(entry.diagnosis)
    },

    peekDiagnosis(game, analysis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      return entry.diagnosis === undefined ? undefined : cloneGameDiagnosis(entry.diagnosis)
    },

    primeDiagnosis(game, analysis, diagnosis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      entry.diagnosis = cloneGameDiagnosis(diagnosis)
    },

    trainingOf(game, analysis) {
      return {
        motifs: api.motifsOf(game, analysis),
        puzzles: api.puzzlesOf(game, analysis),
        drills: api.drillsOf(game, analysis),
      }
    },

    hasMotifs(game, analysis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      return entry.motifs !== undefined
    },

    hasTraining(game, analysis) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      return entry.motifs !== undefined && entry.puzzles !== undefined && entry.drills !== undefined
    },

    primeTraining(game, analysis, data) {
      const entry = entryForGame(game)
      syncAnalysis(entry, analysis)
      entry.motifs = data.motifs.map((row) => [...row])
      entry.puzzles = [...data.puzzles]
      entry.drills = [...data.drills]
    },

    clear() {
      entries.clear()
      replayLru.clear()
    },
  }
  return api
}
