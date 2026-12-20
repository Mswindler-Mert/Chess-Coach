import { describe, expect, it } from 'vitest'
import { CURRICULUM } from './curriculum'
import {
  explainEndgameHint,
  explainEndgameMoveFeedback,
  hasDirectOpposition,
  isKingInPawnSquare,
  isPassedPawn,
  kingEdgeDistance,
  rookCutOffBox,
} from './coach'

const lessonById = (id: string) => {
  const found = CURRICULUM.find((l) => l.id === id)
  if (!found) throw new Error(`Missing curriculum lesson: ${id}`)
  return found
}

describe('hasDirectOpposition', () => {
  it('is true for kings on the same file with 1 empty square between them', () => {
    expect(hasDirectOpposition('8/8/3k4/8/3K4/8/3P4/8 w - - 0 1')).toBe(true)
  })

  it('is true for kings on the same rank with 1 empty square between them', () => {
    expect(hasDirectOpposition('8/8/8/2k1K3/8/8/8/8 b - - 0 1')).toBe(true)
  })

  it('is false when a piece stands between the kings', () => {
    expect(hasDirectOpposition('8/8/3k4/3P4/3K4/8/8/8 b - - 0 1')).toBe(false)
  })

  it('is false for diagonal or distant kings and invalid FEN', () => {
    expect(hasDirectOpposition('8/8/2k5/8/4K3/8/8/8 w - - 0 1')).toBe(false)
    expect(hasDirectOpposition('8/3k4/8/8/3K4/8/8/8 w - - 0 1')).toBe(false)
    expect(hasDirectOpposition('not-a-fen')).toBe(false)
  })
})

