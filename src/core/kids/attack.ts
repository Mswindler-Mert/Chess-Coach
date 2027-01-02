import type { Color, Square } from 'chess.js'
import { colorAt, FILES, play, typeAt, type KidMove, type Placement } from './board'

/**
 * Which squares pieces look at, and the moves that follow from it. Written out instead of using
 * chess.js because the lessons also need moves that leave the own king in danger (to explain them),
 * and because the lynx weighs hundreds of positions per move. `attack.test.ts` checks it against
 * chess.js.
 */

type Step = readonly [number, number]

const STRAIGHT: readonly Step[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
const DIAGONAL: readonly Step[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]
const AROUND = [...STRAIGHT, ...DIAGONAL]
const JUMPS: readonly Step[] = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
]

export const other = (color: Color): Color => (color === 'w' ? 'b' : 'w')

/** The square `[files, ranks]` away, or null outside the board. */
function shift(square: Square, [files, ranks]: Step): Square | null {
  const file = FILES[FILES.indexOf(square[0]!) + files]
  const rank = Number(square[1]) + ranks
  return file && rank >= 1 && rank <= 8 ? (`${file}${rank}` as Square) : null
}

const squaresOf = (board: Placement, color: Color): Square[] =>
  (Object.keys(board) as Square[]).filter((square) => colorAt(board, square) === color)

/** Every square the piece on `from` looks at; a friend standing there is protected. */
export function attacks(board: Placement, from: Square): Square[] {
  const type = typeAt(board, from)
  if (!type) return []
  const single = (steps: readonly Step[]) =>
    steps.map((step) => shift(from, step)).filter((square) => square !== null)
  if (type === 'n') return single(JUMPS)
  if (type === 'k') return single(AROUND)
  if (type === 'p') {
    const ahead = colorAt(board, from) === 'w' ? 1 : -1
    return single([
      [-1, ahead],
      [1, ahead],
    ])
  }
  const seen: Square[] = []
  for (const step of type === 'r' ? STRAIGHT : type === 'b' ? DIAGONAL : AROUND) {
    let square = shift(from, step)
    while (square) {
      seen.push(square)
      if (board[square]) break
      square = shift(square, step)
    }
  }
  return seen
}

/** Pieces of `by` that look at a square. */
export const attackersOf = (board: Placement, square: Square, by: Color): Square[] =>
  squaresOf(board, by).filter((from) => attacks(board, from).includes(square))

/** Moves as the pieces go, even when they leave the own king in danger. No castling. */
export function wayMoves(board: Placement, color: Color): KidMove[] {
  const moves: KidMove[] = []
  for (const from of squaresOf(board, color)) {
    const pawn = typeAt(board, from) === 'p'
    for (const to of attacks(board, from)) {
      const target = colorAt(board, to)
      if (target === color || (pawn && target === null)) continue
      moves.push({ from, to })
    }
    if (!pawn) continue
    const ahead = color === 'w' ? 1 : -1
    const one = shift(from, [0, ahead])
    if (!one || board[one]) continue
    moves.push({ from, to: one })
    const two = shift(from, [0, 2 * ahead])
    if (from[1] === (color === 'w' ? '2' : '7') && two && !board[two]) moves.push({ from, to: two })
  }
  return moves
}

/** Where the piece on `from` can go, as its way is drawn on the board. */
export function waysFrom(board: Placement, from: Square): Square[] {
  const color = colorAt(board, from)
  return color
    ? wayMoves(board, color)
        .filter((move) => move.from === from)
        .map((move) => move.to)
    : []
}

export const kingOf = (board: Placement, color: Color): Square | null =>
  squaresOf(board, color).find((square) => typeAt(board, square) === 'k') ?? null

/** Enemy pieces that give check to the king of `color`. */
export function checkersOf(board: Placement, color: Color): Square[] {
  const king = kingOf(board, color)
  return king ? attackersOf(board, king, other(color)) : []
}

export const inCheck = (board: Placement, color: Color): boolean =>
  checkersOf(board, color).length > 0

/** Moves that are really allowed. */
export const safeMoves = (board: Placement, color: Color): KidMove[] =>
  wayMoves(board, color).filter((move) => !inCheck(play(board, move), color))

/** An arrow from every piece that gives check to the king it looks at. */
export const checkArrows = (board: Placement): KidMove[] =>
  (['w', 'b'] as const).flatMap((color) =>
    checkersOf(board, color).map((from) => ({ from, to: kingOf(board, color)! })),
  )

/** In check and no way out. */
export const isMate = (board: Placement, color: Color): boolean =>
  inCheck(board, color) && safeMoves(board, color).length === 0

/** Not in check, but nothing to play. */
export const isStalemate = (board: Placement, color: Color): boolean =>
  !inCheck(board, color) && safeMoves(board, color).length === 0
