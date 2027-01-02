import type { Color, Square } from 'chess.js'
import { other, wayMoves } from './attack'
import { place, play, type KidMove, type Placement } from './board'
import { gainOf, worthOf } from './exchange'
import { pick, type GameState, type KidGame } from './game'
import { riskyWays } from './question'

/**
 * "Collect": ten moves each, and every piece taken counts what it is worth. There are no kings. An
 * exchange that is going on after the last move is played to its end.
 */
export interface Collect extends GameState {
  points: Readonly<Record<Color, number>>
  /** Moves left, both sides together. */
  left: number
  /** Where a piece was taken with the last move. */
  taken: Square | null
}

export const COLLECT_MOVES = 10

const start = (): Collect => ({
  board: place('Ra1 Bc1 Qd1 Ng1 Pa2 Pd2 Pe2 Pg2', 'Ra8 Bc8 Qd8 Ng8 Pa7 Pd7 Pe7 Pg7'),
  turn: 'w',
  result: null,
  points: { w: 0, b: 0 },
  left: 2 * COLLECT_MOVES,
  taken: null,
})

/** After the last move only taking back is left, and only when it pays. */
function movesOf({ board, left, taken }: Collect, color: Color): KidMove[] {
  const all = wayMoves(board, color)
  if (left > 0) return all
  // Only that exchange goes on, so a piece left hanging elsewhere does not count.
  return taken ? all.filter((m) => m.to === taken && worthOf(board, m, undefined, taken) > 0) : []
}

const moves = (state: Collect): KidMove[] => movesOf(state, state.turn)

const hasPieces = (board: Placement, color: Color) =>
  Object.values(board).some((piece) => piece[0] === color)

function playMove(state: Collect, move: KidMove): Collect {
  const { board, turn, points } = state
  const next: Collect = {
    board: play(board, move),
    turn: other(turn),
    result: null,
    points: { ...points, [turn]: points[turn] + gainOf(board, move) },
    left: Math.max(0, state.left - 1),
    taken: board[move.to] ? move.to : null,
  }
  if (hasPieces(next.board, 'w') && hasPieces(next.board, 'b')) {
    if (moves(next).length > 0) return next
    // A side that cannot move misses its turn.
    const skipped = { ...next, turn, left: next.left - 1 }
    if (skipped.left > 0 && moves(skipped).length > 0) return skipped
  }
  const { w, b } = next.points
  return { ...next, result: w > b ? 'white' : w < b ? 'black' : 'draw' }
}

/** How many captures in a row the lynx follows. */
const DEPTH = 4
/** The share of moves it plays without thinking. */
const CARELESS = 0.5

/** It always takes back when that costs nothing; otherwise it thinks every other time. */
function lynx(state: Collect, random: () => number): KidMove | null {
  const all = moves(state)
  // After the last move only the exchange on that square goes on, as in `movesOf`.
  const on = state.left > 0 ? undefined : (state.taken ?? undefined)
  const scored = all.map((move) => ({ move, worth: worthOf(state.board, move, DEPTH, on) }))
  const best = (list: typeof scored) => {
    const top = Math.max(...list.map((entry) => entry.worth))
    return pick(
      list.filter((entry) => entry.worth === top),
      random,
    )!.move
  }
  const back = scored.filter(({ move, worth }) => move.to === state.taken && worth >= 0)
  if (back.length > 0) return best(back)
  if (random() < CARELESS) return pick(all, random)
  return scored.length > 0 ? best(scored) : null
}

export const collect: KidGame<Collect> = {
  start,
  moves,
  play: playMove,
  lynx,
  risky: ({ board }, from) => riskyWays(board, from),
}
