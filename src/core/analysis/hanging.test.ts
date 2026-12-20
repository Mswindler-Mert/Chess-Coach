import { Chess, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { fixtureGames } from '../../../tests/helpers'
import type { Color } from '../games/model'
import { buildReplay, fenAt } from '../games/replay'
import {
  cheapestCapturer,
  hangingPieces,
  MIN_HANGING_VALUE,
  staticExchange,
  type ThreatCapture,
} from './hanging'

const REF_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 1000 }
const refLetter = (color: Color) => (color === 'white' ? 'w' : 'b')

function refWithTurn(fen: string, color: Color): string {
  const parts = fen.split(' ')
  parts[1] = refLetter(color)
  parts[3] = '-'
  return parts.join(' ')
}

/** Reference full-board-moves implementation used to verify 100% parity. */
function refStaticExchange(fen: string, square: string, attacker: Color): number {
  let chess: Chess
  try {
    chess = new Chess(refWithTurn(fen, attacker))
  } catch {
    return 0
  }
  const target = chess.get(square as Square)
  if (!target || target.color === refLetter(attacker)) return 0
  const gains: number[] = []
  let onSquare = REF_VALUES[target.type] ?? 0
  for (let i = 0; i < 32; i++) {
    const captures = chess
      .moves({ verbose: true })
      .filter((m) => m.to === square && (m.isCapture() || m.isEnPassant()))
    if (captures.length === 0) break
    const cheapest = captures.reduce((a, b) =>
      (REF_VALUES[a.piece] ?? 0) <= (REF_VALUES[b.piece] ?? 0) ? a : b,
    )
    gains.push(onSquare)
    onSquare = REF_VALUES[cheapest.piece] ?? 0
    try {
      chess.move(cheapest)
    } catch {
      break
    }
    if (cheapest.piece === 'k') break
  }
  if (gains.length === 0) return 0
  let best = 0
  for (let i = gains.length - 1; i >= 1; i--) best = Math.max(0, (gains[i] as number) - best)
  return Math.max(0, (gains[0] as number) - best)
}

function refHangingPieces(fen: string, color: Color): string[] {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return []
  }
  const enemy: Color = color === 'white' ? 'black' : 'white'
  const colorLetter = refLetter(color)
  const enemyLetter = refLetter(enemy)
  const found: { square: string; value: number }[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== colorLetter || cell.type === 'k') continue
      const value = REF_VALUES[cell.type] ?? 0
      if (value < MIN_HANGING_VALUE) continue
      if (!chess.isAttacked(cell.square, enemyLetter)) continue
      if (refStaticExchange(fen, cell.square, enemy) > 0) found.push({ square: cell.square, value })
    }
  }
  return found
    .sort((a, b) => b.value - a.value || a.square.localeCompare(b.square))
    .map((f) => f.square)
}

function refCheapestCapturer(fen: string, square: string, attacker: Color): ThreatCapture | null {
  const gain = refStaticExchange(fen, square, attacker)
  if (gain <= 0) return null
  let chess: Chess
  try {
    chess = new Chess(refWithTurn(fen, attacker))
  } catch {
    return null
  }
  const target = chess.get(square as Square)
  if (!target || target.color === refLetter(attacker)) return null
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.to === square && (m.isCapture() || m.isEnPassant()))
  if (captures.length === 0) return null
  const cheapest = captures.reduce((a, b) =>
    (REF_VALUES[a.piece] ?? 0) <= (REF_VALUES[b.piece] ?? 0) ? a : b,
  )
  return {
    from: cheapest.from,
    to: square,
    attackerPiece: cheapest.piece,
    targetPiece: target.type,
    gain,
  }
}

describe('staticExchange', () => {
  it('wins an undefended piece outright', () => {
    // White knight e4, attacked by the d5 pawn, nothing defends it.
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4N3/8/PPPPPPPP/R1BQKB1R b KQkq - 0 2'
    expect(staticExchange(fen, 'e4', 'black')).toBe(3)
  })

  it('counts the recapture: a defended knight taken by a pawn still loses 2', () => {
    // Same, with d3 defending: dxe4 dxe4 → Black wins knight for pawn.
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4N3/3P4/PPP1PPPP/R1BQKB1R b KQkq - 0 2'
    expect(staticExchange(fen, 'e4', 'black')).toBe(2)
  })

  it('does not take a defended piece with a more valuable one', () => {
    // Black queen d5 could take the e4 knight, but the d3 pawn recaptures.
    const fen = '4k3/8/8/3q4/4N3/3P4/8/4K3 b - - 0 1'
    expect(staticExchange(fen, 'e4', 'black')).toBe(0)
  })

  it('sees pieces lined up behind each other', () => {
    // The rook on e1 defends the e4 knight through nothing; the black rooks are doubled.
    // Rxe4 Rxe4 Rxe4: Black wins knight + rook for one rook.
    const fen = '4r1k1/4r3/8/8/4N3/8/8/4R1K1 b - - 0 1'
    expect(staticExchange(fen, 'e4', 'black')).toBe(3)
  })

  it('respects pins', () => {
    // The d7 knight attacks e5 but is pinned to the e8 king by the b5 bishop.
    const fen = '4k3/3n4/8/1B2N3/8/8/8/4K3 b - - 0 1'
    expect(staticExchange(fen, 'e5', 'black')).toBe(0)
    // Without the bishop the knight takes for free.
    expect(staticExchange('4k3/3n4/8/4N3/8/8/8/4K3 b - - 0 1', 'e5', 'black')).toBe(3)
  })

  it('returns 0 for empty squares and own pieces', () => {
    const fen = '4k3/8/8/8/4N3/8/8/4K3 b - - 0 1'
    expect(staticExchange(fen, 'e5', 'black')).toBe(0)
    expect(staticExchange(fen, 'e4', 'white')).toBe(0)
  })
})

