import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { buildReplay } from '../games/replay'
import {
  commentGame,
  commentMove,
  isBackRankMate,
  isolatedDoubledFiles,
  isTempoLoss,
  mateLineEnd,
  pawnStructureDamage,
  type MoveCommentInput,
} from './moveComment'
import type { Motif } from './motifs'
import type { GameAnalysis, MoveAnalysis, MoveClass, PositionEval } from './types'

const pos = (bestMove: string | null, pv: string[] = bestMove ? [bestMove] : []): PositionEval => ({
  score: { type: 'cp', value: 0 },
  bestMove,
  pv,
  depth: 12,
})

function build(
  fenBefore: string,
  uci: string,
  over: {
    moveClass?: MoveClass
    phase?: MoveAnalysis['phase']
    winBefore?: number
    winAfter?: number
    best?: string | null
    bestPv?: string[]
    afterPv?: string[]
    motifs?: Motif[]
    prevOwnUci?: string | null
  } = {},
): MoveCommentInput {
  const chess = new Chess(fenBefore)
  const color = chess.turn() === 'w' ? 'white' : 'black'
  const move = chess.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
  })
  const winBefore = over.winBefore ?? 60
  const winAfter = over.winAfter ?? 60
  return {
    move: {
      ply: 1,
      color,
      uci,
      san: move.san,
      winBefore,
      winAfter,
      loss: Math.max(0, winBefore - winAfter),
      moveClass: over.moveClass ?? 'good',
      phase: over.phase ?? 'middlegame',
    },
    before: pos(over.best === undefined ? uci : over.best, over.bestPv),
    after: pos(null, over.afterPv ?? []),
    fenBefore,
    fenAfter: chess.fen(),
    motifs: over.motifs ?? [],
    prevOwnUci: over.prevOwnUci ?? null,
  }
}

// Black king g8 boxed in by f7 g7 h7; the white rook on a1 mates on a8.
const BACK_RANK = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'
const BACK_RANK_MATED = 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1'
const KNIGHT_WINS = '4k3/8/8/3n4/8/2N5/7P/4K3 w - - 0 1'

