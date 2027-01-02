import type { PuzzleProgress } from '../training/leitner'
import { lessonProgressId, VIDEO_PROGRESS_PREFIX } from './compile'
import { isPlan, type LessonEntry, type LessonPart, type LessonRole, type Soundness } from './types'

/** How long a lesson counts as new on the Today screen. */
export const NEW_LESSON_DAYS = 21
const DAY_MS = 24 * 60 * 60 * 1000

/** The parts of a lesson that are reviewed on their own. */
export const partsOf = (lesson: LessonEntry): readonly LessonPart[] =>
  isPlan(lesson) ? ['plan'] : ['refute', 'attack']

/** Gambles are learned from the defender's side first. */
export const defaultRole = (soundness: Soundness): LessonRole =>
  soundness === 'sound' ? 'attack' : 'refute'

/** The part of a lesson to start with. */
export const defaultPart = (lesson: LessonEntry): LessonPart =>
  isPlan(lesson) ? 'plan' : defaultRole(lesson.soundness)

export interface RoleAttempt {
  /** Lines of the role solved without help so far. */
  solved: ReadonlySet<string>
  /** Result for the review box, or null while lines are still open. */
  result: boolean | null
}

/**
 * A role is one review item, however many lines it has: it counts as solved once every line went
 * through without a mistake or hint, and as failed at the first line that did not.
 */
export function roleAttempt(
  lineIds: readonly string[],
  solved: ReadonlySet<string>,
  lineId: string,
  clean: boolean,
): RoleAttempt {
  if (!clean) return { solved: new Set(), result: false }
  const next = new Set(solved).add(lineId)
  return lineIds.every((id) => next.has(id))
    ? { solved: new Set(), result: true }
    : { solved: next, result: null }
}

/** Practising again before the review is due must not push the item up a box. */
export const countsForReview = (
  progress: PuzzleProgress | undefined,
  result: boolean,
  now: number,
): boolean => !result || !progress || progress.dueAt <= now

/** Lessons with any finished line or review. */
export function startedLessons(
  lineKeys: readonly string[],
  progress: ReadonlyMap<string, PuzzleProgress>,
): Set<string> {
  const ids = new Set(lineKeys.map((key) => key.split(':')[0]!))
  for (const id of progress.keys()) {
    if (id.startsWith(VIDEO_PROGRESS_PREFIX)) ids.add(id.split(':')[1]!)
  }
  return ids
}

export interface LessonSuggestion {
  kind: 'new' | 'due'
  lesson: LessonEntry
  part: LessonPart
}

/** At most one lesson for the Today screen: the newest untouched one, else the longest overdue. */
export function suggestLesson(
  lessons: readonly LessonEntry[],
  started: ReadonlySet<string>,
  progress: ReadonlyMap<string, PuzzleProgress>,
  now: number,
): LessonSuggestion | null {
  const fresh = lessons
    .filter((l) => !started.has(l.id) && now - Date.parse(l.addedAt) < NEW_LESSON_DAYS * DAY_MS)
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))[0]
  if (fresh) return { kind: 'new', lesson: fresh, part: defaultPart(fresh) }

  let best: (LessonSuggestion & { dueAt: number }) | null = null
  for (const lesson of lessons) {
    for (const part of partsOf(lesson)) {
      const dueAt = progress.get(lessonProgressId(lesson.id, part))?.dueAt
      if (dueAt !== undefined && dueAt <= now && (!best || dueAt < best.dueAt)) {
        best = { kind: 'due', lesson, part, dueAt }
      }
    }
  }
  return best && { kind: best.kind, lesson: best.lesson, part: best.part }
}
