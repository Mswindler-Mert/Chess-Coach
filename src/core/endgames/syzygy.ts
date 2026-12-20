import { Chess, validateFen } from 'chess.js'

export const SYZYGY_MAX_PIECES = 7
export const DEFAULT_SYZYGY_ENDPOINT = 'https://tablebase.lichess.ovh/standard'
export const SYZYGY_TOP_MOVES = 3

export type SyzygyCategory = 'win' | 'cursed-win' | 'draw' | 'blessed-loss' | 'loss'

export interface SyzygyMove {
  uci: string
  san: string
  /** Outcome category from the perspective of the side playing this move. */
  wdlCategory: SyzygyCategory
  /** Distance to zeroing (50-move reset) from the mover's perspective (`null` when unavailable). */
  dtz: number | null
  zeroing: boolean
}

export interface SyzygyResult {
  normalizedFen: string
  /** Outcome category for the side to move in `normalizedFen`. */
  category: SyzygyCategory
  dtz: number | null
  dtm: number | null
  checkmate: boolean
  stalemate: boolean
  insufficientMaterial: boolean
  /** Up to 3 optimal legal tablebase moves for the side to move. */
  moves: SyzygyMove[]
}

export interface SyzygyCacheAdapter {
  get: (
    normalizedFen: string,
  ) => Promise<SyzygyResult | null | undefined> | SyzygyResult | null | undefined
  set: (normalizedFen: string, result: SyzygyResult) => Promise<void> | void
}

export interface SyzygyQueryOptions {
  fetch?: typeof globalThis.fetch
  signal?: AbortSignal
  cache?: SyzygyCacheAdapter
  endpoint?: string
}

const PIECE_CHARS = new Set(['p', 'n', 'b', 'r', 'q', 'k', 'P', 'N', 'B', 'R', 'Q', 'K'])

/** Counts total pieces (both colours, including kings and pawns) on the board field of `fen`. */
export function countPiecesInFen(fen: string): number {
  const board = fen.trim().split(/\s+/)[0] ?? ''
  let count = 0
  for (let i = 0; i < board.length; i++) {
    if (PIECE_CHARS.has(board[i]!)) count++
  }
  return count
}

function expandFourFieldFen(fen: string): string {
  const parts = fen.trim().split(/\s+/)
  if (parts.length === 4) return `${parts.join(' ')} 0 1`
  if (parts.length === 5) return `${parts.join(' ')} 1`
  return parts.join(' ')
}

/** True when `fen` is a legal chess position with at most 7 total pieces on the board. */
export function isSyzygyEligible(fen: string): boolean {
  if (!fen || typeof fen !== 'string') return false
  const count = countPiecesInFen(fen)
  if (count < 2 || count > SYZYGY_MAX_PIECES) return false
  const candidate = expandFourFieldFen(fen)
  if (!validateFen(candidate).ok) return false
  try {
    const chess = new Chess(candidate)
    return Boolean(chess.fen())
  } catch {
    return false
  }
}

/**
 * Normalizes `fen` for Syzygy lookup and cache deduplication: canonicalizes board/turn/castling/ep
 * via `chess.js` and resets halfmove/fullmove counters to `0 1` in standard 6-field Lichess format.
 */
export function normalizeSyzygyFen(fen: string): string {
  const candidate = expandFourFieldFen(fen)
  try {
    const canonical = new Chess(candidate).fen()
    const parts = canonical.split(' ')
    return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]} 0 1`
  } catch {
    const parts = candidate.split(/\s+/)
    if (parts.length >= 4) {
      return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]} 0 1`
    }
    return fen.trim()
  }
}

function parseRawCategory(raw: unknown): SyzygyCategory | null {
  switch (raw) {
    case 'win':
    case 'maybe-win':
      return 'win'
    case 'cursed-win':
      return 'cursed-win'
    case 'draw':
      return 'draw'
    case 'blessed-loss':
      return 'blessed-loss'
    case 'loss':
    case 'maybe-loss':
      return 'loss'
    default:
      return null
  }
}

