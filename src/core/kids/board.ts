import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'

/** Pieces by square, as the board component names them ("wR"). Kings may be missing. */
export type Placement = Partial<Record<Square, string>>

export interface KidMove {
  from: Square
  to: Square
}

export const FILES = 'abcdefgh'
export const SQUARES: readonly Square[] = [...'87654321'].flatMap((rank) =>
  [...FILES].map((file) => `${file}${rank}` as Square),
)

/** `place('Ra1 Pa3', 'Ng6')`: white pieces, then black ones. */
export function place(white: string, black = ''): Placement {
  const out: Placement = {}
  for (const [color, list] of [
    ['w', white],
    ['b', black],
  ] as const) {
    for (const token of list.split(' ').filter(Boolean)) {
      const match = /^([KQRBNP])([a-h][1-8])$/.exec(token)
      if (!match) throw new Error(`Bad piece: ${token}`)
      const square = match[2] as Square
      if (out[square]) throw new Error(`Two pieces on ${square}`)
      out[square] = `${color}${match[1]}`
    }
  }
  return out
}

export const colorAt = (board: Placement, square: Square): Color | null =>
  (board[square]?.[0] as Color | undefined) ?? null

export const typeAt = (board: Placement, square: Square): PieceSymbol | null =>
  (board[square]?.[1]?.toLowerCase() as PieceSymbol | undefined) ?? null

export function toFen(board: Placement, turn: Color = 'w'): string {
  const rows = [...'87654321'].map((rank) => {
    let row = ''
    let empty = 0
    for (const file of FILES) {
      const piece = board[`${file}${rank}` as Square]
      if (!piece) {
        empty++
        continue
      }
      if (empty) row += empty
      empty = 0
      row += piece[0] === 'w' ? piece[1] : piece[1]!.toLowerCase()
    }
    return empty ? row + empty : row
  })
  return `${rows.join('/')} ${turn} - - 0 1`
}

const load = (board: Placement, turn: Color) =>
  new Chess(toFen(board, turn), { skipValidation: true })

/** Legal moves without en passant and castling; a pawn always becomes a queen. */
export function legalMoves(board: Placement, turn: Color = 'w'): KidMove[] {
  return load(board, turn)
    .moves({ verbose: true })
    .filter((move) => !move.promotion || move.promotion === 'q')
    .map(({ from, to }) => ({ from, to }))
}

/** Squares the piece on `square` may move to. */
export const movesFrom = (board: Placement, square: Square): Square[] => {
  const color = colorAt(board, square)
  if (!color) return []
  return legalMoves(board, color)
    .filter((move) => move.from === square)
    .map((move) => move.to)
}

/**
 * Plays a move without checking it. A king that goes two squares to the side takes the rook along.
 */
export function play(board: Placement, { from, to }: KidMove): Placement {
  const next = { ...board }
  const piece = next[from]
  if (!piece) return next
  delete next[from]
  const last = piece[0] === 'w' ? '8' : '1'
  next[to] = piece[1] === 'P' && to[1] === last ? `${piece[0]}Q` : piece
  if (piece[1] === 'K' && from[0] === 'e' && (to[0] === 'g' || to[0] === 'c')) {
    const [corner, beside] = to[0] === 'g' ? (['h', 'f'] as const) : (['a', 'd'] as const)
    const rook = next[`${corner}${to[1]}` as Square]
    if (rook === `${piece[0]}R`) {
      delete next[`${corner}${to[1]}` as Square]
      next[`${beside}${to[1]}` as Square] = rook
    }
  }
  return next
}

export const mirrorSquare = (square: Square): Square =>
  `${FILES[7 - FILES.indexOf(square[0]!)]}${square[1]}` as Square

/** The same position with left and right swapped. */
export function mirrorBoard(board: Placement): Placement {
  return Object.fromEntries(
    Object.entries(board).map(([square, piece]) => [mirrorSquare(square as Square), piece]),
  ) as Placement
}

/**
 * The shortest way for one piece to visit every goal square while nothing else moves, or null when
 * it takes more than `limit` moves.
 */
export function shortestPath(
  board: Placement,
  from: Square,
  goals: readonly Square[],
  limit = 6,
): Square[] | null {
  interface Node {
    board: Placement
    at: Square
    left: readonly Square[]
    path: Square[]
  }
  let level: Node[] = [{ board, at: from, left: goals, path: [] }]
  const seen = new Set<string>()
  for (let depth = 0; depth < limit; depth++) {
    const next: Node[] = []
    for (const node of level) {
      for (const to of movesFrom(node.board, node.at)) {
        const left = node.left.filter((goal) => goal !== to)
        const path = [...node.path, to]
        if (left.length === 0) return path
        const key = `${to}:${left.join()}`
        if (seen.has(key)) continue
        seen.add(key)
        next.push({ board: play(node.board, { from: node.at, to }), at: to, left, path })
      }
    }
    level = next
  }
  return null
}

/** Why a piece cannot go to a square: something stands in between, or it does not move that way. */
export function whyNot(board: Placement, from: Square, to: Square): 'blocked' | 'shape' {
  const piece = board[from]
  if (!piece) return 'shape'
  // Alone on the board (with the target piece, for pawns), could it get there?
  const alone: Placement = { [from]: piece }
  if (board[to] && board[to]![0] !== piece[0]) alone[to] = board[to]
  return movesFrom(alone, from).includes(to) ? 'blocked' : 'shape'
}
