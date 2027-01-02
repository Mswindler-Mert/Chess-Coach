import { CURRICULUM } from '../endgames/curriculum'
import { OPENING_LINES_TOTAL } from '../openings/counts'

/** New puzzles solved without help that make up one level. */
export const SOLVES_PER_LEVEL = 5

/**
 * How far below the user's rating new puzzles are picked. By the Elo formula a puzzle 190 points
 * lower is solved about 75% of the time, while one at the same rating is solved 50% of the time.
 */
export const EASIER_BY = 190

/** Each section has its own level and rating. */
export type PuzzleTrack = 'puzzles' | 'endgame'

export interface Level {
  /** Starts at 1 and never goes down, because solved puzzles are never taken back. */
  level: number
  /** Solved puzzles inside this level, 0 to `SOLVES_PER_LEVEL - 1`. */
  into: number
}

export function levelOf(solved: number): Level {
  const count = Number.isFinite(solved) ? Math.max(0, Math.floor(solved)) : 0
  return { level: 1 + Math.floor(count / SOLVES_PER_LEVEL), into: count % SOLVES_PER_LEVEL }
}

/** The puzzle rating to look for, given the user's rating. */
export function targetPuzzleRating(rating: number): number {
  return rating - EASIER_BY
}

/** Basic endgame lessons won without a hint: the checkpoints of the endgame section. */
export function checkpointsPassed(
  progress: Readonly<Record<string, { solved: boolean } | undefined>>,
): number {
  return CURRICULUM.filter((lesson) => progress[lesson.id]?.solved).length
}

/** Opening lines played from memory. There are only so many lines, so this is a count, not a level. */
export function openingLinesKnown(known: Readonly<Record<string, boolean>>): number {
  return Math.min(OPENING_LINES_TOTAL, Object.values(known).filter(Boolean).length)
}