describe('isBackRankMate', () => {
  it('recognises a rook mate against a king boxed in by its own pawns', () => {
    expect(isBackRankMate(BACK_RANK_MATED)).toBe(true)
  })

  it('recognises it for White as well', () => {
    expect(isBackRankMate('6k1/8/8/8/8/8/5PPP/r5K1 w - - 1 1')).toBe(true)
  })

  it('is false when the king is not mated', () => {
    expect(isBackRankMate('R5k1/5p1p/8/8/8/8/8/6K1 b - - 1 1')).toBe(false)
    expect(isBackRankMate(BACK_RANK)).toBe(false)
  })

  it('is false for a mate that is not on the back rank line', () => {
    // Queen mates on b7 (rank 7) against a king on a8.
    expect(isBackRankMate('k7/1Q6/1K6/8/8/8/8/8 b - - 0 1')).toBe(false)
    // Fool's mate: the king is on its home rank but the checker is a diagonal queen.
    expect(isBackRankMate('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe(
      false,
    )
  })

  it('is false for invalid input', () => {
    expect(isBackRankMate('not a fen')).toBe(false)
  })
})

describe('mateLineEnd', () => {
  it('returns the final position when the line ends in mate', () => {
    expect(mateLineEnd(BACK_RANK, ['a1a8'])).toBe(BACK_RANK_MATED)
  })

  it('is null for lines that do not mate or contain illegal moves', () => {
    expect(mateLineEnd(BACK_RANK, ['g1f1'])).toBeNull()
    expect(mateLineEnd(BACK_RANK, ['a1a5', 'a2a3'])).toBeNull()
    expect(mateLineEnd(BACK_RANK, [])).toBeNull()
  })
})

describe('pawn structure', () => {
  it('lists isolated doubled files only', () => {
    expect(isolatedDoubledFiles('4k3/8/8/4P3/8/8/4P3/4K3 w - - 0 1', 'white')).toEqual(['e'])
    // Doubled but supported by a neighbour: not isolated.
    expect(isolatedDoubledFiles('4k3/8/8/4P3/8/8/3PP3/4K3 w - - 0 1', 'white')).toEqual([])
  })

  it('flags a pawn capture that creates isolated doubled pawns', () => {
    expect(pawnStructureDamage('4k3/8/8/4p3/3P4/8/4P3/4K3 w - - 0 1', 'd4e5', 'white')).toBe('e')
  })

  it('ignores captures that keep the structure sound, and non-pawn moves', () => {
    // A pawn on f2 supports e-pawns, so they are not isolated.
    expect(pawnStructureDamage('4k3/8/8/4p3/3P4/8/4PP2/4K3 w - - 0 1', 'd4e5', 'white')).toBeNull()
    expect(pawnStructureDamage('4k3/8/8/4p3/3P4/8/4P3/4K3 w - - 0 1', 'e1d1', 'white')).toBeNull()
    expect(pawnStructureDamage('4k3/8/8/8/3P4/8/4P3/4K3 w - - 0 1', 'd4d5', 'white')).toBeNull()
  })

  it('is null for garbage', () => {
    expect(pawnStructureDamage('bad', 'd4e5', 'white')).toBeNull()
  })
})

describe('isTempoLoss', () => {
  const quiet = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'

  it('flags the same knight moving twice in a row, quietly and unforced', () => {
    expect(isTempoLoss(quiet, 'f3h4', 'g1f3')).toBe(true)
  })

  it('needs the previous move to end where this one starts', () => {
    expect(isTempoLoss(quiet, 'f3h4', 'b1c3')).toBe(false)
    expect(isTempoLoss(quiet, 'f3h4', null)).toBe(false)
  })

  it('does not fire when the piece is attacked (forced to move)', () => {
    const attacked = 'r1bqkbnr/pppp1ppp/2n5/8/4p3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3'
    expect(isTempoLoss(attacked, 'f3h4', 'g1f3')).toBe(false)
  })

  it('does not fire for captures, checks, pawns, rooks or the king', () => {
    expect(isTempoLoss(quiet, 'f3e5', 'g1f3')).toBe(false) // capture
    const check = 'rnbqkbnr/ppp2ppp/8/3pp3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 3'
    expect(isTempoLoss(check, 'f3e5', 'g1f3')).toBe(false)
    expect(isTempoLoss(quiet, 'e1e2', 'e2e1')).toBe(false) // king
    expect(isTempoLoss('4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1', 'a1a2', 'a2a1')).toBe(false) // rook
  })

  it('does not fire when a check is delivered', () => {
    // Ne5-c6+ checks the king on e7.
    expect(isTempoLoss('8/4k3/8/4N3/8/8/8/4K3 w - - 0 1', 'e5c6', 'c4e5')).toBe(false)
  })
})

describe('commentMove: mates', () => {
  it('celebrates a back-rank mate', () => {
    const c = commentMove(build(BACK_RANK, 'a1a8', { moveClass: 'best' }))
    expect(c).toMatchObject({ kind: 'back-rank-mate', tone: 'good' })
  })

  it("celebrates any other mate (fool's mate)", () => {
    const c = commentMove(
      build('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', 'd8h4', {
        moveClass: 'best',
      }),
    )
    expect(c?.kind).toBe('checkmate')
  })

  it('names a missed back-rank mate and the better move', () => {
    const c = commentMove(
      build(BACK_RANK, 'g1h2', {
        moveClass: 'blunder',
        best: 'a1a8',
        bestPv: ['a1a8'],
        motifs: ['missed-mate'],
      }),
    )
    expect(c).toMatchObject({ kind: 'missed-back-rank-mate', move: 'Ra8#', tone: 'bad' })
  })

  it('reports an ordinary missed mate', () => {
    const c = commentMove(
      build('6k1/8/6K1/8/8/8/8/R7 w - - 0 1', 'g6g5', {
        moveClass: 'blunder',
        best: 'a1a8',
        bestPv: ['a1a8'],
        motifs: ['missed-mate'],
      }),
    )
    expect(c?.kind).toBe('missed-mate')
  })

  it('names an allowed back-rank mate', () => {
    const c = commentMove(
      build('2r3k1/5ppp/8/8/8/8/5PPP/4R1K1 b - - 0 1', 'c8c7', {
        moveClass: 'blunder',
        afterPv: ['e1e8'],
        motifs: ['walked-into-mate'],
      }),
    )
    expect(c?.kind).toBe('allowed-back-rank-mate')
  })

  it('reports walking into a non-back-rank mate', () => {
    const c = commentMove(
      build('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4', {
        moveClass: 'blunder',
        afterPv: ['d8h4'],
        motifs: ['walked-into-mate'],
      }),
    )
    expect(c?.kind).toBe('walked-into-mate')
  })

  it('does not call a mate line back-rank when the pv is empty', () => {
    const c = commentMove(
      build('2r3k1/5ppp/8/8/8/8/5PPP/4R1K1 b - - 0 1', 'c8c7', {
        moveClass: 'blunder',
        motifs: ['walked-into-mate'],
      }),
    )
    expect(c?.kind).toBe('walked-into-mate')
  })
})

describe('commentMove: motifs', () => {
  it('names the hanging piece', () => {
    const c = commentMove(
      build('r1bqkbnr/ppp2ppp/2n5/4p3/2B5/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5', 'c4d5', {
        moveClass: 'blunder',
        afterPv: ['d8d5'],
        motifs: ['hanging-piece'],
        best: 'e1g1',
      }),
    )
    expect(c).toMatchObject({ kind: 'hanging-piece', piece: 'b', square: 'd5', move: 'O-O' })
  })

  it('still reports a hanging piece when the line is empty', () => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', { moveClass: 'mistake', motifs: ['hanging-piece'] }),
    )
    expect(c).toMatchObject({ kind: 'hanging-piece' })
    expect(c?.piece).toBeUndefined()
  })

  it('names a missed free piece with the capture, piece and square', () => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', {
        moveClass: 'mistake',
        best: 'c3d5',
        bestPv: ['c3d5'],
        motifs: ['missed-free-piece'],
      }),
    )
    expect(c).toMatchObject({ kind: 'missed-free-piece', piece: 'n', square: 'd5', move: 'Nxd5' })
  })

  it.each([
    ['allowed-fork', 'allowed-fork'],
    ['allowed-pin', 'allowed-pin'],
    ['allowed-skewer', 'allowed-skewer'],
    ['discovered-attack', 'discovered-attack'],
    ['overloaded-piece', 'overloaded-piece'],
    ['missed-fork', 'missed-fork'],
    ['missed-pin', 'missed-pin'],
    ['missed-skewer', 'missed-skewer'],
  ] as const)('maps the %s motif and includes better move', (motif, kind) => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', { moveClass: 'mistake', best: 'c3d5', motifs: [motif] }),
    )
    expect(c).toMatchObject({ kind, move: 'Nxd5' })
  })

  it('extracts concrete fork targets for allowed-fork and missed-fork', () => {
    // White king e1, White rook a1; Black knight d4 moves to c2 forking king and rook.
    const allowed = commentMove(
      build('4k3/8/8/8/3n4/8/7P/R3K3 w - - 0 1', 'h2h3', {
        moveClass: 'blunder',
        best: 'a1c1',
        afterPv: ['d4c2', 'e1d2', 'c2a1'],
        motifs: ['allowed-fork'],
      }),
    )
    expect(allowed).toMatchObject({
      kind: 'allowed-fork',
      piece: 'k',
      targetPiece: 'r',
      move: 'Rc1',
    })

    // White knight on d5 can fork Black king e8 and rook a8 via Nc7+
    const missed = commentMove(
      build('r3k3/8/8/3N4/8/8/7P/4K3 w - - 0 1', 'h2h3', {
        moveClass: 'mistake',
        best: 'd5c7',
        bestPv: ['d5c7', 'e8d7', 'c7a8'],
        motifs: ['missed-fork'],
      }),
    )
    expect(missed).toMatchObject({
      kind: 'missed-fork',
      piece: 'k',
      targetPiece: 'r',
      move: 'Nc7+',
    })
  })

  it('extracts concrete pin and skewer targets from PV lines', () => {
    // Black bishop b4 pins White knight c3 to king e1
    const allowedPin = commentMove(
      build('4k3/8/8/3b4/8/2N5/7P/4K3 w - - 0 1', 'h2h3', {
        moveClass: 'mistake',
        best: 'e1d2',
        afterPv: ['d5b4'],
        motifs: ['allowed-pin'],
      }),
    )
    // d5 to b4 isn't legal (different colour), use f8-b4!
    const allowedPinLegal = commentMove(
      build('4kb2/8/8/8/8/2N5/7P/4K3 w - - 0 1', 'h2h3', {
        moveClass: 'mistake',
        best: 'e1d2',
        afterPv: ['f8b4'],
        motifs: ['allowed-pin'],
      }),
    )
    expect(allowedPin?.kind).toBe('allowed-pin')
    expect(allowedPinLegal).toMatchObject({
      kind: 'allowed-pin',
      piece: 'n',
      square: 'c3',
      targetPiece: 'k',
      move: 'Kd2',
    })

    // White bishop c1 pins Black knight f6 to Black queen d8 via Bg5
    const missedPin = commentMove(
      build('3qk3/8/5n2/8/8/8/7P/2B1K3 w - - 0 1', 'h2h3', {
        moveClass: 'mistake',
        best: 'c1g5',
        bestPv: ['c1g5'],
        motifs: ['missed-pin'],
      }),
    )
    expect(missedPin).toMatchObject({
      kind: 'missed-pin',
      piece: 'n',
      square: 'f6',
      targetPiece: 'q',
      move: 'Bg5',
    })

    // White king e5, White rook e8, Black king h7; Black rook a1 -> e1+ skewers king and rook
    const allowedSkewer = commentMove(
      build('4R3/7k/8/4K3/8/8/7P/r7 w - - 0 1', 'h2h3', {
        moveClass: 'blunder',
        best: 'e5d4',
        afterPv: ['a1e1'],
        motifs: ['allowed-skewer'],
      }),
    )
    expect(allowedSkewer).toMatchObject({
      kind: 'allowed-skewer',
      piece: 'k',
      targetPiece: 'r',
      move: 'Kd4',
    })

    // White rook a1 can skewer Black king e5 and Black rook e8 via Re1+
    const missedSkewer = commentMove(
      build('4r3/8/8/4k3/8/8/7P/R5K1 w - - 0 1', 'h2h3', {
        moveClass: 'mistake',
        best: 'a1e1',
        bestPv: ['a1e1'],
        motifs: ['missed-skewer'],
      }),
    )
    expect(missedSkewer).toMatchObject({
      kind: 'missed-skewer',
      piece: 'k',
      targetPiece: 'r',
      move: 'Re1+',
    })
  })

  it('extracts double-check and target details for discovered-attack', () => {
    // White rook e1, White knight e6, Black king e8: Nc7+ is a double check!
    const doubleCheck = commentMove(
      build('4k3/8/4N3/8/8/8/7P/4R1K1 w - - 0 1', 'h2h3', {
        moveClass: 'blunder',
        best: 'e6c7',
        bestPv: ['e6c7'],
        motifs: ['discovered-attack'],
      }),
    )
    expect(doubleCheck).toMatchObject({
      kind: 'discovered-attack',
      doubleCheck: true,
      move: 'Nc7+',
    })

    // White rook e1, White bishop e4, Black queen e7, Black king h8: Bf5 uncovers attack on Qe7
    const discoveredQueen = commentMove(
      build('7k/4q3/8/8/4B3/8/7P/4R1K1 w - - 0 1', 'h2h3', {
        moveClass: 'mistake',
        best: 'e4f5',
        bestPv: ['e4f5'],
        motifs: ['discovered-attack'],
      }),
    )
    expect(discoveredQueen).toMatchObject({
      kind: 'discovered-attack',
      piece: 'q',
      square: 'e7',
      move: 'Bf5',
    })
    expect(discoveredQueen?.doubleCheck).toBeUndefined()
  })

  it('uses the most important motif when there are several', () => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', {
        moveClass: 'blunder',
        motifs: ['hanging-piece', 'allowed-fork', 'time-pressure'],
      }),
    )
    expect(c?.kind).toBe('hanging-piece')
  })

  it('reports a thrown-away win with percentages', () => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', {
        moveClass: 'blunder',
        winBefore: 91.4,
        winAfter: 42.2,
        motifs: ['blew-winning-position'],
      }),
    )
    expect(c).toMatchObject({ kind: 'blew-winning-position', before: 91, after: 42 })
  })

  it('reports time pressure when nothing else explains the error', () => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', { moveClass: 'mistake', motifs: ['time-pressure'] }),
    )
    expect(c?.kind).toBe('time-pressure')
  })
})