/**
 * Lichess tablebase `moves[i].category` reports the child position from the opponent's perspective
 * (e.g. a winning move for the side to move leaves the opponent in `'loss'`). Invert to the mover's
 * perspective so callers and UI badges show `'win'` for winning moves.
 */
export function invertSyzygyCategory(opponentCategory: SyzygyCategory): SyzygyCategory {
  switch (opponentCategory) {
    case 'loss':
      return 'win'
    case 'blessed-loss':
      return 'cursed-win'
    case 'draw':
      return 'draw'
    case 'cursed-win':
      return 'blessed-loss'
    case 'win':
      return 'loss'
  }
}

function parseNullableInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null
}

function invertSignedMetric(value: number | null): number | null {
  if (value === null) return null
  return value === 0 ? 0 : -value
}

function parseLegalMoves(normalizedFen: string, rawMoves: unknown): SyzygyMove[] {
  if (!Array.isArray(rawMoves) || rawMoves.length === 0) return []
  const parsed: SyzygyMove[] = []
  for (const item of rawMoves) {
    if (parsed.length >= SYZYGY_TOP_MOVES) break
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const rawUci = typeof rec.uci === 'string' ? rec.uci.trim().toLowerCase() : ''
    if (rawUci.length < 4 || rawUci.length > 5) continue
    const oppCategory = parseRawCategory(rec.category)
    if (!oppCategory) continue

    try {
      const chess = new Chess(normalizedFen)
      const move = chess.move({
        from: rawUci.slice(0, 2),
        to: rawUci.slice(2, 4),
        promotion: rawUci.length === 5 ? rawUci.slice(4, 5) : undefined,
      })
      const rawDtz = parseNullableInt(rec.dtz)
      parsed.push({
        uci: move.lan,
        san: typeof rec.san === 'string' && rec.san.trim() ? rec.san.trim() : move.san,
        wdlCategory: invertSyzygyCategory(oppCategory),
        dtz: invertSignedMetric(rawDtz),
        zeroing: Boolean(rec.zeroing),
      })
    } catch {
      continue
    }
  }
  return parsed
}

/**
 * Queries the Lichess 7-piece Syzygy tablebase endpoint (`tablebase.lichess.ovh/standard`).
 * Returns `null` when ineligible (`> 7` pieces or invalid FEN) or when offline / network fails.
 */
export async function querySyzygyTablebase(
  fen: string,
  options?: SyzygyQueryOptions,
): Promise<SyzygyResult | null> {
  if (!isSyzygyEligible(fen)) return null
  if (options?.signal?.aborted) return null

  const normalizedFen = normalizeSyzygyFen(fen)

  if (options?.cache) {
    try {
      const cached = await options.cache.get(normalizedFen)
      if (cached) return cached
    } catch {
      // Ignore cache read failure and fall back to network.
    }
  }

  const fetchImpl = options?.fetch ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') return null

  const endpoint = options?.endpoint ?? DEFAULT_SYZYGY_ENDPOINT
  const url = `${endpoint}?fen=${encodeURIComponent(normalizedFen)}`

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    })
    if (!response.ok) return null

    const payload = (await response.json()) as unknown
    if (!payload || typeof payload !== 'object') return null
    const data = payload as Record<string, unknown>
    const category = parseRawCategory(data.category)
    if (!category) return null

    const result: SyzygyResult = {
      normalizedFen,
      category,
      dtz: parseNullableInt(data.dtz),
      dtm: parseNullableInt(data.dtm),
      checkmate: Boolean(data.checkmate),
      stalemate: Boolean(data.stalemate),
      insufficientMaterial: Boolean(data.insufficient_material),
      moves: parseLegalMoves(normalizedFen, data.moves),
    }

    if (options?.cache) {
      try {
        await options.cache.set(normalizedFen, result)
      } catch {
        // Ignore storage errors (e.g. quota or closed IndexedDB).
      }
    }

    return result
  } catch {
    return null
  }
}
