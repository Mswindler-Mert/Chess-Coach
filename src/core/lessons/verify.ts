import {
  checkPlanWithEngine,
  checkWithEngine,
  engineErrors,
  isTooRosy,
  type EngineCheck,
  type LessonEvaluator,
} from './engineCheck'
import { expandAny, expandLesson, expandPlan, lessonContentHash } from './expand'
import { readAnyLesson } from './schema'
import { checkNotes } from './textCheck'
import type { Lesson, PlanLesson, VideoLesson } from './types'

export interface LessonProblems {
  lesson: Lesson | null
  errors: string[]
}

/** Every check that needs no engine: shape, legal moves, notes that match the board, content hash. */
export function checkLessonFile(input: unknown): LessonProblems {
  const read = readAnyLesson(input)
  if (!read.ok) return { lesson: null, errors: read.errors }
  const lesson = read.value
  const expanded = expandAny(lesson)
  if (!expanded.ok) return { lesson, errors: expanded.errors }
  const errors = checkNotes(expanded.value).map((p) => `${p.path}: ${p.message}`)
  if (lesson.verification.contentHash !== lessonContentHash(lesson)) {
    errors.push('verification: the lesson changed after its engine check; run `npm run lessons`')
  }
  return { lesson, errors }
}

type PlayableTrap = Pick<VideoLesson, 'trapSide' | 'setup' | 'attack' | 'refute'>
type PlayablePlan = Pick<PlanLesson, 'kind' | 'side' | 'setup' | 'lines'>

/** Runs the engine check that fits the kind of lesson. */
export async function engineCheckOf(
  lesson: PlayableTrap | PlayablePlan,
  evaluate: LessonEvaluator,
): Promise<{ ok: true; value: EngineCheck } | { ok: false; errors: string[] }> {
  if ('kind' in lesson) {
    const plan = expandPlan(lesson)
    return plan.ok
      ? { ok: true, value: await checkPlanWithEngine(plan.value, lesson.side, evaluate) }
      : plan
  }
  const trap = expandLesson(lesson)
  return trap.ok
    ? { ok: true, value: await checkWithEngine(trap.value, lesson.trapSide, evaluate) }
    : trap
}

/** The engine lock on a lesson that already passed `checkLessonFile`. */
export async function checkLessonWithEngine(
  lesson: (PlayableTrap | PlayablePlan) & Pick<Lesson, 'soundness'>,
  evaluate: LessonEvaluator,
): Promise<string[]> {
  const check = await engineCheckOf(lesson, evaluate)
  if (!check.ok) return check.errors
  const errors = engineErrors(check.value)
  const { soundness } = check.value
  if (isTooRosy(lesson.soundness, soundness)) {
    errors.push(`soundness: marked "${lesson.soundness}" but the engine finds "${soundness}"`)
  }
  return errors
}
