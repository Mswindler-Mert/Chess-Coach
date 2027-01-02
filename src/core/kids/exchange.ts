import type { Color, PieceSymbol, Square } from 'chess.js'
import { other, safeMoves } from './attack'
import { play, typeAt, type KidMove, type Placement } from './board'

/** What a piece is worth, counted in pawns. */
export const VALUE: Readonly<Record<PieceSymbol, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** What a move wins at once: the piece it takes, and a queen for a pawn that arrives. */
export function gainOf(board: Placement, move: KidMove): number {
  const taken = typeAt(board, move.to)
  const arrives = typeAt(board, move.from) === 'p' && (move.to[1] === '8' || move.to[1] === '1')
  return (taken ? VALUE[taken] : 0) + (arrives ? VALUE.q - VALUE.p : 0)
}

export interface Capture {
  move: KidMove
  /** What it wins when both sides then go on taking as long as it pays. */
  net: number
}

/**
 * The capture that pays best for `color`, or null when none wins anything. `depth` limits how many
 * captures in a row are looked at, and `on` keeps both sides to the exchange on one square.
 */
export function bestCapture(
  board: Placement,
  color: Color,
  depth = 12,
  on?: Square,
): Capture | null {
  if (depth === 0) return null
  let best: Capture | null = null
  for (const move of safeMoves(board, color)) {
    if (!board[move.to] || (on && move.to !== on)) continue
    const net = worthOf(board, move, depth, on)
    if (net > (best?.net ?? 0)) best = { move, net }
  }
  return best
}

/** What a move is worth: what it wins, less what the other side can then win by taking. */
export function worthOf(board: Placement, move: KidMove, depth = 12, on?: Square): number {
  const color = board[move.from]![0] as Color
  const reply = bestCapture(play(board, move), other(color), depth - 1, on)
  return gainOf(board, move) - (reply?.net ?? 0)
}
