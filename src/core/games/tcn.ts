import { Chess } from 'chess.js'

// Chess.com TCN (Two-Character Notation) alphabet: 0-63 map to squares a1..h8,
// 64..75 encode pawn promotions, and 76+ encode drops in variants (unsupported here).
const TCN_ALPHABET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++='
const FILES = 'abcdefgh'
const PROMO_PIECES = ['q', 'n', 'r', 'b'] as const

export type PromotionPiece = (typeof PROMO_PIECES)[number]

export interface DecodedTcnMove {
  from: string
  to: string
  promotion?: PromotionPiece
}

function indexToSquare(index: number): string {
  const file = index % 8
  const rank = Math.floor(index / 8) + 1
  return `${FILES[file]}${rank}`
}

/**
 * Decodes Chess.com's TCN move string into `{ from, to, promotion? }` objects.
 * Throws if the string contains invalid characters, odd length, or variant drop moves.
 */
export function decodeTcnMoves(tcn: string): DecodedTcnMove[] {
  const trimmed = tcn.trim()
  if (!trimmed) return []
  if (trimmed.length % 2 !== 0) {
    throw new Error('Invalid TCN length')
  }

  const moves: DecodedTcnMove[] = []
  for (let i = 0; i < trimmed.length; i += 2) {
    const a = TCN_ALPHABET.indexOf(trimmed[i]!)
    const b = TCN_ALPHABET.indexOf(trimmed[i + 1]!)
    if (a < 0 || b < 0) {
      throw new Error(`Invalid TCN character at index ${i}`)
    }
    // Variant drop moves use `a >= 64` or `b >= 76` (not standard chess).
    if (a >= 64 || b >= 76) {
      throw new Error('Variant drop moves are not supported')
    }

    const from = indexToSquare(a)
    if (b < 64) {
      moves.push({ from, to: indexToSquare(b) })
    } else {
      const offset = b - 64
      const promoPiece = PROMO_PIECES[Math.floor(offset / 3)]
      if (!promoPiece) {
        throw new Error(`Unsupported TCN promotion code at index ${i}`)
      }
      const fileDelta = (offset % 3) - 1
      const fromFile = a % 8
      const fromRank = Math.floor(a / 8)
      const toFile = fromFile + fileDelta
      const toRank = fromRank === 6 ? 7 : 0
      if (toFile < 0 || toFile > 7) {
        throw new Error(`Invalid TCN promotion target file at index ${i}`)
      }
      moves.push({
        from,
        to: `${FILES[toFile]}${toRank + 1}`,
        promotion: promoPiece,
      })
    }
  }
  return moves
}

/** Formats Chess.com tenths-of-seconds into PGN `{[%clk H:MM:SS.d]}` format. */
function formatTenthsClock(tenths: number): string {
  const safe = Math.max(0, tenths)
  const totalSeconds = safe / 10
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  const whole = Math.floor(s)
  const dec = Math.round((s - whole) * 10)
  const secStr =
    dec > 0 && dec < 10
      ? `${String(whole).padStart(2, '0')}.${dec}`
      : String(whole + (dec === 10 ? 1 : 0)).padStart(2, '0')
  return `${h}:${String(m).padStart(2, '0')}:${secStr}`
}

/**
 * Reconstructs a full standard-chess PGN string from Chess.com `pgnHeaders`, `tcn` moves,
 * and optional comma-separated `moveTimestamps` (in tenths of a second).
 */
export function buildPgnFromTcn(params: {
  tcn: string
  headers?: Record<string, string>
  timestamps?: string
}): string {
  const headers = params.headers ?? {}
  const decoded = decodeTcnMoves(params.tcn)
  const rawStamps = params.timestamps
    ? params.timestamps
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n))
    : []
  const hasClocks = rawStamps.length === decoded.length && decoded.length > 0

  const startFen = headers.FEN
  const chess = startFen ? new Chess(startFen) : new Chess()

  const tokens: string[] = []
  let needMoveNum = true

  for (let i = 0; i < decoded.length; i++) {
    const rawMove = decoded[i]!
    const turn = chess.turn()
    const fullMove = chess.moveNumber()
    // Chess.com TCN sometimes encodes castling as king-to-rook (e.g. e8->h8); normalize to e8->g8.
    let to = rawMove.to
    const piece = chess.get(rawMove.from as Parameters<Chess['get']>[0])
    if (piece?.type === 'k') {
      if (rawMove.from === 'e1' && to === 'h1') to = 'g1'
      else if (rawMove.from === 'e1' && to === 'a1') to = 'c1'
      else if (rawMove.from === 'e8' && to === 'h8') to = 'g8'
      else if (rawMove.from === 'e8' && to === 'a8') to = 'c8'
    }
    const played = chess.move({ ...rawMove, to })

    if (turn === 'w') {
      tokens.push(`${fullMove}. ${played.san}`)
      needMoveNum = false
    } else {
      if (needMoveNum || hasClocks) {
        tokens.push(`${fullMove}... ${played.san}`)
        needMoveNum = false
      } else {
        tokens.push(played.san)
      }
    }

    if (hasClocks) {
      tokens.push(`{[%clk ${formatTenthsClock(rawStamps[i]!)}]}`)
      if (turn === 'b') needMoveNum = true
    }
  }

  const resultTag = headers.Result ?? '*'
  tokens.push(resultTag)

  const headerLines = Object.entries(headers)
    .filter(([, v]) => typeof v === 'string' && v.trim() !== '')
    .map(([k, v]) => `[${k} "${v.replace(/"/g, '\\"')}"]`)

  return headerLines.length ? `${headerLines.join('\n')}\n\n${tokens.join(' ')}` : tokens.join(' ')
}
