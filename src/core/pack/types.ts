export const PACK_THEMES = [
  'mateIn1',
  'mateIn2',
  'mateIn3',
  'fork',
  'pin',
  'skewer',
  'discoveredAttack',
  'hangingPiece',
  'deflection',
  'attraction',
  'backRankMate',
  'sacrifice',
  'trappedPiece',
  'promotion',
  'endgame',
  'opening',
] as const

export type PackTheme = (typeof PACK_THEMES)[number]

/** One row in a band file: Lichess id, FEN before the opponent's move, UCI moves (space separated, opponent first), rating, theme numbers. */
export type PackRow = [id: string, fen: string, moves: string, rating: number, themes: number[]]

export interface PackIndex {
  source: string
  license: string
  generatedAt: string
  bands: { band: number; count: number }[]
}

export interface PackPuzzle {
  id: string /* 'pack:<lichessId>' */
  lichessId: string
  fen: string /* position to solve */
  fenBefore: string
  opponentMove: string /* uci */
  solution: string[] /* uci: user, opponent, user, ... */
  color: 'white' | 'black'
  rating: number
  themes: PackTheme[]
}

export const PACK_PROGRESS_PREFIX = 'pack:'

export const packProgressId = (lichessId: string): string => `${PACK_PROGRESS_PREFIX}${lichessId}`

export const PACK_MIN_BAND = 600
export const PACK_MAX_BAND = 2400
export const PACK_BAND_STEP = 100
export const PACK_MAX_RATING = PACK_MAX_BAND + PACK_BAND_STEP - 1

export const PACK_SOURCE = 'https://database.lichess.org/#puzzles'
export const PACK_LICENSE = 'CC0-1.0'

export const THEME_INDEX: ReadonlyMap<string, number> = new Map(
  PACK_THEMES.map((theme, index) => [theme, index]),
)

/** Rating band floor (600, 700, …, 2400) for a puzzle rating. */
export function bandOf(rating: number): number {
  return Math.floor(rating / PACK_BAND_STEP) * PACK_BAND_STEP
}
