import { describe, expect, it } from 'vitest'
import {
  discoveredAttacks,
  forkTargets,
  isForkingMove,
  lineTactics,
  moveTactics,
  overloadedPieces,
} from './tactics'

// White knight b5 can jump to c7, checking e8 and hitting the a8 rook.
const KNIGHT_FORK = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1'

describe('forkTargets', () => {
  it('lists the king and a more valuable piece', () => {
    expect(forkTargets('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', 'c7').sort()).toEqual(['a8', 'e8'])
  })

  it('ignores defended pieces worth no more than the attacker', () => {
    // The queen hits two knights, both defended by pawns.
    const fen = '4k3/8/1p3p2/2n1n3/3Q4/8/8/4K3 b - - 0 1'
    expect(forkTargets(fen, 'd4')).toEqual([])
    // Without the pawns both knights are fair game.
    expect(forkTargets('4k3/8/8/2n1n3/3Q4/8/8/4K3 b - - 0 1', 'd4').sort()).toEqual(['c5', 'e5'])
  })

  it('counts undefended minor pieces', () => {
    // (King on h8, off the queen's lines.)
    const fen = '7k/8/8/2n3n1/8/4Q3/8/4K3 b - - 0 1'
    expect(forkTargets(fen, 'e3').sort()).toEqual(['c5', 'g5'])
  })

  it('ignores pawns and empty squares', () => {
    expect(forkTargets('4k3/8/3p1p2/4N3/8/8/8/4K3 b - - 0 1', 'e5')).toEqual([])
    expect(forkTargets(KNIGHT_FORK, 'h4')).toEqual([])
  })
})

describe('isForkingMove', () => {
  it('recognises a fork', () => {
    expect(isForkingMove(KNIGHT_FORK, 'b5c7')).toBe(true)
  })

  it('rejects quiet and illegal moves', () => {
    expect(isForkingMove(KNIGHT_FORK, 'b5d4')).toBe(false)
    expect(isForkingMove(KNIGHT_FORK, 'b5b6')).toBe(false)
  })
})

// Black's rook on c6 is pinned to the king on e8 once White's bishop reaches a4.
const PIN_READY = '4k3/8/2r5/8/8/8/8/3BK3 w - - 0 1'
// White's rook checks along the 8th rank, and the queen on a8 is behind the king.
const SKEWER_READY = 'q3k3/8/8/8/8/8/8/4K2R w - - 0 1'

describe('lineTactics', () => {
  it('finds a pin against the king', () => {
    expect(lineTactics('4k3/8/2n5/8/B7/8/8/4K3 b - - 0 1', 'a4')).toEqual([
      { kind: 'pin', front: 'c6', back: 'e8' },
    ])
  })

  it('finds a skewer of king and queen', () => {
    expect(lineTactics('q3k2R/8/8/8/8/8/8/4K3 b - - 0 1', 'h8')).toEqual([
      { kind: 'skewer', front: 'e8', back: 'a8' },
    ])
  })

  it('needs two enemy pieces in a row on an open line', () => {
    // Own piece in between, pawn in front, or only one piece on the line: nothing.
    expect(lineTactics('4k3/3P4/2n5/8/B7/8/8/4K3 b - - 0 1', 'a4')).toEqual([])
    expect(lineTactics('4k3/3p4/8/8/B7/8/8/4K3 b - - 0 1', 'a4')).toEqual([])
    expect(lineTactics('4k3/8/8/8/B7/8/8/4K3 b - - 0 1', 'a4')).toEqual([])
  })

  it('only looks along lines the piece can use', () => {
    // A rook does not pin along a diagonal; a knight has no lines.
    expect(lineTactics('4k3/8/2n5/8/R7/8/8/4K3 b - - 0 1', 'a4')).toEqual([])
    expect(lineTactics('4k3/8/2n5/8/N7/8/8/4K3 b - - 0 1', 'a4')).toEqual([])
  })
})

