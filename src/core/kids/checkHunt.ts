import type { Color, PieceSymbol, Square } from 'chess.js'
import { checkersOf, inCheck, other, safeMoves } from './attack'
import { place, play, typeAt, type KidMove } from './board'
import { worthOf } from './exchange'
import { pick, type GameState, type KidGame } from './game'
import { riskyWays } from './question'

/** A kind of piece that gave check and was not taken at once, or a piece of the other side that was. */
export type Flag = PieceSymbol | 'gift'

/**
 * "Check hunt": a check counts when the piece that gives it is not taken with the very next move.
 * Each kind of piece counts once. When it is taken, the flag goes to the other side. Three flags
 * win, and so does mate. After 20 moves each the one with more flags wins; when they are equal, the
 * next flag within ten moves does.
 */
export interface CheckHunt extends GameState {
  flags: Readonly<Record<Color, readonly Flag[]>>
  /** Who got a flag with the last move. */
  gained: Color | null
  /** Pieces that give check now; the next move decides about their flag. */
  pending: readonly Square[]
  /** Moves left, both sides together. */
  left: number
  /** Equal after all moves: the next flag wins. */
  extra: boolean
  end: 'flags' | 'mate' | 'stalemate' | 'moves' | null
}

export const HUNT_MOVES = 20
export const EXTRA_MOVES = 10
export const FLAGS_TO_WIN = 3

const start = (): CheckHunt => ({
  board: place('Ra1 Nb1 Bc1 Qd1 Ke1 Pa2 Pd2 Pe2 Ph2', 'Ra8 Nb8 Bc8 Qd8 Ke8 Pa7 Pd7 Pe7 Ph7'),
  turn: 'w',
  result: null,
  flags: { w: [], b: [] },
  gained: null,
  pending: [],
  left: 2 * HUNT_MOVES,
  extra: false,
  end: null,
})

const winner = (color: Color) => (color === 'w' ? 'white' : 'black')

/** The flags once it is known whether the checking pieces were taken. */
function flagsAfter({ board, turn, flags, pending }: CheckHunt, move: KidMove): CheckHunt['flags'] {
  if (pending.length === 0) return flags
  if (pending.includes(move.to)) return { ...flags, [turn]: [...flags[turn], 'gift'] }
  const rival = other(turn)
  const kinds = new Set(pending.map((square) => typeAt(board, square)!))
  const added = [...kinds].filter((kind) => !flags[rival].includes(kind))
  return { ...flags, [rival]: [...flags[rival], ...added] }
}

function playMove(state: CheckHunt, move: KidMove): CheckHunt {
  const { turn } = state
  const rival = other(turn)
  const board = play(state.board, move)
  const flags = flagsAfter(state, move)
  const next: CheckHunt = {
    ...state,
    board,
    turn: rival,
    flags,
    gained: [rival, turn].find((c) => flags[c].length > state.flags[c].length) ?? null,
    pending: checkersOf(board, rival),
    left: state.left - 1,
  }
  for (const color of [rival, turn]) {
    if (flags[color].length >= FLAGS_TO_WIN) return { ...next, result: winner(color), end: 'flags' }
  }
  if (safeMoves(board, rival).length === 0) {
    return inCheck(board, rival)
      ? { ...next, result: winner(turn), end: 'mate' }
      : { ...next, result: 'draw', end: 'stalemate' }
  }
  // A check on the last move still has to be answered.
  const over = next.left <= 0 && next.pending.length === 0
  if (!over && !state.extra) return next
  const lead = flags.w.length - flags.b.length
  if (lead !== 0) return { ...next, result: lead > 0 ? 'white' : 'black', end: 'flags' }
  if (!over) return next
  return state.extra
    ? { ...next, result: 'draw', end: 'moves' }
    : { ...next, extra: true, left: 2 * EXTRA_MOVES }
}

/** How many captures in a row the lynx follows. */
const DEPTH = 4
/** The share of moves it plays without thinking. Tried out over hundreds of games. */
const CARELESS = 0.5
/** What a flag is worth to it, in pawns. */
const FLAG_WORTH = 4

/** How good a move is: what it wins, and whether it earns a flag that cannot be taken away. */
function huntWorth({ board, turn, flags }: CheckHunt, move: KidMove): number {
  const next = play(board, move)
  const rival = other(turn)
  const checkers = checkersOf(next, rival)
  const earns =
    checkers.some((square) => !flags[turn].includes(typeAt(next, square)!)) &&
    !safeMoves(next, rival).some((reply) => checkers.includes(reply.to))
  return worthOf(board, move, DEPTH) + (earns ? FLAG_WORTH : 0)
}

/** It always takes a checking piece when that costs nothing; otherwise it thinks every other time. */
export function huntLynx(
  state: CheckHunt,
  random: () => number,
  careless = CARELESS,
): KidMove | null {
  const all = safeMoves(state.board, state.turn)
  const best = (list: readonly KidMove[], worth: (move: KidMove) => number) => {
    const scored = list.map((move) => ({ move, worth: worth(move) }))
    const top = Math.max(...scored.map((entry) => entry.worth))
    return pick(
      scored.filter((entry) => entry.worth === top),
      random,
    )!.move
  }
  const takes = all.filter(
    (move) => state.pending.includes(move.to) && worthOf(state.board, move, DEPTH) >= 0,
  )
  if (takes.length > 0) return best(takes, (move) => worthOf(state.board, move, DEPTH))
  if (all.length === 0 || random() < careless) return pick(all, random)
  return best(all, (move) => huntWorth(state, move))
}

export const checkHunt: KidGame<CheckHunt> = {
  start,
  moves: ({ board, turn }) => safeMoves(board, turn),
  play: playMove,
  lynx: huntLynx,
  risky: ({ board }, from) => riskyWays(board, from),
}
