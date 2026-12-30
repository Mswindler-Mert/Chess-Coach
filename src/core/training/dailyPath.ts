import { dayKey, PLAN_DRILLS, PLAN_MATES, PLAN_PUZZLES, type PlanItem } from './daily'
import type { PuzzleProgress } from './leitner'

/** The parts of the daily plan that are counted exercises. */
export type CountedKind = 'puzzles' | 'hanging' | 'mates'

export type DoneCounts = Record<CountedKind, number>

const GOALS: DoneCounts = { puzzles: PLAN_PUZZLES, hanging: PLAN_DRILLS, mates: PLAN_MATES }

/** The endgame lesson picked for a day; the plan itself moves on as soon as it is solved. */
export interface DayLesson {
  /** "YYYY-MM-DD" */
  day: string
  lessonId: string | null
}

export interface PathStep {
  item: PlanItem
  done: boolean
}

/**
 * Which exercise a spaced-repetition record belongs to; `null` for others (video lessons,
 * blunder checks, the puzzle pack).
 */
function kindOf(id: string): CountedKind | null {
  if (id.startsWith('hang:')) return 'hanging'
  if (id.startsWith('mate:')) return 'mates'
  return ['video:', 'check:', 'pack:'].some((prefix) => id.startsWith(prefix)) ? null : 'puzzles'
}

/** Different exercises tried today, per kind. */
export function countDoneToday(
  progress: Iterable<Pick<PuzzleProgress, 'puzzleId' | 'lastAttemptAt'>>,
  today: Date,
): DoneCounts {
  const counts: DoneCounts = { puzzles: 0, hanging: 0, mates: 0 }
  const key = dayKey(today)
  for (const { puzzleId, lastAttemptAt } of progress) {
    const kind = kindOf(puzzleId)
    if (kind && dayKey(new Date(lastAttemptAt)) === key) counts[kind]++
  }
  return counts
}

/** Today's lesson: the saved one, or the next unsolved one on a new day. */
export function lessonForToday(
  saved: DayLesson | null,
  today: Date,
  nextLesson: string | null,
): DayLesson {
  const day = dayKey(today)
  return saved?.day === day ? saved : { day, lessonId: nextLesson }
}

/**
 * Today's plan as a path that keeps its finished steps. The plan only lists what is left, so a
 * finished step would otherwise vanish or start over with the next exercises.
 */
export function buildDailyPath(
  plan: readonly PlanItem[],
  done: DoneCounts,
  lesson: { id: string; solved: boolean } | null,
  /** The last game the user looked at. */
  reviewedGameId: string | null,
): PathStep[] {
  const steps: PathStep[] = []
  for (const kind of ['puzzles', 'hanging', 'mates'] as const) {
    const left = plan.find((i) => i.kind === kind)
    const available = left && 'count' in left ? left.count : 0
    const count = Math.min(GOALS[kind], done[kind] + available)
    if (count === 0) continue
    const due = left && 'due' in left ? left.due : 0
    steps.push({ item: { kind, count, due }, done: done[kind] >= count })
  }
  if (lesson) {
    steps.push({ item: { kind: 'endgame', lessonId: lesson.id }, done: lesson.solved })
  }
  const review = plan.find((i) => i.kind === 'review')
  if (review) steps.push({ item: review, done: reviewedGameId === review.gameId })
  return steps
}
