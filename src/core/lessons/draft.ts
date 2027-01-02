import { Chess } from 'chess.js'
import type { PositionRequest } from '../analysis/analyzeGame'
import { winPercent } from '../analysis/winPercent'
import type { Color } from '../games/model'
import type { BilingualText } from '../openings/guides'
import { ACCEPT_MARGIN } from '../training/puzzles'
import type { CheckedMove, LessonEvaluator } from './engineCheck'
import {
  canonicalSan,
  expandAny,
  lessonContentHash,
  type ExpandedBranch,
  type ExpandedLesson,
  type ExpandedPlan,
  type LessonStep,
} from './expand'
import { readAnyLesson } from './schema'
import { checkNotes, plainNote } from './textCheck'
import {
  otherColor,
  type Lesson,
  type LessonBranch,
  type LessonDraft,
  type LessonMove,
  type PlanDraft,
} from './types'
import { checkLessonFile } from './verify'

// Steps that traps (`curate.ts`) and plans (`curatePlan.ts`) share on the way to a lesson.

export type Outcome<T> = { ok: true; value: T } | { ok: false; errors: string[] }

export interface CurationEngine {
  name: string
  depth: number
  evaluate: LessonEvaluator
  /** The engine's few best moves, in UCI notation. */
  candidates: (request: PositionRequest) => Promise<string[]>
}

export interface CurationOptions {
  promptVersion: number
  /** "YYYY-MM-DD" */
  today: string
}

export interface CuratedLesson {
  lesson: Lesson
  /** What was left out on the way, for the person who approves the lesson. */
  dropped: string[]
  /** Titles of a plan's lines that are not in the lesson; its texts may still speak of them. */
  leftOut: string[]
  /** Notes that did not match the board and were replaced. */
  replaced: string[]
  moves: CheckedMove[]
}

/** Plays moves and writes them the standard way, up to the first impossible one. */
export function playLegal(
  startFen: string,
  moves: readonly LessonMove[],
): { played: LessonMove[]; problem: string | null } {
  const chess = new Chess(startFen)
  const played: LessonMove[] = []
  for (const move of moves) {
    const fen = chess.fen()
    const san = canonicalSan(fen, move.san)
    if (!san) return { played, problem: `${move.san} is not legal in ${fen}` }
    chess.move(san)
    played.push({ ...move, san })
  }
  return { played, problem: null }
}

/** How many moves two lines share from the start. */
export function sharedLength(a: readonly LessonMove[], b: readonly LessonMove[]): number {
  let length = 0
  while (length < Math.min(a.length, b.length) && a[length]!.san === b[length]!.san) length++
  return length
}

/** The branches of a draft next to their played steps, with the side that learns from them. */
function groupsOf(
  draft: LessonDraft | PlanDraft,
  expanded: ExpandedLesson | ExpandedPlan,
): { name: string; learner: Color; branches: LessonBranch[]; items: ExpandedBranch[] }[] {
  if ('lines' in draft && 'lines' in expanded) {
    return [{ name: 'lines', learner: draft.side, branches: draft.lines, items: expanded.lines }]
  }
  if ('attack' in draft && 'attack' in expanded) {
    const { trapSide, attack, refute } = draft
    return [
      { name: 'attack', learner: trapSide, branches: attack, items: expanded.attack },
      { name: 'refute', learner: otherColor(trapSide), branches: refute, items: expanded.refute },
    ]
  }
  return []
}

/** Replaces notes that say something the board does not show with a plain true one. */
export function fixNotes<T extends LessonDraft | PlanDraft>(
  draft: T,
): Outcome<{ draft: T; replaced: string[] }> {
  const fixed = structuredClone(draft)
  const expanded = expandAny(fixed)
  if (!expanded.ok) return expanded
  const notes = new Map<string, { move: LessonMove; step: LessonStep }>()
  const add = (path: string, moves: LessonMove[], steps: readonly LessonStep[]) =>
    steps.forEach((step, i) => notes.set(`${path}[${i}].note`, { move: moves[i]!, step }))
  add('setup', fixed.setup, expanded.value.setup)
  for (const { name, branches, items } of groupsOf(fixed, expanded.value)) {
    branches.forEach((branch, b) => add(`${name}[${b}].moves`, branch.moves, items[b]!.steps))
  }
  const replaced: string[] = []
  for (const problem of checkNotes(expanded.value)) {
    const target = notes.get(problem.path)
    if (!target) continue
    const text: BilingualText = plainNote(target.step)
    if (target.move.note.tr !== text.tr) replaced.push(`${problem.path}: ${problem.message}`)
    target.move.note = text
  }
  return { ok: true, value: { draft: fixed, replaced } }
}

/** The same question must get the same answer in every pass over a lesson. */
export function rememberAnswers(engine: CurationEngine): CurationEngine {
  const answers = new Map<string, ReturnType<LessonEvaluator>>()
  const evaluate: LessonEvaluator = (request) => {
    const key = `${request.fen}|${request.moves.join(' ')}`
    let answer = answers.get(key)
    if (!answer) answers.set(key, (answer = engine.evaluate(request)))
    return answer
  }
  return { ...engine, evaluate }
}

/** Lets the user play other moves the engine rates as good, so practice never calls them wrong. */
export async function addAlternatives(
  draft: LessonDraft | PlanDraft,
  engine: CurationEngine,
): Promise<void> {
  const expanded = expandAny(draft)
  if (!expanded.ok) return
  const { setup, startFen } = expanded.value
  for (const { learner, branches, items } of groupsOf(draft, expanded.value)) {
    for (const [b, item] of items.entries()) {
      const played = setup.slice(0, item.fromPly).map((s) => s.uci)
      // The setup's own move here is the one this branch improves on.
      const avoided = setup[item.fromPly]?.san
      for (const [i, step] of item.steps.entries()) {
        const request = { startFen, moves: [...played], fen: step.fenBefore }
        played.push(step.uci)
        if (step.side !== learner || step.mate) continue
        const best = winPercent((await engine.evaluate(request)).score)
        const good: string[] = []
        for (const uci of await engine.candidates(request)) {
          const chess = new Chess(step.fenBefore)
          const move = chess.move(uci)
          if (move.san === step.san || (i === 0 && move.san === avoided)) continue
          if (chess.isGameOver() && !chess.isCheckmate()) continue
          const after = chess.isCheckmate()
            ? 100
            : 100 -
              winPercent(
                (
                  await engine.evaluate({
                    startFen,
                    moves: [...request.moves, move.lan],
                    fen: chess.fen(),
                  })
                ).score,
              )
          if (best - after <= ACCEPT_MARGIN) good.push(move.san)
        }
        if (good.length > 0) branches[b]!.moves[i]!.acceptAlso = good
      }
    }
  }
}

/** Signs a finished lesson and sends it through the gate the app's own tests use. */
export function signLesson(finished: Lesson): Outcome<Lesson> {
  // The hash depends on the order of the fields, so it is taken from the lesson as the app reads it.
  const read = readAnyLesson(finished)
  if (!read.ok) return read
  const lesson = read.value
  lesson.verification.contentHash = lessonContentHash(lesson)
  const { errors } = checkLessonFile(lesson)
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: lesson }
}

export const stampOf = (
  { name, depth }: CurationEngine,
  { promptVersion, today }: CurationOptions,
): Lesson['verification'] => ({
  engine: name,
  depth,
  promptVersion,
  checkedAt: today,
  // Filled in by `signLesson`.
  contentHash: '0'.repeat(16),
})
