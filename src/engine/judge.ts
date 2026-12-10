import { terminalEval } from '../core/analysis/analyzeGame'
import type { Score } from '../core/analysis/types'
import {
  attemptPosition,
  checkAnswer,
  type AnswerResult,
  type Puzzle,
} from '../core/training/puzzles'
import { getSharedEngine } from './shared'

export interface JudgeOutcome extends AnswerResult {
  /** Engine score from the opponent's perspective after the attempt (null when exact). */
  attemptScore: Score | null
  /** Principal variation starting with the attempted move (UCI). */
  attemptPvUci: string[]
}

/**
 * Judges a puzzle attempt. The engine's own move is accepted at once; any other move is searched
 * (in the worker) to the same depth as the analysis and accepted if it is nearly as good.
 */
export async function judgeAttempt(
  puzzle: Puzzle,
  uci: string,
  fenAfter: string,
  depth: number,
): Promise<JudgeOutcome> {
  if (uci === puzzle.solution.uci) {
    return {
      ...checkAnswer(puzzle, uci, null),
      attemptScore: null,
      attemptPvUci: puzzle.solutionPvUci.length > 0 ? puzzle.solutionPvUci : [puzzle.solution.uci],
    }
  }
  const terminal = terminalEval(fenAfter)
  if (terminal) {
    return {
      ...checkAnswer(puzzle, uci, terminal.score),
      attemptScore: terminal.score,
      attemptPvUci: [uci],
    }
  }
  const engine = await getSharedEngine()
  const result = await engine.evaluate(attemptPosition(puzzle, uci, fenAfter), {
    depth,
    priority: 'interactive',
    maxTimeMs: 2000,
  })
  return {
    ...checkAnswer(puzzle, uci, result.score),
    attemptScore: result.score,
    attemptPvUci: [uci, ...result.pv].slice(0, 6),
  }
}
