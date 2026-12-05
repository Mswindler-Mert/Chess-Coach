import { describe, expect, it } from 'vitest'
import { explainMistake } from './coachExplain'

describe('explainMistake', () => {
  it('explains a missed free piece with what could be won and the opponent reply', () => {
    // White knight on c3 can capture an undefended black knight on d5; White played h3 instead.
    const fen = '4k3/8/8/3n4/8/2N5/7P/4K3 w - - 0 1'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'h2h3',
      bestUci: 'c3d5',
      afterPlayedPv: ['d5c3'],
      motifs: ['missed-free-piece'],
    })
    expect(coaching).not.toBeNull()
    expect(coaching?.best.reason).toEqual({ kind: 'free-capture', gain: 3 })
    expect(coaching?.played.reason).toEqual({
      kind: 'missed-free-piece',
      targetSquare: 'd5',
      targetPiece: 'n',
    })
    expect(coaching?.played.enemyReply?.san).toBe('Nxc3')
    expect(coaching?.tip).toBe('missed-free-piece')
    expect(coaching?.hintSquare).toBe('c3')
  })

  it('explains a hanging piece mistake with the exact enemy capturer', () => {
    // White bishop moves from c4 to d5 where the black queen on d8 takes it for free; O-O was better.
    const fen = 'r1bqkbnr/ppp2ppp/2n5/4p3/2B5/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'c4d5',
      bestUci: 'e1g1',
      afterPlayedPv: ['d8d5'],
      motifs: ['hanging-piece'],
    })
    expect(coaching?.best.reason).toEqual({ kind: 'castle' })
    expect(coaching?.played.reason).toEqual({
      kind: 'hanging-piece',
      threat: {
        from: 'd8',
        to: 'd5',
        attackerPiece: 'q',
        targetPiece: 'b',
        gain: 3,
      },
    })
    expect(coaching?.played.refutationSteps[0]?.move.san).toBe('Qxd5')
  })

  it('recognises when the best move saves a threatened piece', () => {
    // White rook on a5 is attacked by b6 pawn; Ra4 saves it, while h3 leaves it hanging.
    const fen = '4k3/8/1p6/R7/8/8/7P/4K3 w - - 0 1'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'h2h3',
      bestUci: 'a5a4',
      afterPlayedPv: ['b6a5'],
      motifs: ['hanging-piece'],
    })
    expect(coaching?.best.reason).toEqual({ kind: 'saves-piece', piece: 'r', from: 'a5' })
    expect(coaching?.played.reason).toMatchObject({ kind: 'hanging-piece' })
  })

  it('never labels a defended capture as a free piece — describes removing-the-defender honestly', () => {
    // Black bishop g4 captures White knight f3 (defended by g2 pawn & d1 queen) to remove the
    // defender of White's g5 bishop: 1...Bxf3 2.gxf3 Qxg5.
    const fen = 'r2qk2r/pppn1ppp/1b1p4/3P2B1/4P1b1/2N2N2/PPP2PPP/R2QK2R b KQkq - 0 11'
    const coaching = explainMistake({
      fen,
      color: 'black',
      playedUci: 'f7f6',
      bestUci: 'g4f3',
      bestPv: ['g4f3', 'g2f3', 'd8g5'],
      afterPlayedPv: ['g5h4'],
      motifs: ['missed-free-piece'],
    })
    expect(coaching?.best.reason).toMatchObject({
      kind: 'tactical-capture',
      followUp: expect.objectContaining({ san: 'Qxg5' }),
    })
    expect(coaching?.played.reason).toEqual({ kind: 'missed-tactic' })
  })

  it('explains discovered attack / double check and overloaded piece motifs', () => {
    const fenDouble = '4k3/8/8/8/4N3/8/4R3/4K3 w - - 0 1'
    const c1 = explainMistake({
      fen: fenDouble,
      color: 'white',
      playedUci: 'e1f1',
      bestUci: 'e4f6',
      bestPv: ['e4f6', 'e8d8'],
      afterPlayedPv: ['e8d7'],
      motifs: ['discovered-attack'],
    })
    expect(c1?.best.reason).toEqual({ kind: 'discovered-attack', doubleCheck: true })
    expect(c1?.tip).toBe('discovered-attack')

    const fenOverload = 'r1r1k3/8/2n5/1B6/8/8/8/R3K3 w - - 0 1'
    const c2 = explainMistake({
      fen: fenOverload,
      color: 'white',
      playedUci: 'e1e2',
      bestUci: 'a1a8',
      bestPv: ['a1a8', 'c8a8', 'b5c6'],
      afterPlayedPv: ['e8e7'],
      motifs: ['overloaded-piece'],
    })
    expect(c2?.best.reason).toEqual({ kind: 'overloaded-piece' })
    expect(c2?.tip).toBe('overloaded-piece')
  })

  it('detects defends-piece when best move guards a hanging pawn or piece', () => {
    // White e4 pawn is attacked by Black Nf6; Ke2 leaves it to fall, Nc3 defends e4 from c3.
    const fen = '4k3/8/5n2/8/4P3/8/8/1N2K3 w - - 0 1'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'e1f2',
      bestUci: 'b1c3',
      bestPv: ['b1c3', 'f8b4'],
      afterPlayedPv: ['f6e4', 'f2e3'],
      motifs: [],
    })
    expect(coaching?.best.reason).toEqual({
      kind: 'defends-piece',
      target: { piece: 'p', square: 'e4' },
      fromSquare: 'c3',
    })
    expect(coaching?.played.pvOutcome?.lostPiece).toEqual({ piece: 'p', square: 'e4' })
    expect(coaching?.played.pvOutcome?.netMaterialDelta).toBe(-1)
    expect(coaching?.tip).toBe('defends-piece')
  })

  it('detects blocks-threat when best move controls the enemy tactical invasion square', () => {
    // After 1...d6, a3 allows Bg4 pinning Nf3 to Qd1; h3 controls g4 from h3 to prevent the pin.
    const fen = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'a2a3',
      bestUci: 'h2h3',
      bestPv: ['h2h3', 'g8f6'],
      afterPlayedPv: ['c8g4', 'f1e2'],
      motifs: ['allowed-pin'],
    })
    expect(coaching?.best.reason).toMatchObject({
      kind: 'blocks-threat',
      targetSquare: 'g4',
      fromSquare: 'h3',
      preventsKind: 'pin',
    })
    expect(coaching?.played.pvOutcome?.tactic).toEqual({
      kind: 'pin',
      front: { piece: 'n', square: 'f3' },
      back: { piece: 'q', square: 'd1' },
    })
  })

  it('tracks fleeing piece, falling piece, and net material loss across 4-ply refutation PVs', () => {
    // White plays Kh1 instead of defending; 1...Rd4 forks Bc4 & Ne4, 2. Nd2 Rxc4 3. Ke2 drops the bishop.
    const fen = '3rk3/8/8/8/2B1N3/8/8/6K1 w - - 0 1'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'g1h1',
      bestUci: 'c4b5',
      bestPv: ['c4b5', 'e8f8'],
      afterPlayedPv: ['d8d4', 'e4d2', 'd4c4', 'h1g2'],
      motifs: ['hanging-piece', 'allowed-fork'],
    })
    expect(coaching?.played.pvOutcome).toMatchObject({
      netMaterialDelta: -3,
      lostPiece: { piece: 'b', square: 'c4' },
      fleeingPiece: { piece: 'n', from: 'e4', to: 'd2' },
    })
    expect(coaching?.played.pvOutcome?.tactic?.kind).toBe('fork')
  })

  it('produces concrete positional follow-up instead of generic position boilerplate', () => {
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'a2a3',
      bestUci: 'h2h3',
      bestPv: ['h2h3', 'd7d6', 'e1g1'],
      afterPlayedPv: ['c8g4'],
      motifs: [],
    })
    expect(coaching?.best.reason).toMatchObject({
      kind: 'position',
      followUp: expect.objectContaining({ san: 'O-O' }),
    })
  })
})
