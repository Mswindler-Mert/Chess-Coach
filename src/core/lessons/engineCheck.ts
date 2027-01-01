import { Chess } from 'chess.js'
import { terminalEval, type PositionRequest } from '../analysis/analyzeGame'
import { CLASS_THRESHOLDS } from '../analysis/classify'
import { MATERIAL_SWING, materialBalance } from '../analysis/motifs'
import type { Score } from '../analysis/types'
import { winPercent } from '../analysis/winPercent'
import type { Color } from '../games/model'
import { ACCEPT_MARGIN } from '../training/puzzles'
import { sideOf, type ExpandedBranch, type ExpandedLesson } from './expand'
import { otherColor, type LessonRole, type Soundness } from './types'

/** The bait must cost the defender at least this much win%. */
export const BAIT_MIN_LOSS = CLASS_THRESHOLDS.mistake
/** Setup moves of the trap side: from here on the trap is a gamble… */
export const RISKY_LOSS = ACCEPT_MARGIN
/** …and from here on simply a bad move. */
export const UNSOUND_LOSS = CLASS_THRESHOLDS.mistake
/** Without mate or won material, the punishment must at least end this well for the trap side. */
export const PUNISH_WIN = 75

export type LessonEvaluator = (request: PositionRequest) => Promise<{ score: Score }>

/** One engine-checked move, for the report a human reads before publishing. */
export interface CheckedMove {
  path: string
  san: string
  side: Color
  /** Win% the mover gave away. */
  loss: number
  /** Trap side's win% after the move. */
  trapWin: number
}

export interface BranchCheck {
  id: string
  role: LessonRole
  errors: string[]
  /** Index of the first move with a problem. Null when there is none, or only with the line's end. */
  failedAt: number | null
}

export interface EngineCheck {
  /** Problems in the setup; these fail the whole lesson. */
  setupErrors: string[]
  branches: BranchCheck[]
  soundness: Soundness
  moves: CheckedMove[]
}

const SOUNDNESS_ORDER: readonly Soundness[] = ['sound', 'risky', 'unsound']

/** Whether `declared` makes the trap look better than the engine found. */
export const isTooRosy = (declared: Soundness, found: Soundness): boolean =>
  SOUNDNESS_ORDER.indexOf(declared) < SOUNDNESS_ORDER.indexOf(found)

/**
 * Asks the engine whether the lesson teaches good chess: the bait really is a mistake, every move
 * the user is told to play is (nearly) the best one, and the punishment really wins something.
 */
