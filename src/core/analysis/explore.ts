import { Chess, type PieceSymbol, type Square } from 'chess.js'
import type { Replay } from '../games/replay'
import type { PositionRequest } from './analyzeGame'
import { describeMove, type LineStep } from './explainMove'

/** State for the free What-If / Sandbox exploration branch off the main game. */
export interface ExploreBranch {
  anchorPly: number
  anchorFen: string
  anchorMovesUci: string[]
  steps: LineStep[]
  /** 0 = anchor position, 1..steps.length = after steps[cursor - 1]. */
  cursor: number
}

/** Validates and simulates a single move from `from` to `to` on `fen` (defaults promotion to queen). */
export function tryPlayExploreMove(
  fen: string,
  from: string,
  to: string,
  promotion: PieceSymbol = 'q',
): LineStep | null {
  try {
    const chess = new Chess(fen)
    const move = chess.move({ from, to, promotion })
    const details = describeMove(fen, move.lan)
    if (!details) return null
    return { fenBefore: fen, fenAfter: details.fenAfter, move: details }
  } catch {
    return null
  }
}

/** All legal destination squares from `square` in `fen`. */
export function legalTargetsFrom(fen: string, square: string): string[] {
  try {
    return new Chess(fen).moves({ square: square as Square, verbose: true }).map((m) => m.to)
  } catch {
    return []
  }
}

/** Starts a new What-If exploration branch from `anchorPly` of `replay` with `firstStep`. */
export function createExploreBranch(
  replay: Replay,
  anchorPly: number,
  firstStep: LineStep,
): ExploreBranch {
  const clamped = Math.max(0, Math.min(replay.moves.length, anchorPly))
  const anchorFen = clamped === 0 ? replay.startFen : replay.moves[clamped - 1]!.fen
  const anchorMovesUci = replay.moves.slice(0, clamped).map((m) => m.uci)
  return {
    anchorPly: clamped,
    anchorFen,
    anchorMovesUci,
    steps: [firstStep],
    cursor: 1,
  }
}

/** Creates an exploration branch seeded with existing steps (e.g. from a PV preview). */
export function createExploreFromSteps(
  replay: Replay,
  anchorPly: number,
  priorSteps: readonly LineStep[],
  nextStep?: LineStep | null,
): ExploreBranch {
  const clamped = Math.max(0, Math.min(replay.moves.length, anchorPly))
  const anchorFen = clamped === 0 ? replay.startFen : replay.moves[clamped - 1]!.fen
  const anchorMovesUci = replay.moves.slice(0, clamped).map((m) => m.uci)
  const steps = nextStep ? [...priorSteps, nextStep] : [...priorSteps]
  return {
    anchorPly: clamped,
    anchorFen,
    anchorMovesUci,
    steps,
    cursor: steps.length,
  }
}

/**
 * Appends `step` at `branch.cursor`. If `step` already matches the next step in the branch,
 * advances the cursor without discarding the existing tail; otherwise replaces the tail.
 */
export function appendExploreStep(branch: ExploreBranch, step: LineStep): ExploreBranch {
  const existingNext = branch.steps[branch.cursor]
  if (existingNext && existingNext.move.uci === step.move.uci) {
    return { ...branch, cursor: branch.cursor + 1 }
  }
  const nextSteps = [...branch.steps.slice(0, branch.cursor), step]
  return { ...branch, steps: nextSteps, cursor: nextSteps.length }
}

/** Appends a sequence of steps (e.g. clicking a move inside a Stockfish PV line) at `branch.cursor`. */
export function appendExploreLine(
  branch: ExploreBranch,
  lineSteps: readonly LineStep[],
): ExploreBranch {
  let next = branch
  for (const step of lineSteps) {
    next = appendExploreStep(next, step)
  }
  return next
}

/** Moves the cursor within an explore branch, clamped to `0..steps.length`. */
export function stepExplore(branch: ExploreBranch, nextCursor: number): ExploreBranch {
  const clamped = Math.max(0, Math.min(branch.steps.length, nextCursor))
  return clamped === branch.cursor ? branch : { ...branch, cursor: clamped }
}

/** Returns the FEN currently displayed in `branch`. */
export function exploreCurrentFen(branch: ExploreBranch): string {
  if (branch.cursor <= 0) return branch.anchorFen
  return branch.steps[branch.cursor - 1]?.fenAfter ?? branch.anchorFen
}

/** Returns the last move played up to `branch.cursor`, or null when at `cursor === 0`. */
export function exploreLastMove(branch: ExploreBranch): { from: string; to: string } | null {
  if (branch.cursor <= 0) return null
  const step = branch.steps[branch.cursor - 1]
  return step ? { from: step.move.from, to: step.move.to } : null
}

/** Builds a UCI `PositionRequest` from `startFen` through `branch.cursor`. */
export function buildExplorePositionRequest(
  startFen: string,
  branch: ExploreBranch,
): PositionRequest {
  const exploreUcis = branch.steps.slice(0, branch.cursor).map((s) => s.move.uci)
  return {
    startFen,
    moves: [...branch.anchorMovesUci, ...exploreUcis],
    fen: exploreCurrentFen(branch),
  }
}