describe('commentMove: quiet-move signals', () => {
  it('reports pawn structure damage only for an error with no tactical motif', () => {
    const fen = '4k3/8/8/4p3/3P4/8/4P3/4K3 w - - 0 1'
    expect(commentMove(build(fen, 'd4e5', { moveClass: 'inaccuracy' }))).toMatchObject({
      kind: 'pawn-structure',
      square: 'e',
    })
    // A good move that changes the structure is left alone.
    expect(commentMove(build(fen, 'd4e5', { moveClass: 'good' }))).toBeNull()
    // A tactical motif wins over the structure comment.
    expect(
      commentMove(build(fen, 'd4e5', { moveClass: 'mistake', motifs: ['allowed-fork'] }))?.kind,
    ).toBe('allowed-fork')
  })

  it('falls back to a plain error when the structure stays sound', () => {
    const c = commentMove(
      build('4k3/8/8/4p3/3P4/8/4PP2/4K3 w - - 0 1', 'd4e5', {
        moveClass: 'inaccuracy',
        winBefore: 55,
        winAfter: 43,
      }),
    )
    expect(c).toMatchObject({ kind: 'inaccuracy', before: 55, after: 43 })
  })

  it('reports tempo loss in the opening', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
    const c = commentMove(
      build(fen, 'f3h4', { moveClass: 'inaccuracy', phase: 'opening', prevOwnUci: 'g1f3' }),
    )
    expect(c).toMatchObject({ kind: 'tempo-loss', piece: 'n' })
    // Same moves in the middlegame: no tempo claim.
    expect(
      commentMove(
        build(fen, 'f3h4', { moveClass: 'inaccuracy', phase: 'middlegame', prevOwnUci: 'g1f3' }),
      )?.kind,
    ).toBe('inaccuracy')
    // A good move is never called tempo loss.
    expect(
      commentMove(build(fen, 'f3h4', { moveClass: 'good', phase: 'opening', prevOwnUci: 'g1f3' })),
    ).toBeNull()
  })

  it('reports material loss when the engine line drops a piece without a named motif', () => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', { moveClass: 'mistake', afterPv: ['d5c3'], best: 'c3d5' }),
    )
    expect(c).toMatchObject({ kind: 'material-loss', points: 3, move: 'Nxd5' })
  })
})

