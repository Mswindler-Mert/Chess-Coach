import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { Color } from '../games/model'

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 1000 }

/** Pieces worth at least this count as "hanging" (pawns are left out on purpose). */
export const MIN_HANGING_VALUE = 3

const letter = (color: Color) => (color === 'white' ? 'w' : 'b')

/** `fen` with `color` to move and no en-passant square, so we can try its captures. */
function withTurn(fen: string, color: Color): string {
  const parts = fen.split(' ')
  parts[1] = letter(color)
  parts[3] = '-'
  return parts.join(' ')
}

/**
 * Cheapest legal capture onto `square` for the side to move in `chess` (with en-passant cleared).
 * Uses `chess.attackers` sorted stably by piece value so legal moves are only generated for
 * actual attacking squares, stopping at the first legal capture.
 */
function findCheapestCapture(chess: Chess, square: Square): Move | null {
  const attackers = chess.attackers(square, chess.turn())
  if (attackers.length === 0) return null
  if (attackers.length > 1) {
    attackers.sort(
      (a, b) => (VALUES[chess.get(a)?.type ?? ''] ?? 0) - (VALUES[chess.get(b)?.type ?? ''] ?? 0),
    )
  }
  for (const from of attackers) {
    const moves = chess.moves({ square: from, verbose: true })
    let fallback: Move | null = null
    for (const m of moves) {
      if (m.to === square && (m.isCapture() || m.isEnPassant())) {
        if (!m.promotion || m.promotion === 'q') return m
        if (!fallback) fallback = m
      }
    }
    if (fallback) return fallback
  }
  return null
}

interface ExchangeResult {
  gain: number
  firstFrom: string | null
  firstPiece: PieceSymbol | null
  targetPiece: PieceSymbol | null
}

const NO_EXCHANGE: ExchangeResult = {
  gain: 0,
  firstFrom: null,
  firstPiece: null,
  targetPiece: null,
}

function evaluateExchange(
  turnFen: string,
  square: string,
  attacker: Color,
  skipValidation = false,
): ExchangeResult {
  let chess: Chess
  try {
    chess = new Chess(turnFen, { skipValidation })
  } catch {
    return NO_EXCHANGE
  }
  const targetSq = square as Square
  const target = chess.get(targetSq)
  if (!target || target.color === letter(attacker)) return NO_EXCHANGE

  // gains[i] = value of the piece captured by the i-th capture of the sequence.
  const gains: number[] = []
  let onSquare = VALUES[target.type] ?? 0
  let firstFrom: string | null = null
  let firstPiece: PieceSymbol | null = null

  for (let i = 0; i < 32; i++) {
    const cheapest = findCheapestCapture(chess, targetSq)
    if (!cheapest) break
    if (i === 0) {
      firstFrom = cheapest.from
      firstPiece = cheapest.piece
    }
    gains.push(onSquare)
    onSquare = VALUES[cheapest.piece] ?? 0
    try {
      chess.move(cheapest)
    } catch {
      break
    }
    // A king capture ends the sequence: the king may not be recaptured.
    if (cheapest.piece === 'k' || cheapest.captured === 'k') break
  }
  if (gains.length === 0) return NO_EXCHANGE
  // Each side may stop instead of recapturing: best(i) = max(0, gains[i] − best(i + 1)).
  let best = 0
  for (let i = gains.length - 1; i >= 1; i--) best = Math.max(0, (gains[i] as number) - best)
  const gain = Math.max(0, (gains[0] as number) - best)
  return { gain, firstFrom, firstPiece, targetPiece: target.type }
}

/**
 * Static exchange on `square`: the material `attacker` wins by starting a capture sequence there,
 * each side always recapturing with its least valuable piece and free to stop when that pays.
 * Captures are real legal moves, so pins and pieces lined up behind each other are handled.
 * Returns 0 when there is nothing to capture or capturing loses material.
 */
export function staticExchange(fen: string, square: string, attacker: Color): number {
  return evaluateExchange(withTurn(fen, attacker), square, attacker).gain
}

/**
 * Pieces of `color` (minor pieces and up, never the king) the other side could win material
 * against right now by capturing them. Sorted by value, then square.
 */
export function hangingPieces(fen: string, color: Color): string[] {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return []
  }
  const enemy: Color = color === 'white' ? 'black' : 'white'
  const colorLetter = letter(color)
  const enemyLetter = letter(enemy)
  let enemyTurnFen: string | null = null
  const found: { square: string; value: number }[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== colorLetter || cell.type === 'k') continue
      const value = VALUES[cell.type] ?? 0
      if (value < MIN_HANGING_VALUE) continue
      // Skip pieces with no enemy attackers: legal captures are a subset of pseudo-legal attacks.
      if (!chess.isAttacked(cell.square, enemyLetter)) continue
      enemyTurnFen ??= withTurn(fen, enemy)
      if (evaluateExchange(enemyTurnFen, cell.square, enemy, true).gain > 0) {
        found.push({ square: cell.square, value })
      }
    }
  }
  return found
    .sort((a, b) => b.value - a.value || a.square.localeCompare(b.square))
    .map((f) => f.square)
}

export interface ThreatCapture {
  from: string
  to: string
  attackerPiece: PieceSymbol
  targetPiece: PieceSymbol
  /** Net material points the attacker wins in static exchange. */
  gain: number
}

/**
 * Finds the cheapest legal capture by `attacker` onto `square` when `staticExchange` is positive.
 * Used to draw an explicit red threat arrow and explain who can take a hanging piece.
 */
export function cheapestCapturer(
  fen: string,
  square: string,
  attacker: Color,
): ThreatCapture | null {
  const result = evaluateExchange(withTurn(fen, attacker), square, attacker)
  if (result.gain <= 0 || !result.firstFrom || !result.firstPiece || !result.targetPiece) {
    return null
  }
  return {
    from: result.firstFrom,
    to: square,
    attackerPiece: result.firstPiece,
    targetPiece: result.targetPiece,
    gain: result.gain,
  }
}
