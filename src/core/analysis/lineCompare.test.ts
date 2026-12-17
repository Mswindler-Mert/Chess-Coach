import { describe, expect, it } from 'vitest'
import { explainMistake } from './coachExplain'
import { compareLines, kingShield, weakTargets } from './lineCompare'

// Real puzzle from the user's games: Black just took the f3 knight (…Bxf3) and the black queen on
// d5 is attacked by Nc3. Stockfish (depth 18): Nxd5 Bxd1 Rxd1 is level; Qxf3? Qxf3 gxf3 Nd4!
// hits f3 and c2, and the knight takes c2 next (about -3.7 for White).
const FEN = 'r3k2r/ppp2ppp/2nb4/3qp3/8/2NP1b2/PPP2PPP/R1BQR1K1 w kq - 0 10'
const BEST_PV = ['c3d5', 'f3d1', 'e1d1', 'e8c8', 'd5e3', 'd8d7', 'c1d2', 'h8d8']
const PLAYED = 'd1f3'
const REFUTATION = ['d5f3', 'g2f3', 'c6d4', 'e1d1', 'd4c2', 'a1b1', 'c2d4']

describe('compareLines', () => {
  const comparison = compareLines({
    fen: FEN,
    color: 'white',
    bestLine: BEST_PV,
    playedLine: [PLAYED, ...REFUTATION],
  })

  it('sees that the queens come off in both lines', () => {
    expect(comparison?.sharedTrade).toBe('q')
  })

  it('does not call Nxd5 free: the bishop takes the queen back', () => {
    expect(comparison?.bestCaptureRecouped?.captured).toEqual({ piece: 'q', square: 'd5' })
    expect(comparison?.bestCaptureRecouped?.recapture.san).toBe('Bxd1')
  })

  it('measures settled material at the end of each line', () => {
    expect(comparison?.best.startBalance).toBe(-3)
    expect(comparison?.best.endBalance).toBe(0)
    expect(comparison?.played.endBalance).toBe(-1)
    expect(comparison?.materialGap).toBe(1)
  })

  it('finds Nd4 as the double attack on f3 and c2', () => {
    const attack = comparison?.playedDoubleAttack
    expect(attack?.move.san).toBe('Nd4')
    expect(attack?.targets.map((t) => t.square).sort()).toEqual(['c2', 'f3'])
  })

  it('finds the pawn that falls and the broken structure', () => {
    expect(comparison?.playedLoss?.move.san).toBe('Nxc2')
    expect(comparison?.structure.doubledFiles).toEqual(['f'])
    expect(comparison?.structure.kingShieldOpened).toBe(true)
  })

  it('returns null without a line', () => {
    expect(compareLines({ fen: FEN, color: 'white', bestLine: [], playedLine: [PLAYED] })).toBe(
      null,
    )
  })
})

describe('kingShield', () => {
  it('counts covered files in front of a castled king', () => {
    expect(kingShield('6k1/8/8/8/8/8/5PPP/6K1 w - - 0 1', 'white')).toBe(3)
    // g2xf3 leaves the g-file open even though f has two pawns.
    expect(kingShield('6k1/8/8/8/8/5P2/5P1P/6K1 w - - 0 1', 'white')).toBe(2)
  })

  it('ignores a king in the centre', () => {
    expect(kingShield('4k3/8/8/8/8/8/3PPP2/4K3 w - - 0 1', 'white')).toBeNull()
  })
})

describe('weakTargets', () => {
  it('lists undefended units a piece attacks', () => {
    const afterNd4 = 'r3k2r/ppp2ppp/3b4/4p3/3n4/2NP1P2/PPP2P1P/R1B1R1K1 w kq - 1 12'
    expect(
      weakTargets(afterNd4, 'd4', 'white')
        .map((t) => t.square)
        .sort(),
    ).toEqual(['c2', 'f3'])
  })

  it('skips defended units', () => {
    // The c2 pawn is defended by the queen on d1, f3 is defended by the g2 pawn.
    const fen = '4k3/8/8/8/3n4/5P2/2P3P1/3QK3 w - - 0 1'
    expect(weakTargets(fen, 'd4', 'white')).toEqual([])
  })
})

describe('explainMistake with a line comparison', () => {
  const coaching = explainMistake({
    fen: FEN,
    color: 'white',
    playedUci: PLAYED,
    bestUci: 'c3d5',
    bestPv: BEST_PV,
    afterPlayedPv: REFUTATION,
    motifs: ['missed-free-piece'],
  })

  it('explains Nxd5 as a trade that wins the piece back, not a free queen', () => {
    expect(coaching?.best.reason).toMatchObject({
      kind: 'trade-capture',
      captured: { piece: 'q', square: 'd5' },
      startBalance: -3,
      endBalance: 0,
    })
    const reason = coaching?.best.reason
    const trade = reason?.kind === 'trade-capture' ? reason : null
    expect(trade?.recapture.san).toBe('Bxd1')
    expect(trade?.followUp?.san).toBe('Rxd1')
  })

  it('no longer says the queen on d5 was free', () => {
    expect(coaching?.played.reason.kind).not.toBe('missed-free-piece')
    expect(coaching?.comparison?.playedDoubleAttack?.move.san).toBe('Nd4')
  })
})
