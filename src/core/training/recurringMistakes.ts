import type { PieceSymbol } from 'chess.js'
import type { Motif } from '../analysis/motifs'
import type { MoveClass, Phase } from '../analysis/types'
import type { PuzzleProgress } from './leitner'
import type { Puzzle } from './puzzles'

const SPECIFIC_TACTICAL_MOTIFS: readonly Motif[] = ['allowed-fork', 'allowed-pin', 'allowed-skewer']

export interface RecurringMistakeInput {
  id?: string
  gameId: string
  ply: number
  fen: string
  phase: Phase
  moveClass: MoveClass
  motifs: readonly Motif[]
  played?: { uci: string; san?: string }
  playedUci?: string
  winBefore: number
  winAfter: number
  loss?: number
  endTime: number
}

export interface RecurringMistakeCluster {
  /** `${phase}:${primaryMotif ?? 'unclassified'}:${piece ?? '-'}` */
  key: string
  phase: Phase
  primaryMotif: Motif | null
  piece: PieceSymbol | null
  count: number
  mistakes: number
  blunders: number
  /** Average win% lost per mistake in percentage points (`0..100`). */
  avgWinLoss: number
  totalWinLoss: number
  lastSeenAt: number
  /** Composite chronicity score combining repeat frequency and average win% severity. */
  chronicScore: number
  entryIds: string[]
}

export interface RecurringMistakeReport {
  totalMistakes: number
  clusters: RecurringMistakeCluster[]
  /** Fast lookup from cluster key to 1-based rank (`1` = most chronic). */
  rankByKey: ReadonlyMap<string, number>
  /** Fast lookup from cluster key to cluster metadata. */
  clusterByKey: ReadonlyMap<string, RecurringMistakeCluster>
}

export interface PrioritizeRecurringOptions {
  progress?: ReadonlyMap<string, PuzzleProgress>
  now?: number
  /** Minimum cluster occurrences required to pull puzzles ahead as chronic (default 2). */
  minClusterCount?: number
}

/** Extracts the moving piece symbol (`p | n | b | r | q | k`) at `square` directly from a FEN board. */
export function pieceAtSquareInFen(fen: string, square: string): PieceSymbol | null {
  if (!fen || square.length < 2) return null
  const targetFile = square.charCodeAt(0) - 97
  const targetRank = 8 - Number(square[1])
  if (targetFile < 0 || targetFile > 7 || targetRank < 0 || targetRank > 7) return null

  const board = fen.split(' ')[0] ?? ''
  let rank = 0
  let file = 0
  for (let i = 0; i < board.length; i++) {
    const ch = board[i]!
    if (ch === '/') {
      if (rank === targetRank) return null
      rank++
      file = 0
      continue
    }
    if (rank !== targetRank) continue
    if (ch >= '1' && ch <= '8') {
      file += ch.charCodeAt(0) - 48
      if (file > targetFile) return null
    } else {
      if (file === targetFile) {
        const lower = ch.toLowerCase()
        if (
          lower === 'p' ||
          lower === 'n' ||
          lower === 'b' ||
          lower === 'r' ||
          lower === 'q' ||
          lower === 'k'
        ) {
          return lower
        }
        return null
      }
      file++
    }
  }
  return null
}

/** Picks the primary motif for clustering (preferring specific fork/pin/skewer over generic hanging-piece). */
export function resolvePrimaryMotif(motifs: readonly Motif[]): Motif | null {
  if (motifs.length === 0) return null
  const tactical = motifs.filter((m) => m !== 'time-pressure' && m !== 'blew-winning-position')
  const pool = tactical.length > 0 ? tactical : motifs
  if (pool[0] === 'hanging-piece') {
    const specific = pool.find((m) => SPECIFIC_TACTICAL_MOTIFS.includes(m))
    if (specific) return specific
  }
  return pool[0] ?? null
}

/** Computes the `(phase, primaryMotif, piece)` cluster key for a mistake or puzzle. */
export function recurringClusterKeyOf(
  entry: Pick<RecurringMistakeInput, 'fen' | 'phase' | 'motifs' | 'played' | 'playedUci'>,
): { key: string; phase: Phase; primaryMotif: Motif | null; piece: PieceSymbol | null } {
  const primaryMotif = resolvePrimaryMotif(entry.motifs)
  const uci = entry.played?.uci ?? entry.playedUci ?? ''
  const piece = uci.length >= 2 ? pieceAtSquareInFen(entry.fen, uci.slice(0, 2)) : null
  const key = `${entry.phase}:${primaryMotif ?? 'unclassified'}:${piece ?? '-'}`
  return { key, phase: entry.phase, primaryMotif, piece }
}

/**
 * Clusters `mistake` and `blunder` moves from analysed games by `(phase, primaryMotif)` and moving
 * piece type, ordered by repeat frequency (`count` desc), average win% loss (`avgWinLoss` desc),
 * and most recent occurrence (`lastSeenAt` desc).
 */
