import type { Square } from 'chess.js'
import { attackersOf, kingOf } from './attack'
import type { KidMove, Placement } from './board'

/** Why the king may not castle to this side. */
export type CastleBar = 'between' | 'check' | 'through'

export interface CastleWay {
  move: KidMove
  /** Null when it is allowed. Whether king or rook have moved before is not on the board. */
  bar: CastleBar | null
  /** The pieces that prevent it, with the square that matters. */
  by: readonly KidMove[]
  /** Squares the king crosses and lands on. */
  path: readonly Square[]
}

const SIDES = [
  { corner: 'h1', to: 'g1', between: ['f1', 'g1'], path: ['f1', 'g1'] },
  { corner: 'a1', to: 'c1', between: ['d1', 'c1', 'b1'], path: ['d1', 'c1'] },
] as const satisfies readonly {
  corner: Square
  to: Square
  between: readonly Square[]
  path: readonly Square[]
}[]

const KING: Square = 'e1'

/** Castling for the child, one entry per side that still has its rook in the corner. */
export function castleWays(board: Placement): CastleWay[] {
  if (kingOf(board, 'w') !== KING) return []
  const looksAt = (squares: readonly Square[]) =>
    squares.flatMap((to) => attackersOf(board, to, 'b').map((from) => ({ from, to })))
  return SIDES.filter(({ corner }) => board[corner] === 'wR').map(({ to, between, path }) => {
    const move = { from: KING, to }
    const inside = between.filter((square) => board[square])
    if (inside.length > 0) {
      return { move, path, bar: 'between', by: inside.map((from) => ({ from, to: from })) }
    }
    const checks = looksAt([KING])
    if (checks.length > 0) return { move, path, bar: 'check', by: checks }
    const crossed = looksAt(path)
    return { move, path, bar: crossed.length > 0 ? 'through' : null, by: crossed }
  })
}
