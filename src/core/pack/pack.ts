import { Chess } from 'chess.js'
import {
  PACK_BAND_STEP,
  PACK_MAX_BAND,
  PACK_MAX_RATING,
  PACK_MIN_BAND,
  PACK_THEMES,
  packProgressId,
  THEME_INDEX,
  type PackIndex,
  type PackPuzzle,
  type PackRow,
  type PackTheme,
} from './types'

const ID_PATTERN = /^[A-Za-z0-9_-]{1,20}$/
const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/

const MATE_IN_MOVES: ReadonlyMap<number, number> = new Map([
  [THEME_INDEX.get('mateIn1')!, 2],
  [THEME_INDEX.get('mateIn2')!, 4],
  [THEME_INDEX.get('mateIn3')!, 6],
])

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isValidBand = (band: unknown): band is number =>
  typeof band === 'number' &&
  Number.isInteger(band) &&
  band >= PACK_MIN_BAND &&
  band <= PACK_MAX_BAND &&
  (band - PACK_MIN_BAND) % PACK_BAND_STEP === 0

const isValidFenShape = (fen: unknown): fen is string => {
  if (typeof fen !== 'string' || fen.length === 0 || fen.length > 120 || fen.trim() !== fen) {
    return false
  }
  const parts = fen.split(' ')
  return parts.length === 6 && (parts[1] === 'w' || parts[1] === 'b')
}

export const isValidUci = (uci: string): boolean => UCI_PATTERN.test(uci)

/** Plays a single UCI move on `chess`, checking that promotion matches strictly. */
export function applyUci(chess: Chess, uci: string): boolean {
  if (!UCI_PATTERN.test(uci)) return false
  try {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length === 5 ? uci[4] : undefined,
    })
    return move.lan === uci
  } catch {
    return false
  }
}

/** Validates one `PackRow` and returns a fresh copy, or throws on any schema error. */
function parseRow(input: unknown, index: number, expectedBand?: number): PackRow {
  const at = `row[${index}]`
  if (!Array.isArray(input) || input.length !== 5) {
    throw new Error(`${at}: must be a 5-item tuple`)
  }
  const [id, fen, moves, rating, themes] = input as unknown[]
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new Error(`${at}: invalid puzzle id`)
  }
  if (!isValidFenShape(fen)) {
    throw new Error(`${at}: invalid FEN`)
  }
  if (typeof moves !== 'string' || moves.length === 0 || moves.trim() !== moves) {
    throw new Error(`${at}: invalid moves string`)
  }
  const tokens = moves.split(' ')
  if (
    tokens.length < 2 ||
    tokens.length > 10 ||
    tokens.length % 2 !== 0 ||
    !tokens.every(isValidUci)
  ) {
    throw new Error(`${at}: moves must be 2–10 even UCI tokens`)
  }
  if (
    typeof rating !== 'number' ||
    !Number.isInteger(rating) ||
    rating < PACK_MIN_BAND ||
    rating > PACK_MAX_RATING
  ) {
    throw new Error(`${at}: rating out of range`)
  }
  if (
    expectedBand !== undefined &&
    (rating < expectedBand || rating >= expectedBand + PACK_BAND_STEP)
  ) {
    throw new Error(`${at}: rating ${rating} outside band ${expectedBand}`)
  }
  if (!Array.isArray(themes) || themes.length === 0 || themes.length > PACK_THEMES.length) {
    throw new Error(`${at}: themes must be a non-empty array`)
  }
  const seenThemes = new Set<number>()
  const cleanThemes: number[] = []
  for (const theme of themes) {
    if (
      typeof theme !== 'number' ||
      !Number.isInteger(theme) ||
      theme < 0 ||
      theme >= PACK_THEMES.length ||
      seenThemes.has(theme)
    ) {
      throw new Error(`${at}: invalid or duplicate theme index`)
    }
    seenThemes.add(theme)
    cleanThemes.push(theme)
  }
  return [id, fen, moves, rating, cleanThemes]
}

/** Strictly validates a band file payload; throws on any damaged row. */
export function readBand(input: unknown, expectedBand?: number): PackRow[] {
  if (!Array.isArray(input)) throw new Error('pack band must be an array')
  return input.map((row, index) => parseRow(row, index, expectedBand))
}

/** Strictly validates `public/puzzles/index.json`; throws on any damaged field. */
export function readIndex(input: unknown): PackIndex {
  if (!isObject(input)) throw new Error('pack index must be an object')
  const { source, license, generatedAt, bands } = input
  if (typeof source !== 'string' || source.trim() === '') {
    throw new Error('pack index: invalid source')
  }
  if (typeof license !== 'string' || license.trim() === '') {
    throw new Error('pack index: invalid license')
  }
  if (typeof generatedAt !== 'string' || generatedAt.trim() === '') {
    throw new Error('pack index: invalid generatedAt')
  }
  if (!Array.isArray(bands)) {
    throw new Error('pack index: bands must be an array')
  }
  const seen = new Set<number>()
  const cleanBands: { band: number; count: number }[] = []
  for (let i = 0; i < bands.length; i++) {
    const entry = bands[i]
    if (!isObject(entry)) throw new Error(`pack index: bands[${i}] must be an object`)
    const { band, count } = entry
    if (!isValidBand(band) || seen.has(band)) {
      throw new Error(`pack index: bands[${i}] has invalid or duplicate band`)
    }
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      throw new Error(`pack index: bands[${i}] has invalid count`)
    }
    seen.add(band)
    cleanBands.push({ band, count })
  }
  return { source, license, generatedAt, bands: cleanBands }
}

