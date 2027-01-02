import type { PieceSymbol, Square } from 'chess.js'
import type { Placement } from './board'
import type { KidLine } from './types'

/**
 * Setting up the army in three rounds: with the fox piece by piece, from memory, and finding two
 * pieces the lynx has swapped. The pawns stand on the board from the start.
 */
export type SetupRound = 0 | 1 | 2

export const SETUP_ROUNDS = 3

/** The order the fox goes through: from the corners to the middle. */
export const ARMY = ['r', 'n', 'b', 'q', 'k'] as const satisfies readonly PieceSymbol[]
export type ArmyPiece = (typeof ARMY)[number]

const HOME: Partial<Record<Square, ArmyPiece>> = {
  a1: 'r',
  b1: 'n',
  c1: 'b',
  d1: 'q',
  e1: 'k',
  f1: 'b',
  g1: 'n',
  h1: 'r',
}
const SQUARES = Object.keys(HOME) as Square[]

const SWAPS: readonly (readonly [Square, Square])[] = [
  ['d1', 'e1'],
  ['b1', 'c1'],
]

export interface Setup {
  round: SetupRound
  /** What stands on the first rank. */
  placed: Partial<Record<Square, ArmyPiece>>
  /** The piece that is put down next. */
  hand: ArmyPiece | null
  /** Third round: which swap it is, and the first of the two pieces the child chose. */
  swap: number
  chosen: Square | null
  /** Squares to show in red. */
  wrong: readonly Square[]
  /** Something is shown for a moment; `settle` goes on. */
  waits: boolean
  done: boolean
  say: KidLine
  tone: 'good' | 'bad' | null
}

const START_LINES = ['kids.setup.r', 'kids.setup.memory', 'kids.setup.fix'] as const

const swapped = (index: number): Setup['placed'] => {
  const [a, b] = SWAPS[index]!
  return { ...HOME, [a]: HOME[b]!, [b]: HOME[a]! }
}

export const startSetup = (round: SetupRound): Setup => ({
  round,
  placed: round === 2 ? swapped(0) : {},
  hand: round === 0 ? 'r' : null,
  swap: 0,
  chosen: null,
  wrong: [],
  waits: false,
  done: false,
  say: START_LINES[round],
  tone: null,
})

/** How many of a kind are still on the shelf. */
export const onShelf = ({ round, placed }: Setup, type: ArmyPiece): number =>
  round === 2
    ? 0
    : (type === 'q' || type === 'k' ? 1 : 2) -
      Object.values(placed).filter((piece) => piece === type).length

const isFull = (placed: Setup['placed']) => Object.keys(placed).length === SQUARES.length

/** From memory, everything is put down: the child may ask whether it is right. */
export const canCheck = ({ round, placed, done, waits }: Setup): boolean =>
  round === 1 && !done && !waits && isFull(placed)

/** The army as it is drawn: pawns, the child's pieces and the lynx's ones that came with them. */
export function setupBoard({ round, placed, done }: Setup): Placement {
  const board: Placement = {}
  for (const square of SQUARES) {
    const file = square[0]!
    board[`${file}2` as Square] = 'wP'
    board[`${file}7` as Square] = 'bP'
    if (placed[square]) board[square] = `w${placed[square].toUpperCase()}`
    // In the last two rounds the other army would give the answer away.
    if (done || (round === 0 && placed[square])) {
      board[`${file}8` as Square] = `b${HOME[square]!.toUpperCase()}`
    }
  }
  return board
}

/** Takes a piece from the shelf. With the fox the order is fixed. */
export function takePiece(state: Setup, type: ArmyPiece): Setup {
  if (state.round !== 1 || state.done || state.waits || onShelf(state, type) === 0) return state
  return { ...state, hand: type, wrong: [], tone: null, say: `kids.setup.where.${type}` }
}

/** A tap on the board, or a piece dropped there. */
export function tapSetup(state: Setup, square: Square): Setup {
  if (state.done || state.waits || !HOME[square]) return state
  if (state.round === 0) return putWithFox(state, square)
  return state.round === 1 ? putFromMemory(state, square) : chooseSwap(state, square)
}

function putWithFox(state: Setup, square: Square): Setup {
  const { hand } = state
  if (!hand || state.placed[square]) return state
  if (HOME[square] !== hand) {
    return { ...state, wrong: [square], tone: 'bad', say: `kids.setup.${hand}` }
  }
  const placed = { ...state.placed, [square]: hand }
  const next = { ...state, placed, wrong: [] }
  if (isFull(placed)) {
    return { ...next, hand: null, done: true, tone: 'good', say: 'kids.setup.ready' }
  }
  if (onShelf(next, hand) > 0) return { ...next, tone: null, say: 'kids.setup.oneMore' }
  const after = ARMY[ARMY.indexOf(hand) + 1]!
  return { ...next, hand: after, tone: null, say: `kids.setup.${after}` }
}

function putFromMemory(state: Setup, square: Square): Setup {
  const standing = state.placed[square]
  const placed = { ...state.placed }
  const calm = { ...state, wrong: [], tone: null }
  if (standing) {
    // Back into the hand, to go somewhere else.
    delete placed[square]
    return { ...calm, placed, hand: standing, say: `kids.setup.where.${standing}` }
  }
  if (!state.hand) return { ...calm, say: 'kids.setup.first' }
  placed[square] = state.hand
  const more = onShelf({ ...state, placed }, state.hand) > 0
  return {
    ...calm,
    placed,
    hand: more ? state.hand : null,
    say: isFull(placed) ? 'kids.setup.full' : 'kids.setup.back',
  }
}

/** "Is it right?": what is not goes back to the shelf a moment later. */
export function checkSetup(state: Setup): Setup {
  if (!canCheck(state)) return state
  const wrong = SQUARES.filter((square) => state.placed[square] !== HOME[square])
  if (wrong.length === 0) {
    return { ...state, done: true, tone: 'good', say: 'kids.setup.byHeart' }
  }
  return {
    ...state,
    wrong,
    waits: true,
    hand: null,
    tone: 'bad',
    say: `kids.setup.${HOME[wrong[0]!]!}`,
  }
}

function chooseSwap(state: Setup, square: Square): Setup {
  const { chosen } = state
  const calm = { ...state, wrong: [], tone: null }
  if (!chosen) return { ...calm, chosen: square, say: 'kids.setup.with' }
  if (chosen === square) return { ...calm, chosen: null, say: 'kids.setup.fix' }
  const pair = SWAPS[state.swap]!
  if (pair.includes(square) && pair.includes(chosen)) {
    const last = state.swap === SWAPS.length - 1
    return {
      ...calm,
      placed: HOME,
      chosen: null,
      waits: !last,
      done: last,
      tone: 'good',
      say: last ? 'kids.setup.allFixed' : 'kids.setup.fixed',
    }
  }
  // Point at the piece of the two that stands where it belongs.
  const fine = state.placed[square] === HOME[square] ? square : chosen
  return {
    ...calm,
    chosen: null,
    wrong: [fine],
    tone: 'bad',
    say: `kids.setup.fine.${state.placed[fine]!}`,
  }
}

/** After a moment: the wrong pieces are back on the shelf, or the lynx has swapped two others. */
export function settle(state: Setup): Setup {
  if (!state.waits) return state
  if (state.round === 1) {
    const placed = { ...state.placed }
    for (const square of state.wrong) delete placed[square]
    return { ...state, placed, wrong: [], waits: false }
  }
  const swap = state.swap + 1
  return {
    ...state,
    swap,
    placed: swapped(swap),
    waits: false,
    tone: null,
    say: 'kids.setup.again',
  }
}
