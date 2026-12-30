import type { GameAnalysis, MoveClass } from '../analysis/types'
import type { Color } from './model'
import type { Replay } from './replay'
import type { Puzzle } from '../training/puzzles'

export interface ReviewMove {
  /** 1-based half-move number. */
  ply: number
  san: string
  uci: string
  byUser: boolean
  moveClass: MoveClass
  /** Position after this move. */
  fen: string
  /** Engine's best move instead of this move, in UCI notation. */
  bestUci: string | null
}

/**
 * Joins replay moves with analysis into per-ply review steps.
 * Truncates safely to the shorter side when lengths differ or the replay is missing.
 */
export function buildReviewMoves(
  replay: Pick<Replay, 'moves'> | null,
  analysis: Pick<GameAnalysis, 'moves' | 'positions'>,
  userColor: Color,
): ReviewMove[] {
  if (!replay) return []
  const length = Math.min(replay.moves.length, analysis.moves.length)
  const moves: ReviewMove[] = []
  for (let i = 0; i < length; i++) {
    const replayMove = replay.moves[i]
    const analysed = analysis.moves[i]
    if (!replayMove || !analysed) break
    const ply = i + 1
    moves.push({
      ply,
      san: replayMove.san,
      uci: replayMove.uci,
      byUser: analysed.color === userColor,
      moveClass: analysed.moveClass,
      fen: replayMove.fen,
      bestUci: analysis.positions[ply - 1]?.bestMove ?? null,
    })
  }
  return moves
}

/** Clamps a half-move index into `0..moveCount` (0 = starting position). */
export function clampPly(ply: number, moveCount: number): number {
  const max = Math.max(0, Math.trunc(moveCount))
  if (!Number.isFinite(ply)) return 0
  return Math.min(max, Math.max(0, Math.trunc(ply)))
}

/**
 * Opening ply when entering a game: the remembered ply if any, otherwise the first mistake in
 * the game, otherwise the final move. Always clamped to `0..moveCount`.
 */
export function initialReviewPly(
  savedPly: number | undefined,
  mistakes: readonly Pick<Puzzle, 'ply'>[],
  moveCount: number,
): number {
  const max = Math.max(0, Math.trunc(moveCount))
  if (max === 0) return 0
  if (savedPly !== undefined) return clampPly(savedPly, max)
  let first: number | undefined
  for (const mistake of mistakes) {
    if (mistake.ply >= 1 && mistake.ply <= max && (first === undefined || mistake.ply < first)) {
      first = mistake.ply
    }
  }
  return first ?? max
}

/**
 * The next mistake after `currentPly`, wrapping around to the first one after the last.
 * Returns `null` when there are no mistakes or when the only mistake is already shown.
 */
export function nextMistakePly(
  currentPly: number,
  mistakes: readonly Pick<Puzzle, 'ply'>[],
  moveCount: number,
): number | null {
  const max = Math.max(0, Math.trunc(moveCount))
  if (max === 0 || mistakes.length === 0) return null
  const current = clampPly(currentPly, max)
  const valid = mistakes.map((m) => m.ply).filter((ply) => ply >= 1 && ply <= max)
  const plies = [...new Set(valid)].sort((a, b) => a - b)
  const target = plies.find((ply) => ply > current) ?? plies[0]
  return target === undefined || target === current ? null : target
}
