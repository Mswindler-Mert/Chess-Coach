import type { Color } from '../games/model'
import type { MoveAnalysis } from './types'

/** How many key moments the game review lists. */
export const KEY_MOMENTS = 3

const ERRORS = new Set(['inaccuracy', 'mistake', 'blunder'])

/**
 * The moves where `color` lost the most (inaccuracies and worse), at most `limit` of them,
 * in game order — "where the game was lost".
 */
export function keyMoments(
  moves: readonly MoveAnalysis[],
  color: Color,
  limit = KEY_MOMENTS,
): MoveAnalysis[] {
  return moves
    .filter((m) => m.color === color && ERRORS.has(m.moveClass))
    .sort((a, b) => b.loss - a.loss || a.ply - b.ply)
    .slice(0, limit)
    .sort((a, b) => a.ply - b.ply)
}

/** Returns the ply of the next critical moment strictly after `currentPly`, or null if none. */
export function nextCriticalPly(
  moments: readonly Pick<MoveAnalysis, 'ply'>[],
  currentPly: number,
): number | null {
  let best: number | null = null
  for (const m of moments) {
    if (m.ply > currentPly && (best === null || m.ply < best)) best = m.ply
  }
  return best
}

/** Returns the ply of the previous critical moment strictly before `currentPly`, or null if none. */
export function prevCriticalPly(
  moments: readonly Pick<MoveAnalysis, 'ply'>[],
  currentPly: number,
): number | null {
  let best: number | null = null
  for (const m of moments) {
    if (m.ply < currentPly && (best === null || m.ply > best)) best = m.ply
  }
  return best
}
