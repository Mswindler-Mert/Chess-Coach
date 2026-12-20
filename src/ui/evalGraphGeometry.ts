import type { MoveAnalysis, Phase } from '../core/analysis/types'

export const EVAL_GRAPH_WIDTH = 640
export const EVAL_GRAPH_HEIGHT = 96
export const EVAL_GRAPH_PAD = 4

export interface PhaseBand {
  phase: Phase
  startPly: number
  endPly: number
  x: number
  width: number
}

export interface BranchDiamond {
  ply: number
  count: number
  cx: number
  cy: number
  points: string
}

export function evalGraphX(ply: number, lastPly: number): number {
  const safeLast = Math.max(1, lastPly)
  const clamped = Math.max(0, Math.min(safeLast, ply))
  return EVAL_GRAPH_PAD + (clamped / safeLast) * (EVAL_GRAPH_WIDTH - 2 * EVAL_GRAPH_PAD)
}

export function evalGraphY(win: number): number {
  const clamped = Math.max(0, Math.min(100, win))
  return EVAL_GRAPH_PAD + (1 - clamped / 100) * (EVAL_GRAPH_HEIGHT - 2 * EVAL_GRAPH_PAD)
}

/**
 * Computes contiguous SVG background bands for Opening, Middlegame, and Endgame phases
 * from `moves`, spanning `[0, lastPly]` cleanly without gaps or overlaps.
 */
export function computePhaseBands(
  moves: readonly Pick<MoveAnalysis, 'ply' | 'phase'>[],
  lastPly: number,
): PhaseBand[] {
  if (moves.length === 0 || lastPly <= 0) return []
  const ordered = [...moves]
    .filter((m) => m.ply >= 1 && m.ply <= lastPly)
    .sort((a, b) => a.ply - b.ply)
  if (ordered.length === 0) return []

  const raw: { phase: Phase; startPly: number; endPly: number }[] = []
  for (const move of ordered) {
    const prev = raw[raw.length - 1]
    if (!prev) {
      raw.push({ phase: move.phase, startPly: 0, endPly: move.ply })
    } else if (prev.phase === move.phase) {
      prev.endPly = move.ply
    } else {
      raw.push({ phase: move.phase, startPly: prev.endPly, endPly: move.ply })
    }
  }

  const lastBand = raw[raw.length - 1]
  if (lastBand && lastBand.endPly < lastPly) {
    lastBand.endPly = lastPly
  }

  return raw
    .map((band) => {
      const x1 = evalGraphX(band.startPly, lastPly)
      const x2 = evalGraphX(band.endPly, lastPly)
      return {
        ...band,
        x: x1,
        width: Math.max(0, x2 - x1),
      }
    })
    .filter((band) => band.width > 0)
}

/**
 * Computes SVG diamond marker geometry for each `anchorPly` where the user has opened a What-If
 * variation branch.
 */
export function computeBranchDiamonds(
  wins: readonly number[],
  branchPlies: ReadonlySet<number> | readonly number[] | undefined,
  branchCounts?: Readonly<Record<number, number>>,
  radius = 5,
): BranchDiamond[] {
  if (!branchPlies) return []
  const lastPly = Math.max(1, wins.length - 1)
  const unique = new Set<number>()
  for (const ply of branchPlies) {
    if (Number.isInteger(ply) && ply >= 0 && ply <= lastPly) {
      unique.add(ply)
    }
  }
  const sorted = [...unique].sort((a, b) => a - b)
  return sorted.map((ply) => {
    const cx = evalGraphX(ply, lastPly)
    const cy = evalGraphY(wins[ply] ?? 50)
    const points = `${cx},${cy - radius} ${cx + radius},${cy} ${cx},${cy + radius} ${cx - radius},${cy}`
    const count = Math.max(1, branchCounts?.[ply] ?? 1)
    return { ply, count, cx, cy, points }
  })
}