/** Converts a compact `PackRow` into a playable `PackPuzzle` by applying the opponent's first move. */
export function toPuzzle(row: PackRow): PackPuzzle {
  const [lichessId, fenBefore, movesStr, rating, themeIds] = row
  const tokens = movesStr.split(' ')
  const opponentMove = tokens[0]
  if (!opponentMove || tokens.length < 2 || tokens.length % 2 !== 0) {
    throw new Error(`pack puzzle ${lichessId}: invalid move sequence`)
  }
  let chess: Chess
  try {
    chess = new Chess(fenBefore)
  } catch {
    throw new Error(`pack puzzle ${lichessId}: invalid FEN`)
  }
  if (!applyUci(chess, opponentMove)) {
    throw new Error(`pack puzzle ${lichessId}: illegal opponent move ${opponentMove}`)
  }
  const themes: PackTheme[] = themeIds.map((idx) => {
    const theme = PACK_THEMES[idx]
    if (!theme) throw new Error(`pack puzzle ${lichessId}: unknown theme index ${idx}`)
    return theme
  })
  return {
    id: packProgressId(lichessId),
    lichessId,
    fen: chess.fen(),
    fenBefore,
    opponentMove,
    solution: tokens.slice(1),
    color: chess.turn() === 'w' ? 'white' : 'black',
    rating,
    themes,
  }
}

/** Verifies with chess.js that every move is legal and any `mateInN` tag ends in checkmate. */
export function verifyPackRow(row: PackRow): boolean {
  const [, fenBefore, movesStr, , themeIds] = row
  const moves = movesStr.split(' ')
  if (moves.length < 2 || moves.length > 10 || moves.length % 2 !== 0) return false
  let chess: Chess
  try {
    chess = new Chess(fenBefore)
  } catch {
    return false
  }
  for (const uci of moves) {
    if (!applyUci(chess, uci)) return false
  }
  for (const themeIdx of themeIds) {
    const expectedLen = MATE_IN_MOVES.get(themeIdx)
    if (expectedLen !== undefined) {
      if (moves.length !== expectedLen || !chess.isCheckmate()) return false
    }
  }
  return true
}

/** Distance from `rating` to a band's rating interval `[band, band + 99]`. */
function bandDistance(band: number, rating: number): number {
  const high = band + PACK_BAND_STEP - 1
  if (rating < band) return band - rating
  if (rating > high) return rating - high
  return 0
}

/** Orders non-empty bands from closest to `rating` outward. */
export function orderBandsByRating(
  bands: readonly { band: number; count: number }[],
  rating: number,
): number[] {
  return bands
    .filter((entry) => entry.count > 0)
    .map((entry) => entry.band)
    .sort(
      (a, b) =>
        bandDistance(a, rating) - bandDistance(b, rating) ||
        Math.abs(a + PACK_BAND_STEP / 2 - rating) - Math.abs(b + PACK_BAND_STEP / 2 - rating) ||
        a - b,
    )
}

const NEAR_RATING_WINDOW = 50
const MIN_RANDOM_POOL = 20

/**
 * Picks a random unseen, non-excluded row matching `theme` from a band, preferring puzzles
 * close to `rating` while keeping enough variety so repeated runs do not follow the same order.
 */
export function pickUnseenRow(
  rows: readonly PackRow[],
  options: {
    rating: number
    theme: PackTheme | null
    seen: ReadonlySet<string>
    exclude: ReadonlySet<string>
    random?: () => number
  },
): PackRow | null {
  const themeIdx = options.theme ? (THEME_INDEX.get(options.theme) ?? -1) : null
  if (themeIdx === -1) return null

  const matching = rows.filter((row) => {
    const id = packProgressId(row[0])
    if (options.seen.has(id) || options.exclude.has(id)) return false
    return themeIdx === null || row[4].includes(themeIdx)
  })
  if (matching.length === 0) return null

  const byDist = matching
    .slice()
    .sort((a, b) => Math.abs(a[3] - options.rating) - Math.abs(b[3] - options.rating))
  const minDist = Math.abs(byDist[0]![3] - options.rating)
  const near = byDist.filter(
    (row) => Math.abs(row[3] - options.rating) <= minDist + NEAR_RATING_WINDOW,
  )
  const pool =
    near.length >= MIN_RANDOM_POOL
      ? near
      : byDist.slice(0, Math.min(byDist.length, MIN_RANDOM_POOL))

  const r = options.random ? options.random() : Math.random()
  const clamped = Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.999999999999) : 0
  return pool[Math.floor(clamped * pool.length)] ?? null
}