describe('isPassedPawn', () => {
  it('detects passed pawns for White and Black', () => {
    expect(isPassedPawn('4k3/8/8/3P4/8/8/8/4K3 w - - 0 1', 'd5')).toBe(true)
    expect(isPassedPawn('4k3/p7/8/3P4/8/8/8/4K3 w - - 0 1', 'd5')).toBe(true)
    expect(isPassedPawn('4k3/8/8/8/3p4/8/7P/4K3 b - - 0 1', 'd4')).toBe(true)
  })

  it('returns false when blocked or opposed on own or adjacent file ahead', () => {
    // Enemy pawn on same file ahead
    expect(isPassedPawn('4k3/3p4/8/3P4/8/8/8/4K3 w - - 0 1', 'd5')).toBe(false)
    // Enemy pawn on adjacent file ahead
    expect(isPassedPawn('4k3/4p3/8/3P4/8/8/8/4K3 w - - 0 1', 'd5')).toBe(false)
    // Enemy pawn behind does NOT stop it from being passed
    expect(isPassedPawn('4k3/8/8/3P4/4p3/8/8/4K3 w - - 0 1', 'd5')).toBe(true)
    // Black pawn stopped by White pawn on adjacent file
    expect(isPassedPawn('4k3/8/8/3p4/8/2P5/8/4K3 b - - 0 1', 'd5')).toBe(false)
  })

  it('returns false for empty squares, non-pawns, and invalid input', () => {
    expect(isPassedPawn('4k3/8/8/3R4/8/8/8/4K3 w - - 0 1', 'd5')).toBe(false)
    expect(isPassedPawn('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'd5')).toBe(false)
    expect(isPassedPawn('bad', 'd5')).toBe(false)
    expect(isPassedPawn('4k3/8/8/3P4/8/8/8/4K3 w - - 0 1', 'z9')).toBe(false)
  })
})

describe('isKingInPawnSquare', () => {
  it('handles the square-rule curriculum position according to turn', () => {
    // Black king c5, White pawn h4 (4 steps). With Black to move, c5 is 5 away <= 4+1 -> catches!
    expect(isKingInPawnSquare('8/8/8/2k5/7P/8/8/K7 b - - 0 1', 'black', 'h4')).toBe(true)
    // Same position with White to move -> White pushes h5 and Black is too far!
    expect(isKingInPawnSquare('8/8/8/2k5/7P/8/8/K7 w - - 0 1', 'black', 'h4')).toBe(false)
    // Once Black steps to d5, even with White to move, kingDist=4 <= 4 -> inside!
    expect(isKingInPawnSquare('8/8/8/3k4/7P/8/8/K7 w - - 0 1', 'black', 'h4')).toBe(true)
  })

  it('accounts for the starting-rank two-square jump', () => {
    // White pawn on h2 (effective 5 steps to h8), White to move:
    // Black king on c3 has dist = max(5, 5) = 5 <= 5 -> inside
    expect(isKingInPawnSquare('8/8/8/8/8/2k5/7P/K7 w - - 0 1', 'black', 'h2')).toBe(true)
    // Black king on c2 has dist = max(5, 6) = 6 > 5 -> outside when White moves!
    expect(isKingInPawnSquare('8/8/8/8/8/8/2k4P/K7 w - - 0 1', 'black', 'h2')).toBe(false)
    // Same with Black to move -> dist 6 <= 5+1 -> inside!
    expect(isKingInPawnSquare('8/8/8/8/8/8/2k4P/K7 b - - 0 1', 'black', 'h2')).toBe(true)
  })

  it('works for White defending against a Black passed pawn', () => {
    // Black pawn on a5 (4 steps to a1), White king on e4 (dist 4) -> inside even with Black to move
    expect(isKingInPawnSquare('7k/8/8/p7/4K3/8/8/8 b - - 0 1', 'white', 'a5')).toBe(true)
    // White king on f4 (dist 5) with Black to move -> outside
    expect(isKingInPawnSquare('7k/8/8/p7/5K2/8/8/8 b - - 0 1', 'white', 'a5')).toBe(false)
  })

  it('returns false for friendly pawns or invalid inputs', () => {
    expect(isKingInPawnSquare('8/8/8/2k5/7P/8/8/K7 w - - 0 1', 'white', 'h4')).toBe(false)
    expect(isKingInPawnSquare('invalid', 'black', 'h4')).toBe(false)
  })
})

describe('kingEdgeDistance', () => {
  it('computes exact distance from nearest edge', () => {
    expect(kingEdgeDistance('a1')).toBe(0)
    expect(kingEdgeDistance('e8')).toBe(0)
    expect(kingEdgeDistance('b2')).toBe(1)
    expect(kingEdgeDistance('g7')).toBe(1)
    expect(kingEdgeDistance('c3')).toBe(2)
    expect(kingEdgeDistance('d4')).toBe(3)
    expect(kingEdgeDistance('e5')).toBe(3)
    expect(kingEdgeDistance('xx')).toBe(0)
  })
})

describe('rookCutOffBox', () => {
  it('measures the bounding box shrinking as a rook or queen cuts off the enemy king', () => {
    const before = '8/8/8/4k3/8/8/8/R3K3 w - - 0 1'
    const afterCut = '8/8/8/4k3/R7/8/8/4K3 b - - 1 1'
    expect(rookCutOffBox(before, 'black')).toBe(49)
    expect(rookCutOffBox(afterCut, 'black')).toBe(28)
    expect(rookCutOffBox(afterCut, 'black')).toBeLessThan(rookCutOffBox(before, 'black'))
  })

  it('returns 64 when there are no attacking rooks or queens', () => {
    expect(rookCutOffBox('8/8/8/4k3/8/8/8/4K3 w - - 0 1', 'black')).toBe(64)
    expect(rookCutOffBox('invalid', 'black')).toBe(64)
  })
})

describe('explainEndgameHint', () => {
  it('detects immediate checkmate', () => {
    const res = explainEndgameHint({
      fen: '6k1/8/6K1/8/8/8/8/R7 w - - 0 1',
      bestUci: 'a1a8',
      goal: 'mate',
      color: 'white',
    })
    expect(res).toMatchObject({ kind: 'checkmate', piece: 'r', square: 'a8' })
  })

  it('detects pawn promotion', () => {
    const res = explainEndgameHint({
      fen: '8/4P2k/8/8/8/8/8/4K3 w - - 0 1',
      bestUci: 'e7e8q',
      goal: 'win',
      color: 'white',
    })
    expect(res).toMatchObject({ kind: 'promotes-pawn', piece: 'q', square: 'e8' })
  })

  it('explains spare pawn tempo d2d3 in the opposition curriculum lesson', () => {
    const lesson = lessonById('opposition')
    const res = explainEndgameHint({
      fen: lesson.fen,
      bestUci: 'd2d3',
      goal: lesson.goal,
      color: lesson.color,
    })
    expect(res).toMatchObject({ kind: 'takes-opposition', piece: 'p', square: 'd3' })
  })

  it('explains a king move taking direct opposition', () => {
    const res = explainEndgameHint({
      fen: '8/8/4k3/8/3K4/3P4/8/8 w - - 0 1',
      bestUci: 'd4e4',
      goal: 'win',
      color: 'white',
    })
    expect(res).toMatchObject({ kind: 'takes-opposition', piece: 'k', square: 'e4' })
  })

  it('does not call a king move opposition when rooks or other pieces are on the board', () => {
    const hint = explainEndgameHint({
      fen: '8/8/4k3/8/3K4/8/8/R6r w - - 0 1',
      bestUci: 'd4e4',
      goal: 'draw',
      color: 'white',
    })
    expect(hint?.kind).not.toBe('takes-opposition')

    const note = explainEndgameMoveFeedback({
      fenBefore: '8/8/4k3/8/3K4/8/8/R6r w - - 0 1',
      uci: 'd4e4',
      goal: 'draw',
      color: 'white',
      isGood: true,
    })
    expect(note?.kind).not.toBe('took-opposition')
  })

  it('explains entering the pawn square in the square-rule lesson (c5d5 and c5d6)', () => {
    const lesson = lessonById('square-rule')
    expect(
      explainEndgameHint({
        fen: lesson.fen,
        bestUci: 'c5d5',
        goal: lesson.goal,
        color: lesson.color,
      }),
    ).toMatchObject({ kind: 'enters-pawn-square', piece: 'k', square: 'd5', targetSquare: 'h4' })
    expect(
      explainEndgameHint({
        fen: lesson.fen,
        bestUci: 'c5d6',
        goal: lesson.goal,
        color: lesson.color,
      }),
    ).toMatchObject({ kind: 'enters-pawn-square', piece: 'k', square: 'd6', targetSquare: 'h4' })
  })

  it('explains cutting off the king in queen-mate, rook-mate, and lucena', () => {
    const qMate = lessonById('queen-mate')
    expect(
      explainEndgameHint({
        fen: qMate.fen,
        bestUci: 'd1d3',
        goal: qMate.goal,
        color: qMate.color,
      }),
    ).toMatchObject({ kind: 'cuts-off-king', piece: 'q', square: 'd3' })

    const rMate = lessonById('rook-mate')
    expect(
      explainEndgameHint({
        fen: rMate.fen,
        bestUci: 'a1a4',
        goal: rMate.goal,
        color: rMate.color,
      }),
    ).toMatchObject({ kind: 'cuts-off-king', piece: 'r', square: 'a4' })

    const lucena = lessonById('lucena')
    expect(
      explainEndgameHint({
        fen: lucena.fen,
        bestUci: 'c1c4',
        goal: lucena.goal,
        color: lucena.color,
      }),
    ).toMatchObject({ kind: 'cuts-off-king', piece: 'r', square: 'c4', rank: '4' })
  })

  it('explains checking from behind in a Philidor-style rook endgame', () => {
    // White pawn on d6, White king on e6, Black rook on a1 gives rear check Re1+
    const res = explainEndgameHint({
      fen: '4k3/8/3PK3/8/8/8/8/r7 b - - 0 1',
      bestUci: 'a1e1',
      goal: 'draw',
      color: 'black',
    })
    expect(res).toMatchObject({ kind: 'checks-from-behind', piece: 'r', square: 'e1' })
  })

  it('explains placing the rook behind a passed pawn', () => {
    // White passed pawn on d5, Black king on e7, White king on c5, White rook moves a1-d1 behind d5
    const res = explainEndgameHint({
      fen: '8/4k3/8/2KP4/8/8/8/R6r w - - 0 1',
      bestUci: 'a1d1',
      goal: 'win',
      color: 'white',
    })
    // Rd1 cuts off? Wait: e7 is file 4, a1 -> d1 tightens minF from 1 to 4, so test a position where rook doesn't shrink box:
    // White pawn on d5, Black king on a7, White rook on h1 -> d1 (maxF was 6, becomes 2 — shrinks box).
    // If White pawn on d5, Black king on d8 (same file d!), White rook on a1 -> d1: rf === kf so box doesn't shrink!
    const behind = explainEndgameHint({
      fen: '3k4/8/8/2KP4/8/8/8/R7 w - - 0 1',
      bestUci: 'a1d1',
      goal: 'win',
      color: 'white',
    })
    expect(behind).toMatchObject({
      kind: 'rook-behind-pawn',
      piece: 'r',
      square: 'd1',
      targetSquare: 'd5',
    })
    expect(res).not.toBeNull()
  })

  it('explains pushing the enemy king to the edge with a ladder check', () => {
    const res = explainEndgameHint({
      fen: '8/8/8/4k3/R7/8/8/4K2R w - - 0 1',
      bestUci: 'h1h5',
      goal: 'mate',
      color: 'white',
    })
    expect(res).toMatchObject({ kind: 'pushes-king-to-edge', piece: 'r', square: 'h5' })
  })

  it('explains pushing a passed pawn and clean material capture', () => {
    expect(
      explainEndgameHint({
        fen: '7k/8/8/3P4/8/8/8/4K3 w - - 0 1',
        bestUci: 'd5d6',
        goal: 'win',
        color: 'white',
      }),
    ).toMatchObject({ kind: 'pushes-passed-pawn', piece: 'p', square: 'd6' })

    expect(
      explainEndgameHint({
        fen: '4k3/8/8/3r4/8/8/8/3RK3 w - - 0 1',
        bestUci: 'd1d5',
        goal: 'win',
        color: 'white',
      }),
    ).toMatchObject({ kind: 'captures-material', piece: 'r', square: 'd5' })
  })

  it('explains activating the king', () => {
    expect(
      explainEndgameHint({
        fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
        bestUci: 'e1e2',
        goal: 'mate',
        color: 'white',
      }),
    ).toMatchObject({ kind: 'activates-king', piece: 'k', square: 'e2' })
  })

  it('falls back to improves-position for a quiet waiting move that does not shrink the box', () => {
    const philidor = lessonById('philidor')
    // From a6 to b6 cuts the b-file too; from b6 back to a6 is a pure waiting move on the 6th rank
    const res = explainEndgameHint({
      fen: '4k3/7R/1r6/3PK3/8/8/8/8 b - - 0 1',
      bestUci: 'b6a6',
      goal: philidor.goal,
      color: philidor.color,
    })
    expect(res).toMatchObject({ kind: 'improves-position', piece: 'r', square: 'a6' })
  })

  it('returns null for illegal moves', () => {
    expect(
      explainEndgameHint({
        fen: '8/8/8/4k3/8/8/8/4K3 w - - 0 1',
        bestUci: 'a1a8',
        goal: 'win',
        color: 'white',
      }),
    ).toBeNull()
  })
})

describe('explainEndgameMoveFeedback', () => {
  it('flags hanging a rook on a bad move', () => {
    const res = explainEndgameMoveFeedback({
      fenBefore: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
      uci: 'a1e1', // safe -> not hung; try moving next to enemy king e5:
      goal: 'mate',
      color: 'white',
      isGood: false,
    })
    expect(res).toBeNull()

    const hung = explainEndgameMoveFeedback({
      fenBefore: '8/8/8/4k3/8/8/8/4KR2 w - - 0 1',
      uci: 'f1f5',
      goal: 'mate',
      color: 'white',
      isGood: false,
    })
    expect(hung).toMatchObject({ kind: 'hung-piece', piece: 'r', square: 'f5' })
  })

  it('flags stalemate risk in winning/mating endgames', () => {
    // Black king on h8, White king on f6, White queen moves g5-g6 leaving Black 0 moves (stalemate)
    const stalemate = explainEndgameMoveFeedback({
      fenBefore: '7k/8/5K2/6Q1/8/8/8/8 w - - 0 1',
      uci: 'g5g6',
      goal: 'mate',
      color: 'white',
      isGood: false,
    })
    expect(stalemate).toMatchObject({ kind: 'stalemate-risk' })

    // Leaving only 1 legal square (Kg8) without checking
    const oneMove = explainEndgameMoveFeedback({
      fenBefore: '7k/8/6K1/8/8/8/5Q2/8 w - - 0 1',
      uci: 'f2a2',
      goal: 'mate',
      color: 'white',
      isGood: false,
    })
    expect(oneMove).toMatchObject({ kind: 'stalemate-risk' })
  })

  it('flags leaving the pawn square in square-rule', () => {
    const lesson = lessonById('square-rule')
    const res = explainEndgameMoveFeedback({
      fenBefore: lesson.fen,
      uci: 'c5b5',
      goal: lesson.goal,
      color: lesson.color,
      isGood: false,
    })
    expect(res).toMatchObject({ kind: 'left-pawn-square', targetSquare: 'h4' })
  })

  it('flags losing opposition in the opposition lesson', () => {
    const lesson = lessonById('opposition')
    const res = explainEndgameMoveFeedback({
      fenBefore: lesson.fen,
      uci: 'd4e4',
      goal: lesson.goal,
      color: lesson.color,
      isGood: false,
    })
    expect(res).toMatchObject({ kind: 'lost-opposition' })
  })

  it('flags blocking your own passed pawn on a bad move', () => {
    const res = explainEndgameMoveFeedback({
      fenBefore: '7k/8/8/3P4/8/8/8/R3K3 w - - 0 1',
      uci: 'a1d1', // not blocking
      goal: 'win',
      color: 'white',
      isGood: false,
    })
    expect(res).toBeNull()

    const blocked = explainEndgameMoveFeedback({
      fenBefore: '7k/8/8/3P4/8/8/8/3RK3 w - - 0 1',
      uci: 'd1d6', // illegal because d5 blocks d1-d6; place rook on a6 -> d6!
      goal: 'win',
      color: 'white',
      isGood: false,
    })
    expect(blocked).toBeNull()

    const blockedValid = explainEndgameMoveFeedback({
      fenBefore: '7k/8/R7/3P4/8/8/8/4K3 w - - 0 1',
      uci: 'a6d6',
      goal: 'win',
      color: 'white',
      isGood: false,
    })
    expect(blockedValid).toMatchObject({
      kind: 'blocked-passed-pawn',
      piece: 'r',
      square: 'd6',
      targetSquare: 'd5',
    })
  })

  it('praises good endgame moves concretely', () => {
    const opp = lessonById('opposition')
    expect(
      explainEndgameMoveFeedback({
        fenBefore: opp.fen,
        uci: 'd2d3',
        goal: opp.goal,
        color: opp.color,
        isGood: true,
      }),
    ).toMatchObject({ kind: 'took-opposition' })

    const sq = lessonById('square-rule')
    expect(
      explainEndgameMoveFeedback({
        fenBefore: sq.fen,
        uci: 'c5d5',
        goal: sq.goal,
        color: sq.color,
        isGood: true,
      }),
    ).toMatchObject({ kind: 'entered-pawn-square', targetSquare: 'h4' })

    expect(
      explainEndgameMoveFeedback({
        fenBefore: '7k/8/8/3P4/8/8/8/4K3 w - - 0 1',
        uci: 'd5d6',
        goal: 'win',
        color: 'white',
        isGood: true,
      }),
    ).toMatchObject({ kind: 'pushed-passed-pawn', square: 'd6' })

    const rMate = lessonById('rook-mate')
    expect(
      explainEndgameMoveFeedback({
        fenBefore: rMate.fen,
        uci: 'a1a4',
        goal: rMate.goal,
        color: rMate.color,
        isGood: true,
      }),
    ).toMatchObject({ kind: 'cut-off-king', piece: 'r', square: 'a4' })

    expect(
      explainEndgameMoveFeedback({
        fenBefore: rMate.fen,
        uci: 'e1e2',
        goal: rMate.goal,
        color: rMate.color,
        isGood: true,
      }),
    ).toMatchObject({ kind: 'activated-king', piece: 'k', square: 'e2' })
  })
})