describe('commentMove: generic errors and good moves', () => {
  it.each(['inaccuracy', 'mistake', 'blunder'] as const)('labels a %s', (moveClass) => {
    const c = commentMove(
      build(KNIGHT_WINS, 'h2h3', { moveClass, winBefore: 70, winAfter: 20, best: null }),
    )
    expect(c).toMatchObject({ kind: moveClass, tone: 'bad', before: 70, after: 20 })
    expect(c?.move).toBeUndefined()
  })

  it('celebrates a best move that wins material', () => {
    const c = commentMove(build(KNIGHT_WINS, 'c3d5', { moveClass: 'best' }))
    expect(c).toMatchObject({ kind: 'material-gain', tone: 'good', piece: 'n', square: 'd5' })
  })

  it('celebrates a best capture even without a pv', () => {
    const c = commentMove({
      ...build(KNIGHT_WINS, 'c3d5', { moveClass: 'best' }),
      before: pos(null),
    })
    expect(c).toMatchObject({ kind: 'material-gain', piece: 'n' })
  })

  it('does not count a pawn capture as a material gain', () => {
    const c = commentMove(build('4k3/8/8/4p3/3P4/8/8/4K3 w - - 0 1', 'd4e5', { moveClass: 'best' }))
    expect(c).toBeNull()
  })

  it('comments on a best forcing check only when the position stays better', () => {
    const fen = '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1'
    expect(commentMove(build(fen, 'e2e7', { moveClass: 'best', winAfter: 85 }))?.kind).toBe(
      'best-move',
    )
    expect(commentMove(build(fen, 'e2e7', { moveClass: 'best', winAfter: 50 }))).toBeNull()
  })

  it('stays silent for quiet best moves and ordinary good moves', () => {
    expect(commentMove(build(KNIGHT_WINS, 'h2h3', { moveClass: 'best' }))).toBeNull()
    expect(commentMove(build(KNIGHT_WINS, 'h2h3', { moveClass: 'good' }))).toBeNull()
  })
})