describe('hangingPieces', () => {
  it('lists pieces that lose material, most valuable first', () => {
    // White: rook a5 and knight e4 both attacked by black pawns (b6, d5); bishop c1 safe.
    const fen = '4k3/8/1p6/R2p4/4N3/8/8/2B1K3 w - - 0 1'
    expect(hangingPieces(fen, 'white')).toEqual(['a5', 'e4'])
    expect(hangingPieces(fen, 'black')).toEqual([])
  })

  it('ignores pawns and the king', () => {
    const fen = '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'
    expect(hangingPieces(fen, 'white')).toEqual([])
  })

  it('does not report a piece whose capture is answered by an equal recapture', () => {
    // Knight e4 defended by the d3 pawn, attacked only by a knight: Nxe4 dxe4 is an even trade.
    const fen = '4k3/8/5n2/8/4N3/3P4/8/4K3 w - - 0 1'
    expect(hangingPieces(fen, 'white')).toEqual([])
  })
})

describe('cheapestCapturer', () => {
  it('identifies the cheapest piece that wins material on a square', () => {
    // Black queen d8 and pawn c6 could take white bishop on d5; cheapest is pawn c6.
    const fen = '3qk3/8/2p5/3B4/8/8/8/4K3 w - - 0 1'
    expect(cheapestCapturer(fen, 'd5', 'black')).toEqual({
      from: 'c6',
      to: 'd5',
      attackerPiece: 'p',
      targetPiece: 'b',
      gain: 3,
    })
  })

  it('returns null when capturing does not win material', () => {
    const fen = '4k3/8/8/3q4/4N3/3P4/8/4K3 b - - 0 1'
    expect(cheapestCapturer(fen, 'e4', 'black')).toBeNull()
  })
})

describe('hanging parity against full-board reference', () => {
  const TRICKY_FENS = [
    // Pinned cheapest attacker (pawn on d7 pinned diagonally, knight f6 must capture e5 instead)
    '4k3/3p4/1B3n2/4R3/8/8/8/4K3 b - - 0 1',
    // Pinned slider that CAN legally capture along its pin ray
    '4k3/4r3/8/8/4R3/8/8/4K3 b - - 0 1',
    // Triple rook/queen battery vs double rook defense
    '4q1k1/4r3/4r3/8/4N3/8/4R3/4R1K1 b - - 0 1',
    // Diagonal bishop + queen battery
    '6k1/1q6/2b5/8/4N3/5P2/8/6K1 b - - 0 1',
    // White pawn promotion capture on rank 8 with and without recapture
    'r3r1k1/3P4/8/8/8/8/8/4K3 w - - 0 1',
    '4r1k1/3P4/8/8/8/8/8/4K3 w - - 0 1',
    // Black pawn promotion capture on rank 1 with recapture
    '4k3/8/8/8/8/8/3p4/R3R1K1 b - - 0 1',
    // King captures undefended piece vs defended piece
    '8/8/8/3k4/4N3/8/8/4K3 b - - 0 1',
    '8/8/8/3k4/4N3/3P4/8/4K3 b - - 0 1',
    // King is in check, so capturing an unrelated hanging piece is illegal
    '4k3/8/5n2/8/4R2B/8/8/4K3 b - - 0 1',
    // Multiple equal-value attackers (two knights + bishop, and two pawns) to verify tie-breaking
    '4k3/8/2n2b2/2p1p1n1/3R4/8/8/4K3 b - - 0 1',
    // En-passant square set in FEN
    'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
  ]

  function assertPositionParity(fen: string): void {
    for (const color of ['white', 'black'] as const) {
      expect(hangingPieces(fen, color)).toEqual(refHangingPieces(fen, color))
    }
    const chess = new Chess(fen)
    for (const row of chess.board()) {
      for (const cell of row) {
        if (!cell || cell.type === 'k') continue
        const enemyLetter = cell.color === 'w' ? 'b' : 'w'
        if (!chess.isAttacked(cell.square, enemyLetter)) continue
        const attacker: Color = cell.color === 'w' ? 'black' : 'white'
        expect(staticExchange(fen, cell.square, attacker)).toBe(
          refStaticExchange(fen, cell.square, attacker),
        )
        expect(cheapestCapturer(fen, cell.square, attacker)).toEqual(
          refCheapestCapturer(fen, cell.square, attacker),
        )
      }
    }
  }

  it('matches 100% on pins, x-ray batteries, promotion captures, king captures, and tie-breaks', () => {
    for (const fen of TRICKY_FENS) {
      assertPositionParity(fen)
    }
    expect(TRICKY_FENS.length).toBeGreaterThan(10)
  })

  it('matches 100% across positions of real fixture PGN games', () => {
    let checkedPositions = 0
    for (const raw of fixtureGames) {
      if (raw.rules !== 'chess') continue
      const replay = buildReplay(raw.pgn)
      // Sample every 6th ply across every fixture game so the slow reference stays well under 5s.
      for (let ply = 0; ply <= replay.moves.length; ply += 6) {
        assertPositionParity(fenAt(replay, ply))
        checkedPositions++
      }
    }
    expect(checkedPositions).toBeGreaterThan(55)
  })
})