export function buildRecurringMistakeReport(
  entries: readonly RecurringMistakeInput[],
): RecurringMistakeReport {
  type Mutable = {
    phase: Phase
    primaryMotif: Motif | null
    piece: PieceSymbol | null
    count: number
    mistakes: number
    blunders: number
    totalWinLoss: number
    lastSeenAt: number
    entryIds: string[]
  }

  const map = new Map<string, Mutable>()
  let totalMistakes = 0

  for (const entry of entries) {
    if (entry.moveClass !== 'mistake' && entry.moveClass !== 'blunder') continue
    totalMistakes++
    const { key, phase, primaryMotif, piece } = recurringClusterKeyOf(entry)
    const loss =
      typeof entry.loss === 'number'
        ? Math.max(0, entry.loss)
        : Math.max(0, entry.winBefore - entry.winAfter)
    const id = entry.id ?? `${entry.gameId}:${entry.ply}`

    let bucket = map.get(key)
    if (!bucket) {
      bucket = {
        phase,
        primaryMotif,
        piece,
        count: 0,
        mistakes: 0,
        blunders: 0,
        totalWinLoss: 0,
        lastSeenAt: entry.endTime,
        entryIds: [],
      }
      map.set(key, bucket)
    }

    bucket.count++
    if (entry.moveClass === 'blunder') bucket.blunders++
    else bucket.mistakes++
    bucket.totalWinLoss += loss
    if (entry.endTime > bucket.lastSeenAt) bucket.lastSeenAt = entry.endTime
    bucket.entryIds.push(id)
  }

  const clusters: RecurringMistakeCluster[] = [...map.entries()]
    .map(([key, b]) => {
      const avgWinLoss = b.count > 0 ? b.totalWinLoss / b.count : 0
      const chronicScore = b.count * (1 + avgWinLoss / 25)
      return {
        key,
        phase: b.phase,
        primaryMotif: b.primaryMotif,
        piece: b.piece,
        count: b.count,
        mistakes: b.mistakes,
        blunders: b.blunders,
        avgWinLoss,
        totalWinLoss: b.totalWinLoss,
        lastSeenAt: b.lastSeenAt,
        chronicScore,
        entryIds: b.entryIds,
      }
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.avgWinLoss - a.avgWinLoss ||
        b.lastSeenAt - a.lastSeenAt ||
        a.key.localeCompare(b.key),
    )

  const rankByKey = new Map<string, number>()
  const clusterByKey = new Map<string, RecurringMistakeCluster>()
  clusters.forEach((c, idx) => {
    rankByKey.set(c.key, idx + 1)
    clusterByKey.set(c.key, c)
  })

  return {
    totalMistakes,
    clusters,
    rankByKey,
    clusterByKey,
  }
}

/** Finds the recurring mistake cluster that `puzzle` belongs to (when `count >= minCount`). */
export function recurringClusterForPuzzle(
  puzzle: Pick<Puzzle, 'fen' | 'phase' | 'motifs' | 'played'>,
  report: RecurringMistakeReport,
  minCount = 2,
): RecurringMistakeCluster | null {
  const { key } = recurringClusterKeyOf(puzzle)
  const cluster = report.clusterByKey.get(key)
  return cluster && cluster.count >= minCount ? cluster : null
}

/**
 * Reorders due and fresh Leitner puzzles so the user's most chronic recurring mistake clusters
 * come first while respecting spaced-repetition waiting windows (`dueAt > now` excluded when
 * `progress` and `now` are supplied).
 */
export function prioritizeRecurringPuzzles<
  T extends Pick<Puzzle, 'id' | 'fen' | 'phase' | 'motifs' | 'played' | 'endTime' | 'ply'>,
>(
  puzzles: readonly T[],
  report: RecurringMistakeReport,
  options?: PrioritizeRecurringOptions,
): T[] {
  const progress = options?.progress
  const now = options?.now
  const minClusterCount = Math.max(2, options?.minClusterCount ?? 2)

  const eligible: T[] = []
  for (const puzzle of puzzles) {
    if (progress && typeof now === 'number') {
      const p = progress.get(puzzle.id)
      if (p && p.dueAt > now) continue
    }
    eligible.push(puzzle)
  }

  const meta = new Map<
    string,
    { chronicTier: number; isDue: number; failures: number; dueAt: number }
  >()
  const totalClusters = report.clusters.length

  for (const puzzle of eligible) {
    const { key } = recurringClusterKeyOf(puzzle)
    const cluster = report.clusterByKey.get(key)
    const rank = report.rankByKey.get(key)
    const chronicTier =
      cluster && cluster.count >= minClusterCount && rank !== undefined
        ? totalClusters - rank + 1
        : 0

    const p = progress?.get(puzzle.id)
    const isDue = p && (typeof now !== 'number' || p.dueAt <= now) ? 1 : 0
    const failures = p ? Math.max(0, p.attempts - p.correct) : 0
    const dueAt = p ? p.dueAt : Number.POSITIVE_INFINITY

    meta.set(puzzle.id, { chronicTier, isDue, failures, dueAt })
  }

  return [...eligible].sort((a, b) => {
    const ma = meta.get(a.id)!
    const mb = meta.get(b.id)!
    if (mb.chronicTier !== ma.chronicTier) return mb.chronicTier - ma.chronicTier
    if (mb.isDue !== ma.isDue) return mb.isDue - ma.isDue
    if (mb.failures !== ma.failures) return mb.failures - ma.failures
    if (ma.isDue && mb.isDue && ma.dueAt !== mb.dueAt) return ma.dueAt - mb.dueAt
    return b.endTime - a.endTime || a.ply - b.ply
  })
}