describe('commentMove: endgame comments', () => {
  it('flags a stalemate blunder when throwing away a winning position', () => {
    const c = commentMove(
      build('7k/8/5K2/6Q1/8/8/8/8 w - - 0 1', 'g5g6', {
        moveClass: 'blunder',
        phase: 'endgame',
        winBefore: 98,
        winAfter: 50,
        best: 'g5g7',
      }),
    )
    expect(c).toMatchObject({ kind: 'stalemate-blunder', tone: 'bad', move: 'Qg7#' })

    // Not a stalemate blunder when not winning beforehand (e.g. equal/losing swindle)
    const swindle = commentMove(
      build('7k/8/5K2/6Q1/8/8/8/8 w - - 0 1', 'g5g6', {
        moveClass: 'good',
        phase: 'endgame',
        winBefore: 50,
        winAfter: 50,
      }),
    )
    expect(swindle).toBeNull()
  })

  it('flags missed-promotion and allowed-promotion in endgames', () => {
    const missed = commentMove(
      build('7k/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e1d2', {
        moveClass: 'blunder',
        phase: 'endgame',
        best: 'e7e8q',
        bestPv: ['e7e8q'],
      }),
    )
    expect(missed).toMatchObject({ kind: 'missed-promotion', tone: 'bad', move: 'e8=Q+' })

    const allowed = commentMove(
      build('7k/8/8/8/8/8/4p3/K7 w - - 0 1', 'a1b1', {
        moveClass: 'blunder',
        phase: 'endgame',
        best: 'a1b2',
        afterPv: ['e2e1q'],
      }),
    )
    expect(allowed).toMatchObject({ kind: 'allowed-promotion', tone: 'bad', move: 'Kb2' })
  })

  it('celebrates a best passed-pawn push in the endgame when clearly ahead', () => {
    const fen = '7k/8/8/3P4/8/8/8/4K3 w - - 0 1'
    expect(
      commentMove(build(fen, 'd5d6', { moveClass: 'best', phase: 'endgame', winAfter: 85 })),
    ).toMatchObject({ kind: 'passed-pawn-push', tone: 'good', square: 'd6' })

    // Silent when not in endgame or not ahead enough
    expect(
      commentMove(build(fen, 'd5d6', { moveClass: 'best', phase: 'middlegame', winAfter: 85 })),
    ).toBeNull()
    expect(
      commentMove(build(fen, 'd5d6', { moveClass: 'best', phase: 'endgame', winAfter: 50 })),
    ).toBeNull()
  })
})

