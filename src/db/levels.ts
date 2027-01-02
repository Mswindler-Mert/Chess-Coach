import { checkpointsPassed, openingLinesKnown } from '../core/levels/levels'
import type { PackStats } from '../core/pack/session'
import { getEndgameProgress } from './endgames'
import { getGuideProgress, OPENING_KNOWN_KEY } from './openings'
import { loadPackStats } from './pack'

export interface Levels {
  puzzles: PackStats
  endgame: PackStats
  /** Basic endgame lessons won without a hint. */
  checkpoints: number
  /** Opening lines played from memory. */
  openingLines: number
}

/** Where the user stands in each section. The sections move on their own. */
export async function loadLevels(username: string): Promise<Levels> {
  const [puzzles, endgame, lessons, known] = await Promise.all([
    loadPackStats(username),
    loadPackStats(username, 'endgame'),
    getEndgameProgress(),
    getGuideProgress(OPENING_KNOWN_KEY),
  ])
  return {
    puzzles,
    endgame,
    checkpoints: checkpointsPassed(lessons),
    openingLines: openingLinesKnown(known),
  }
}
