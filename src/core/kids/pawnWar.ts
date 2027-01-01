import type { Color, Square } from 'chess.js'
import { other, wayMoves, waysFrom } from './attack'
import { colorAt, FILES, place, play, type KidMove, type Placement } from './board'
import { pick, type GameState, type KidGame } from './game'

/**
 * Pawn war: eight pawns each, white (the child) starts. The first pawn on the last rank wins, and
 * so does taking every enemy pawn. No move on your turn is a draw. No en passant.
 */
export type PawnWar = GameState

const row = (rank: number) => [...FILES].map((file) => `P${file}${rank}`).join(' ')

export const startPawnWar = (): PawnWar => ({
  board: place(row(2), row(7)),
  turn: 'w',
  result: null,
})

const at = (file: number, rank: number): Square | null =>
  file >= 0 && file < 8 && rank >= 1 && rank <= 8 ? (`${FILES[file]}${rank}` as Square) : null

/** With nothing but pawns on the board every way is allowed. */
export const pawnMoves = wayMoves

const isLastRank = (square: Square, turn: Color) => square[1] === (turn === 'w' ? '8' : '1')

export function playPawnWar(game: PawnWar, move: KidMove): PawnWar {
  const turn = other(game.turn)
  const board = play(game.board, move)
  const won =
    isLastRank(move.to, game.turn) || !Object.values(board).some((piece) => piece[0] === turn)
  if (won) return { board, turn, result: game.turn === 'w' ? 'white' : 'black' }
  return { board, turn, result: pawnMoves(board, turn).length === 0 ? 'draw' : null }
}

/** Squares in front of `color`'s pawns that an enemy pawn could take on. */
export function dangerSquares(board: Placement, color: Color): Square[] {
  const step = color === 'w' ? -1 : 1
  const squares = new Set<Square>()
  for (const from of Object.keys(board) as Square[]) {
    if (colorAt(board, from) === color) continue
    for (const side of [-1, 1]) {
      const to = at(FILES.indexOf(from[0]!) + side, Number(from[1]) + step)
      if (to) squares.add(to)
    }
  }
  return [...squares]
}

const WIN = 100

/** How good a move is for the side making it, looking one answer ahead. */
function valueOf(game: PawnWar, move: KidMove): number {
  const mine = game.turn
  const count = (board: Placement) =>
    Object.values(board).reduce((sum, piece) => sum + (piece[0] === mine ? 1 : -1), 0)
  const next = playPawnWar(game, move)
  if (next.result === 'draw') return 0
  if (next.result) return WIN
  let worst = Infinity
  for (const reply of pawnMoves(next.board, next.turn)) {
    const after = playPawnWar(next, reply)
    const value = after.result === 'draw' ? 0 : after.result ? -WIN : count(after.board)
    worst = Math.min(worst, value)
  }
  return worst
}

/** The share of moves the lynx plays without thinking. Tried out over hundreds of games. */
export const LYNX_CARELESS = 0.5

/** The lynx's move: half the time the best one it sees, half the time just any. */
export function lynxPawnMove(game: PawnWar, random: () => number): KidMove | null {
  const moves = pawnMoves(game.board, game.turn)
  if (moves.length === 0) return null
  if (random() < LYNX_CARELESS) return pick(moves, random)
  const scored = moves.map((move) => ({ move, value: valueOf(game, move) }))
  const best = Math.max(...scored.map((s) => s.value))
  return pick(
    scored.filter((s) => s.value === best).map((s) => s.move),
    random,
  )
}

export const pawnWar: KidGame<PawnWar> = {
  start: startPawnWar,
  moves: ({ board, turn }) => pawnMoves(board, turn),
  play: playPawnWar,
  lynx: lynxPawnMove,
  risky: ({ board }, from) => {
    const danger = dangerSquares(board, 'w')
    return waysFrom(board, from).filter((square) => danger.includes(square))
  },
}
