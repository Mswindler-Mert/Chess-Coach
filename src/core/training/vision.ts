export const VISION_MODES = ['color', 'find', 'moves'] as const
export type VisionMode = (typeof VISION_MODES)[number]

/** Duration of one vision drill round in seconds. */
export const VISION_ROUND_SECONDS = 60

export type SquareShade = 'light' | 'dark'
export type VisionPiece = 'n' | 'b' | 'r' | 'q' | 'k'

/** Pieces used by default in the 60-second movement drill (queen excluded to avoid 27-tap rounds). */
export const DEFAULT_VISION_PIECES: readonly VisionPiece[] = ['n', 'b', 'r', 'k']

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const RANKS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export const ALL_SQUARES: readonly string[] = FILES.flatMap((file) =>
  RANKS.map((rank) => `${file}${rank}`),
)

const KNIGHT_STEPS: readonly [number, number][] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
]

const KING_STEPS: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
]

const DIAGONAL_RAYS: readonly [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

const STRAIGHT_RAYS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

/** Deterministic PRNG (Mulberry32) returning floats in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function parseCoords(square: string): [number, number] | null {
  if (square.length !== 2) return null
  const file = square.charCodeAt(0) - 97
  const rank = square.charCodeAt(1) - 49
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null
  return [file, rank]
}

function toSquare(file: number, rank: number): string {
  return `${String.fromCharCode(97 + file)}${rank + 1}`
}

/** Whether a chessboard square (`a1`–`h8`) is light or dark (`a1` is dark, `e4` is light). */
export function squareColor(square: string): SquareShade {
  const coords = parseCoords(square)
  if (!coords) throw new Error(`Invalid square: ${square}`)
  const [file, rank] = coords
  return (file + rank) % 2 === 1 ? 'light' : 'dark'
}

/** All squares reachable by `piece` from `square` on an otherwise empty 8×8 board, sorted. */
export function pieceTargets(piece: VisionPiece, square: string): string[] {
  const coords = parseCoords(square)
  if (!coords) return []
  const [file, rank] = coords
  const targets: string[] = []

  if (piece === 'n' || piece === 'k') {
    const steps = piece === 'n' ? KNIGHT_STEPS : KING_STEPS
    for (const [df, dr] of steps) {
      const f = file + df
      const r = rank + dr
      if (f >= 0 && f < 8 && r >= 0 && r < 8) targets.push(toSquare(f, r))
    }
    return targets.sort()
  }

  const rays =
    piece === 'b'
      ? DIAGONAL_RAYS
      : piece === 'r'
        ? STRAIGHT_RAYS
        : [...DIAGONAL_RAYS, ...STRAIGHT_RAYS]
  for (const [df, dr] of rays) {
    for (let f = file + df, r = rank + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
      targets.push(toSquare(f, r))
    }
  }
  return targets.sort()
}

function pickFrom<T>(items: readonly T[], rng: () => number): T {
  const index = Math.min(items.length - 1, Math.floor(rng() * items.length))
  return items[index] as T
}

function pickSquare(rng: () => number, prevSquare?: string): string {
  const pool = prevSquare ? ALL_SQUARES.filter((s) => s !== prevSquare) : ALL_SQUARES
  return pickFrom(pool, rng)
}

export interface ColorQuestion {
  mode: 'color'
  square: string
  answer: SquareShade
}

export interface FindQuestion {
  mode: 'find'
  square: string
}

export interface MovesQuestion {
  mode: 'moves'
  piece: VisionPiece
  square: string
  targets: string[]
}

export function nextColorQuestion(
  rng: () => number = Math.random,
  prevSquare?: string,
): ColorQuestion {
  const square = pickSquare(rng, prevSquare)
  return { mode: 'color', square, answer: squareColor(square) }
}

export function nextFindQuestion(
  rng: () => number = Math.random,
  prevSquare?: string,
): FindQuestion {
  return { mode: 'find', square: pickSquare(rng, prevSquare) }
}

export function nextMovesQuestion(
  rng: () => number = Math.random,
  prevSquare?: string,
  pieces: readonly VisionPiece[] = DEFAULT_VISION_PIECES,
): MovesQuestion {
  const pool = pieces.length > 0 ? pieces : DEFAULT_VISION_PIECES
  const piece = pickFrom(pool, rng)
  const square = pickSquare(rng, prevSquare)
  return { mode: 'moves', piece, square, targets: pieceTargets(piece, square) }
}

export function checkColorAnswer(question: ColorQuestion, pick: SquareShade): boolean {
  return question.answer === pick
}

export function checkFindAnswer(question: FindQuestion, pickedSquare: string): boolean {
  return question.square === pickedSquare
}

export interface VisionMovesCheck {
  correct: boolean
  found: string[]
  missed: string[]
  wrong: string[]
}

/** Correct when every legal target square is selected and no extra squares are selected. */
export function checkMovesAnswer(
  question: MovesQuestion,
  selected: readonly string[],
): VisionMovesCheck {
  const picked = new Set(selected)
  const wanted = new Set(question.targets)
  const found = question.targets.filter((sq) => picked.has(sq))
  const missed = question.targets.filter((sq) => !picked.has(sq))
  const wrong = [...picked].filter((sq) => !wanted.has(sq)).sort()
  return { correct: missed.length === 0 && wrong.length === 0, found, missed, wrong }
}

export interface VisionScoreState {
  score: number
  attempts: number
  streak: number
  bestStreak: number
}

export function initialVisionScore(): VisionScoreState {
  return { score: 0, attempts: 0, streak: 0, bestStreak: 0 }
}

export function recordVisionAnswer(state: VisionScoreState, correct: boolean): VisionScoreState {
  const streak = correct ? state.streak + 1 : 0
  return {
    score: state.score + (correct ? 1 : 0),
    attempts: state.attempts + 1,
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
  }
}

export function resolveVisionBest(
  previousBest: number,
  score: number,
): { best: number; isNewBest: boolean } {
  const cleanPrev = Math.max(0, previousBest)
  if (score > cleanPrev) return { best: score, isNewBest: true }
  return { best: cleanPrev, isNewBest: false }
}
