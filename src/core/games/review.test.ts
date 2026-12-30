import { describe, expect, it } from 'vitest'
import type { GameAnalysis, MoveAnalysis, PositionEval } from '../analysis/types'
import type { ReplayMove } from './replay'
import { buildReviewMoves, clampPly, initialReviewPly, nextMistakePly } from './review'

function replayMove(san: string, uci: string, fen: string): ReplayMove {
  return {
    san,
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    uci,
    piece: 'p',
    capture: false,
    castle: false,
    fen,
    clockSeconds: null,
  }
}

function analysedMove(
  ply: number,
  color: 'white' | 'black',
  moveClass: MoveAnalysis['moveClass'],
): MoveAnalysis {
  return {
    ply,
    color,
    uci: 'e2e4',
    san: 'e4',
    winBefore: 50,
    winAfter: 50,
    loss: 0,
    moveClass,
    phase: 'opening',
  }
}

function positionEval(bestMove: string | null): PositionEval {
  return { score: { type: 'cp', value: 0 }, bestMove, pv: bestMove ? [bestMove] : [], depth: 12 }
}

describe('buildReviewMoves', () => {
  const sampleReplay = {
    moves: [
      replayMove('e4', 'e2e4', 'fen-1'),
      replayMove('e5', 'e7e5', 'fen-2'),
      replayMove('Qh5', 'd1h5', 'fen-3'),
    ],
  }
  const sampleAnalysis: Pick<GameAnalysis, 'moves' | 'positions'> = {
    moves: [
      analysedMove(1, 'white', 'best'),
      analysedMove(2, 'black', 'good'),
      analysedMove(3, 'white', 'blunder'),
    ],
    positions: [
      positionEval('e2e4'),
      positionEval('c7c5'),
      positionEval('g1f3'),
      positionEval(null),
    ],
  }

  it('merges replay moves, move classes, ownership and best moves', () => {
    expect(buildReviewMoves(sampleReplay, sampleAnalysis, 'black')).toEqual([
      {
        ply: 1,
        san: 'e4',
        uci: 'e2e4',
        byUser: false,
        moveClass: 'best',
        fen: 'fen-1',
        bestUci: 'e2e4',
      },
      {
        ply: 2,
        san: 'e5',
        uci: 'e7e5',
        byUser: true,
        moveClass: 'good',
        fen: 'fen-2',
        bestUci: 'c7c5',
      },
      {
        ply: 3,
        san: 'Qh5',
        uci: 'd1h5',
        byUser: false,
        moveClass: 'blunder',
        fen: 'fen-3',
        bestUci: 'g1f3',
      },
    ])
  })

  it('returns an empty list when replay is missing', () => {
    expect(buildReviewMoves(null, sampleAnalysis, 'white')).toEqual([])
  })

  it('truncates safely when replay and analysis lengths differ', () => {
    const shortReplay = { moves: sampleReplay.moves.slice(0, 1) }
    expect(buildReviewMoves(shortReplay, sampleAnalysis, 'white')).toHaveLength(1)

    const shortAnalysis = {
      moves: sampleAnalysis.moves.slice(0, 2),
      positions: sampleAnalysis.positions.slice(0, 1),
    }
    const merged = buildReviewMoves(sampleReplay, shortAnalysis, 'white')
    expect(merged).toHaveLength(2)
    expect(merged[0]?.bestUci).toBe('e2e4')
    expect(merged[1]?.bestUci).toBeNull()
  })
})

describe('clampPly', () => {
  it('keeps plies inside 0..moveCount', () => {
    expect(clampPly(-5, 10)).toBe(0)
    expect(clampPly(0, 10)).toBe(0)
    expect(clampPly(6, 10)).toBe(6)
    expect(clampPly(25, 10)).toBe(10)
    expect(clampPly(3, 0)).toBe(0)
    expect(clampPly(Number.NaN, 10)).toBe(0)
  })
})

describe('initialReviewPly', () => {
  it('restores the remembered ply, clamped to the game length', () => {
    expect(initialReviewPly(7, [{ ply: 3 }, { ply: 9 }], 20)).toBe(7)
    expect(initialReviewPly(0, [{ ply: 3 }], 20)).toBe(0)
    expect(initialReviewPly(40, [{ ply: 3 }], 20)).toBe(20)
    expect(initialReviewPly(-2, [{ ply: 3 }], 20)).toBe(0)
  })

  it('opens on the first mistake in the game when nothing is remembered', () => {
    expect(initialReviewPly(undefined, [{ ply: 12 }, { ply: 5 }, { ply: 18 }], 20)).toBe(5)
  })

  it('opens on the final move when there are no mistakes', () => {
    expect(initialReviewPly(undefined, [], 20)).toBe(20)
    expect(initialReviewPly(undefined, [], 0)).toBe(0)
  })
})

describe('nextMistakePly', () => {
  it('advances to the next mistake and wraps around after the last', () => {
    const mistakes = [{ ply: 5 }, { ply: 12 }, { ply: 18 }]
    expect(nextMistakePly(0, mistakes, 20)).toBe(5)
    expect(nextMistakePly(5, mistakes, 20)).toBe(12)
    expect(nextMistakePly(9, mistakes, 20)).toBe(12)
    expect(nextMistakePly(12, mistakes, 20)).toBe(18)
    expect(nextMistakePly(18, mistakes, 20)).toBe(5)
    expect(nextMistakePly(20, mistakes, 20)).toBe(5)
  })

  it('returns null on a single mistake when already viewing it, otherwise jumps to it', () => {
    const single = [{ ply: 8 }]
    expect(nextMistakePly(8, single, 20)).toBeNull()
    expect(nextMistakePly(0, single, 20)).toBe(8)
    expect(nextMistakePly(15, single, 20)).toBe(8)
  })

  it('returns null when there are no mistakes or no moves', () => {
    expect(nextMistakePly(5, [], 20)).toBeNull()
    expect(nextMistakePly(0, [{ ply: 4 }], 0)).toBeNull()
  })
})
