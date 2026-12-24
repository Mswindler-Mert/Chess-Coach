import type { Color } from '../games/model'
import { checkWithEngine, engineErrors, isTooRosy, type LessonEvaluator } from './engineCheck'
import { expandLesson, lessonContentHash } from './expand'
import { readLesson } from './schema'
import { checkNotes } from './textCheck'
import type { VideoLesson } from './types'

export interface LessonProblems {
  lesson: VideoLesson | null
  errors: string[]
}

/** Every check that needs no engine: shape, legal moves, notes that match the board, content hash. */
export function checkLessonFile(input: unknown): LessonProblems {
  const read = readLesson(input)
  if (!read.ok) return { lesson: null, errors: read.errors }
  const lesson = read.value
  const expanded = expandLesson(lesson)
  if (!expanded.ok) return { lesson, errors: expanded.errors }
  const errors = checkNotes(expanded.value).map((p) => `${p.path}: ${p.message}`)
  if (lesson.verification.contentHash !== lessonContentHash(lesson)) {
    errors.push('verification: the lesson changed after its engine check; run `npm run lessons`')
  }
  return { lesson, errors }
}

/** The engine lock on a lesson that already passed `checkLessonFile`. */
export async function checkLessonWithEngine(
  lesson: Pick<VideoLesson, 'setup' | 'attack' | 'refute' | 'soundness'> & { trapSide: Color },
  evaluate: LessonEvaluator,
): Promise<string[]> {
  const expanded = expandLesson(lesson)
  if (!expanded.ok) return expanded.errors
  const check = await checkWithEngine(expanded.value, lesson.trapSide, evaluate)
  const errors = engineErrors(check)
  if (isTooRosy(lesson.soundness, check.soundness)) {
    errors.push(`soundness: marked "${lesson.soundness}" but the engine finds "${check.soundness}"`)
  }
  return errors
}