describe('commentGame', () => {
  const replay = buildReplay('1. f3 e5 2. g4 Qh4#')
  const move = (ply: number, uci: string, color: 'white' | 'black', moveClass: MoveClass) => ({
    ply,
    color,
    uci,
    san: uci,
    winBefore: 50,
    winAfter: 50,
    loss: 0,
    moveClass,
    phase: 'opening' as const,
  })
  const analysis: GameAnalysis = {
    positions: [pos('g2g4'), pos('e7e5'), pos('d1h5'), pos('d8h4', ['d8h4']), pos(null)],
    moves: [
      move(1, 'f2f3', 'white', 'good'),
      move(2, 'e7e5', 'black', 'good'),
      move(3, 'g2g4', 'white', 'blunder'),
      move(4, 'd8h4', 'black', 'best'),
    ],
    summary: {
      white: { inaccuracy: 0, mistake: 0, blunder: 1 },
      black: { inaccuracy: 0, mistake: 0, blunder: 0 },
    },
  }

  it('comments each move and keeps the index = ply - 1', () => {
    const comments = commentGame(replay, analysis, [[], [], ['walked-into-mate'], []])
    expect(comments).toHaveLength(4)
    expect(comments[0]).toBeNull()
    expect(comments[2]?.kind).toBe('walked-into-mate')
    expect(comments[3]?.kind).toBe('checkmate')
  })

  it('returns nulls when the analysis does not match the game', () => {
    const short = { ...analysis, moves: analysis.moves.slice(0, 2) }
    expect(commentGame(replay, short, [])).toEqual([null, null])
  })

  it('survives missing positions', () => {
    const broken = { ...analysis, positions: [] }
    expect(commentGame(replay, broken, [])).toEqual([null, null, null, null])
  })
})