export async function checkWithEngine(
  lesson: ExpandedLesson,
  trapSide: Color,
  evaluate: LessonEvaluator,
): Promise<EngineCheck> {
  const defender = otherColor(trapSide)
  const cache = new Map<string, number>()
  const moves: CheckedMove[] = []

  /** Win% of the side to move. */
  async function winAt(fen: string, ucis: readonly string[]): Promise<number> {
    const key = `${fen}|${ucis.join(' ')}`
    const known = cache.get(key)
    if (known !== undefined) return known
    const terminal = terminalEval(fen)
    const { score } =
      terminal ?? (await evaluate({ startFen: lesson.startFen, moves: [...ucis], fen }))
    const win = winPercent(score)
    cache.set(key, win)
    return win
  }

  /** Win% lost by playing `san` in `fen`. */
  async function lossOf(fen: string, ucis: readonly string[], san: string) {
    const chess = new Chess(fen)
    const before = await winAt(fen, ucis)
    const move = chess.move(san)
    const after = 100 - (await winAt(chess.fen(), [...ucis, move.lan]))
    return { loss: Math.max(0, before - after), after }
  }

  async function checkMoves(
    steps: ExpandedBranch['steps'],
    prior: readonly string[],
    path: string,
    judge: (loss: number, side: Color, index: number) => string | null,
  ): Promise<{ errors: string[]; failedAt: number | null }> {
    const errors: string[] = []
    let failedAt: number | null = null
    const played = [...prior]
    for (const [i, step] of steps.entries()) {
      const at = `${path}[${i}] ${step.san}`
      const { loss, after } = await lossOf(step.fenBefore, played, step.san)
      moves.push({
        path: `${path}[${i}]`,
        san: step.san,
        side: step.side,
        loss,
        trapWin: step.side === trapSide ? after : 100 - after,
      })
      const problem = judge(loss, step.side, i)
      if (problem) errors.push(`${at}: ${problem} (loses ${loss.toFixed(0)}%)`)
      for (const san of step.move.acceptAlso ?? []) {
        const other = await lossOf(step.fenBefore, played, san)
        if (other.loss > ACCEPT_MARGIN) {
          errors.push(`${at}: ${san} is not as good (loses ${other.loss.toFixed(0)}%)`)
        }
      }
      for (const san of Object.keys(step.move.wrongMoves ?? {})) {
        const other = await lossOf(step.fenBefore, played, san)
        if (other.loss <= ACCEPT_MARGIN) {
          errors.push(`${at}: ${san} is called wrong but loses only ${other.loss.toFixed(0)}%`)
        }
      }
      if (errors.length > 0) failedAt ??= i
      played.push(step.uci)
    }
    return { errors, failedAt }
  }

  const setupUcis = lesson.setup.map((s) => s.uci)
  const { errors: setupErrors } = await checkMoves(lesson.setup, [], 'setup', () => null)
  const worstTrapMove = Math.max(0, ...moves.filter((m) => m.side === trapSide).map((m) => m.loss))
  const soundness: Soundness =
    worstTrapMove >= UNSOUND_LOSS ? 'unsound' : worstTrapMove > RISKY_LOSS ? 'risky' : 'sound'

  const branches: BranchCheck[] = []
  for (const [i, item] of lesson.attack.entries()) {
    const { errors, failedAt } = await checkMoves(
      item.steps,
      setupUcis,
      `attack[${i}]`,
      (loss, side, index) => {
        if (index === 0) return loss < BAIT_MIN_LOSS ? 'the bait is not a real mistake' : null
        return side === trapSide && loss > ACCEPT_MARGIN
          ? 'the punishment is not the best move'
          : null
      },
    )
    const last = item.steps.at(-1)
    if (last) {
      const win = await winAt(last.fenAfter, [...setupUcis, ...item.steps.map((s) => s.uci)])
      const trapWin = sideOf(last.fenAfter) === trapSide ? win : 100 - win
      const swing =
        (materialBalance(last.fenAfter) - materialBalance(item.steps[0]!.fenBefore)) *
        (trapSide === 'white' ? 1 : -1)
      const matedDefender = last.mate && last.side === trapSide
      const wonMaterial = swing >= MATERIAL_SWING && trapWin >= 50
      if (!matedDefender && !wonMaterial && trapWin < PUNISH_WIN) {
        errors.push(
          `attack[${i}]: the punishment ends without a real gain (${trapWin.toFixed(0)}%)`,
        )
      }
    }
    branches.push({ id: item.branch.id, role: 'attack', errors, failedAt })
  }
  for (const [i, item] of lesson.refute.entries()) {
    const { errors, failedAt } = await checkMoves(
      item.steps,
      setupUcis.slice(0, item.fromPly),
      `refute[${i}]`,
      (loss, side) => {
        if (side === defender) {
          return loss > ACCEPT_MARGIN ? 'the answer is not the best move' : null
        }
        // A defence that only works because the other side blunders proves nothing.
        return loss >= BAIT_MIN_LOSS ? 'the other side blunders here' : null
      },
    )
    branches.push({ id: item.branch.id, role: 'refute', errors, failedAt })
  }
  return { setupErrors, branches, soundness, moves }
}

/** All problems of a check in one list. */
export const engineErrors = (check: EngineCheck): string[] => [
  ...check.setupErrors,
  ...check.branches.flatMap((b) => b.errors),
]
