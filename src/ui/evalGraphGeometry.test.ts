import { describe, expect, it } from 'vitest'
import {
  computeBranchDiamonds,
  computePhaseBands,
  EVAL_GRAPH_PAD,
  EVAL_GRAPH_WIDTH,
  evalGraphX,
  evalGraphY,
} from './evalGraphGeometry'

describe('evalGraphGeometry', () => {
  it('computes contiguous phase bands across opening, middlegame, and endgame', () => {
    const moves = [
      { ply: 1, phase: 'opening' as const },
      { ply: 2, phase: 'opening' as const },
      { ply: 3, phase: 'middlegame' as const },
      { ply: 4, phase: 'middlegame' as const },
      { ply: 5, phase: 'endgame' as const },
      { ply: 6, phase: 'endgame' as const },
    ]
    const bands = computePhaseBands(moves, 6)
    expect(bands.map((b) => [b.phase, b.startPly, b.endPly])).toEqual([
      ['opening', 0, 2],
      ['middlegame', 2, 4],
      ['endgame', 4, 6],
    ])
    expect(bands[0]!.x).toBeCloseTo(EVAL_GRAPH_PAD, 5)
    expect(bands[0]!.x + bands[0]!.width).toBeCloseTo(bands[1]!.x, 5)
    expect(bands[1]!.x + bands[1]!.width).toBeCloseTo(bands[2]!.x, 5)
    expect(bands[2]!.x + bands[2]!.width).toBeCloseTo(EVAL_GRAPH_WIDTH - EVAL_GRAPH_PAD, 5)
  })

  it('returns empty phase bands when there are no moves or lastPly is 0', () => {
    expect(computePhaseBands([], 10)).toEqual([])
    expect(computePhaseBands([{ ply: 1, phase: 'opening' }], 0)).toEqual([])
  })

  it('computes deduplicated, sorted SVG diamond markers for valid variation anchor plies', () => {
    const wins = [50, 55, 45, 70, 30]
    const diamonds = computeBranchDiamonds(wins, [3, 1, 3, -1, 99], { 1: 2, 3: 1 }, 5)
    expect(diamonds.map((d) => d.ply)).toEqual([1, 3])
    expect(diamonds[0]!.count).toBe(2)
    expect(diamonds[1]!.count).toBe(1)
    expect(diamonds[0]!.cx).toBeCloseTo(evalGraphX(1, 4), 5)
    expect(diamonds[0]!.cy).toBeCloseTo(evalGraphY(55), 5)
    expect(diamonds[0]!.points.split(' ')).toHaveLength(4)
  })

  it('returns empty diamond list when branchPlies is undefined', () => {
    expect(computeBranchDiamonds([50, 55], undefined)).toEqual([])
  })
})