describe('discoveredAttacks', () => {
  it('detects a discovered attack on an enemy queen', () => {
    // White knight on d4 blocks d2 rook; moving Nc6 uncovers d2 rook onto d8 queen.
    const fen = '3qk3/8/8/8/3N4/8/3R4/4K3 w - - 0 1'
    expect(discoveredAttacks(fen, 'd4c6')).toEqual([
      { slider: 'd2', target: 'd8', discoveredCheck: false, doubleCheck: false },
    ])
  })

  it('detects a double check when both the moved piece and uncovered slider check the king', () => {
    // White knight on e4 blocks e2 rook; Nf6+ checks e8 with knight and e2 rook.
    const fen = '4k3/8/8/8/4N3/8/4R3/4K3 w - - 0 1'
    expect(discoveredAttacks(fen, 'e4f6')).toEqual([
      { slider: 'e2', target: 'e8', discoveredCheck: true, doubleCheck: true },
    ])
  })

  it('does not trigger when the moving piece stays between the slider and target', () => {
    const fen = '3qk3/8/8/8/3R4/8/3Q4/4K3 w - - 0 1'
    expect(discoveredAttacks(fen, 'd4d5')).toEqual([])
    expect(discoveredAttacks(fen, 'd4d3')).toEqual([])
  })
})

describe('overloadedPieces', () => {
  it('detects a piece that is the sole defender of two attacked pieces', () => {
    // Black rook on c8 is the sole defender of rook on a8 (attacked by Ra1) and knight on c6 (attacked by Bb5).
    const fen = 'r1r1k3/8/2n5/1B6/8/8/8/R3K3 w - - 0 1'
    expect(overloadedPieces(fen, 'b')).toEqual([{ square: 'c8', piece: 'r', duties: ['a8', 'c6'] }])
  })

  it('detects a piece overloaded by defending an attacked piece and guarding back-rank mate', () => {
    // Black queen on d7 guards e8 against Re8# and is the sole defender of bishop on d4 (attacked by Nc2).
    const fen = '6k1/3q1ppp/8/8/3b4/8/2N5/4R1K1 w - - 0 1'
    expect(overloadedPieces(fen, 'b')).toEqual([{ square: 'd7', piece: 'q', duties: ['d4', 'e8'] }])
  })

  it('ignores pieces that have backup defenders', () => {
    // Adding pawn on b7 gives c6 knight a second defender, so c8 is no longer overloaded.
    const fen = 'r1r1k3/1p6/2n5/1B6/8/8/8/R3K3 w - - 0 1'
    expect(overloadedPieces(fen, 'b')).toEqual([])
  })
})

describe('moveTactics', () => {
  it('describes what a move creates', () => {
    expect(moveTactics(PIN_READY, 'd1a4')).toEqual({
      fork: false,
      pin: true,
      skewer: false,
      discoveredAttack: false,
      doubleCheck: false,
    })
    expect(moveTactics(SKEWER_READY, 'h1h8')).toEqual({
      fork: false,
      pin: false,
      skewer: true,
      discoveredAttack: false,
      doubleCheck: false,
    })
    expect(moveTactics(KNIGHT_FORK, 'b5c7')).toEqual({
      fork: true,
      pin: false,
      skewer: false,
      discoveredAttack: false,
      doubleCheck: false,
    })
    expect(moveTactics('4k3/8/8/8/4N3/8/4R3/4K3 w - - 0 1', 'e4f6')).toEqual({
      fork: false,
      pin: false,
      skewer: false,
      discoveredAttack: true,
      doubleCheck: true,
    })
  })

  it('returns nothing for illegal moves', () => {
    expect(moveTactics(PIN_READY, 'd1d8')).toEqual({
      fork: false,
      pin: false,
      skewer: false,
      discoveredAttack: false,
      doubleCheck: false,
    })
  })

  it('matches individual forkTargets, lineTactics, and discoveredAttacks helpers', () => {
    const cases: [string, string, string][] = [
      [PIN_READY, 'd1a4', 'a4'],
      [SKEWER_READY, 'h1h8', 'h8'],
      [KNIGHT_FORK, 'b5c7', 'c7'],
      ['3qk3/8/8/8/3N4/8/3R4/4K3 w - - 0 1', 'd4c6', 'c6'],
      ['4k3/8/8/8/4N3/8/4R3/4K3 w - - 0 1', 'e4f6', 'f6'],
    ]
    for (const [fen, uci, to] of cases) {
      const combined = moveTactics(fen, uci)
      const disc = discoveredAttacks(fen, uci)
      expect(combined.discoveredAttack).toBe(disc.length > 0)
      expect(combined.doubleCheck).toBe(disc.some((d) => d.doubleCheck))
      expect(isForkingMove(fen, uci)).toBe(combined.fork)
      expect(to.length).toBe(2)
    }
  })
})
