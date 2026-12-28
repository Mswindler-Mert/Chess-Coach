import { Chess } from 'chess.js'
import { applyUci } from './pack'
import type { PackPuzzle } from './types'

export const START_RATING = 1000
export const MIN_RATING = 400
export const MAX_RATING = 2800

const PROVISIONAL_ATTEMPTS = 20
const K_PROVISIONAL = 40
const K_ESTABLISHED = 20

export interface PackStats {
  rating: number
  solved: number
  attempts: number
  streak: number
  best: number
}

export const NEW_STATS: PackStats = {
  rating: START_RATING,
  solved: 0,
  attempts: 0,
  streak: 0,
  best: 0,
}

/** Updates Elo rating and counters after one rated puzzle attempt. */
export function applyResult(stats: PackStats, puzzleRating: number, correct: boolean): PackStats {
  const expected = 1 / (1 + 10 ** ((puzzleRating - stats.rating) / 400))
  const k = stats.attempts < PROVISIONAL_ATTEMPTS ? K_PROVISIONAL : K_ESTABLISHED
  const actual = correct ? 1 : 0
  const rating = Math.min(
    MAX_RATING,
    Math.max(MIN_RATING, Math.round(stats.rating + k * (actual - expected))),
  )
  const streak = correct ? stats.streak + 1 : 0
  return {
    rating,
    solved: stats.solved + (correct ? 1 : 0),
    attempts: stats.attempts + 1,
    streak,
    best: Math.max(stats.best, streak),
  }
}

export type PackStep =
  | { kind: 'wrong' }
  | { kind: 'continue'; reply: string /* uci */; fen: string /* after reply */; next: number }
  | { kind: 'solved'; fen: string }

/**
 * Judges one user move in a pack puzzle.
 * `index` = position in `puzzle.solution` of the user's expected move; `fen` = current position.
 * The move must match the expected UCI (including promotion), except any legal checkmate always wins.
 */
export function judgeStep(puzzle: PackPuzzle, index: number, fen: string, uci: string): PackStep {
  if (!Number.isInteger(index) || index < 0 || index >= puzzle.solution.length || index % 2 !== 0) {
    return { kind: 'wrong' }
  }
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return { kind: 'wrong' }
  }
  if (!applyUci(chess, uci)) return { kind: 'wrong' }
  if (chess.isCheckmate()) return { kind: 'solved', fen: chess.fen() }
  if (uci !== puzzle.solution[index]) return { kind: 'wrong' }

  const reply = puzzle.solution[index + 1]
  if (!reply) return { kind: 'solved', fen: chess.fen() }
  if (!applyUci(chess, reply)) return { kind: 'wrong' }
  return { kind: 'continue', reply, fen: chess.fen(), next: index + 2 }
}
