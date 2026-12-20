import type { PositionRequest } from '../core/analysis/analyzeGame'
import type { ActiveVariationLine, VariationTree } from '../core/analysis/variationTree'
import type { Replay } from '../core/games/replay'
import type { RepertoireReport } from '../core/openings/repertoire'
import type { PuzzleProgress } from '../core/training/leitner'
import type { Puzzle } from '../core/training/puzzles'
import {
  prioritizeRecurringPuzzles,
  type RecurringMistakeCluster,
  type RecurringMistakeReport,
} from '../core/training/recurringMistakes'
import { t } from '../i18n'

/** Builds a UCI `PositionRequest` from `replay.startFen` through the active variation cursor. */
export function buildVariationPositionRequest(
  replay: Pick<Replay, 'startFen' | 'moves'>,
  line: ActiveVariationLine,
): PositionRequest {
  const clampedAnchor = Math.max(0, Math.min(replay.moves.length, line.anchorPly))
  const anchorMovesUci = replay.moves.slice(0, clampedAnchor).map((m) => m.uci)
  const clampedCursor = Math.max(0, Math.min(line.nodes.length, line.cursor))
  const variationUcis = line.nodes.slice(0, clampedCursor).map((n) => n.uci)
  const fen =
    clampedCursor > 0 ? (line.nodes[clampedCursor - 1]?.fenAfter ?? line.anchorFen) : line.anchorFen
  return {
    startFen: replay.startFen,
    moves: [...anchorMovesUci, ...variationUcis],
    fen,
  }
}

/** Counts how many root sibling branches exist at each main-game `anchorPly`. */
export function getBranchCountsByPly(tree: VariationTree): Record<number, number> {
  const counts: Record<number, number> = {}
  for (const [plyKey, roots] of Object.entries(tree.rootsByPly)) {
    if (roots.length > 0) {
      counts[Number(plyKey)] = roots.length
    }
  }
  return counts
}

/**
 * Computes the user's book compliance ratio in `[0, 1]` across matched repertoire games:
 * share of matched games where the user did not deviate from book first.
 */
export function computeRepertoireCompliance(
  report: Pick<RepertoireReport, 'matchedGames' | 'userDeviationCount'>,
): number {
  if (report.matchedGames <= 0) return 0
  const compliant = Math.max(0, report.matchedGames - report.userDeviationCount)
  return compliant / report.matchedGames
}

/** Formats a recurring mistake cluster's `(phase, primaryMotif, piece)` signature for UI display. */
export function formatRecurringClusterSignature(
  cluster: Pick<RecurringMistakeCluster, 'phase' | 'primaryMotif' | 'piece'>,
): string {
  const phase = t(`phase.${cluster.phase}`)
  const motif = cluster.primaryMotif
    ? t(`motif.${cluster.primaryMotif}`)
    : t('puzzles.recurring.unclassified')
  const piece = cluster.piece ? t(`piece.${cluster.piece}`) : t('puzzles.recurring.anyPiece')
  return t('puzzles.recurring.signature', { phase, motif, piece })
}

/**
 * Returns a recurring-mistake-prioritized puzzle queue when at least one chronic cluster
 * (`count >= minClusterCount`) exists; otherwise preserves the base Leitner queue order.
 */
export function buildPrioritizedPuzzleQueue(
  filteredPuzzles: readonly Puzzle[],
  baseQueue: readonly Puzzle[],
  report: RecurringMistakeReport | null,
  progress: ReadonlyMap<string, PuzzleProgress>,
  now: number,
  minClusterCount = 2,
): Puzzle[] {
  if (!report || !report.clusters.some((c) => c.count >= minClusterCount)) {
    return [...baseQueue]
  }
  return prioritizeRecurringPuzzles(filteredPuzzles, report, {
    progress,
    now,
    minClusterCount,
  })
}
