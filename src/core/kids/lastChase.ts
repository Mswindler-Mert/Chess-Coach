import type { Color } from 'chess.js'
import { isMate, isStalemate, other, safeMoves } from './attack'
import { place, play, toFen, type KidMove } from './board'
import { pick, type GameState, type KidGame } from './game'
import { riskyWays, staleWays } from './question'

/**
 * "The last chase": queen, rook and king against the lone king of the lynx. Only mate within 30
 * moves wins; stalemate, no moves left and losing both pieces do not.
 */
export interface LastChase extends GameState {
  /** The child's moves left. */
  left: number
  /** How often each position has been on the board with the child to move. */
  seen: Readonly<Record<string, number>>
  /** The lynx just took a piece. */
  lost: boolean
  end: 'mate' | 'stalemate' | 'moves' | 'pieces' | null
}

export const CHASE_MOVES = 30

const start = (): LastChase => ({
  board: place('Kg1 Qd1 Ra2', 'Ke6'),
  turn: 'w',
  result: null,
  left: CHASE_MOVES,
  seen: {},
  lost: false,
  end: null,
})

const count = ({ board }: GameState, color: Color) =>
  Object.values(board).filter((piece) => piece[0] === color).length

function playMove(state: LastChase, move: KidMove): LastChase {
  const { turn, seen } = state
  const board = play(state.board, move)
  const white = turn === 'w'
  const key = toFen(board).split(' ')[0]!
  const next: LastChase = {
    ...state,
    board,
    turn: other(turn),
    left: white ? state.left - 1 : state.left,
    seen: white ? seen : { ...seen, [key]: (seen[key] ?? 0) + 1 },
    lost: !white && state.board[move.to] !== undefined,
  }
  if (white) {
    if (isMate(board, 'b')) return { ...next, result: 'white', end: 'mate' }
    if (isStalemate(board, 'b')) return { ...next, result: 'draw', end: 'stalemate' }
    return next
  }
  if (count(next, 'w') === 1) return { ...next, result: 'draw', end: 'pieces' }
  return next.left === 0 ? { ...next, result: 'draw', end: 'moves' } : next
}

/** The same position for the second time: the child is going round in circles. */
export const isCircling = ({ board, seen }: LastChase): boolean =>
  (seen[toFen(board).split(' ')[0]!] ?? 0) > 1

/** Whether queen and rook are both still there. */
export const hasBoth = (state: LastChase): boolean => count(state, 'w') === 3

/** It takes what it can and otherwise runs anywhere. */
function lynx({ board, turn }: LastChase, random: () => number): KidMove | null {
  const ways = safeMoves(board, turn)
  const takes = ways.filter((way) => board[way.to])
  return pick(takes.length > 0 ? takes : ways, random)
}

export const lastChase: KidGame<LastChase> = {
  start,
  moves: ({ board, turn }) => safeMoves(board, turn),
  play: playMove,
  lynx,
  risky: ({ board }, from) => [...riskyWays(board, from), ...staleWays(board, from)],
}
