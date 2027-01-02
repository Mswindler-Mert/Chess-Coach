import type { Color } from '../games/model'
import type { BilingualText, GuideMove, OpeningGuide, OpeningLine } from '../openings/guides'
import { entryPlyOf, expandLesson, expandPlan } from './expand'
import {
  isPlan,
  otherColor,
  type LessonBranch,
  type LessonEntry,
  type LessonPart,
  type LessonRole,
  type PlanLesson,
  type VideoLesson,
} from './types'

/** Leitner progress ids share the puzzle table, like `mate:` and `hang:`. */
export const VIDEO_PROGRESS_PREFIX = 'video:'

export const lessonProgressId = (lessonId: string, part: LessonPart): string =>
  `${VIDEO_PROGRESS_PREFIX}${lessonId}:${part}`

/** The colour the user plays in a role. */
export const roleColor = (trapSide: Color, role: LessonRole): Color =>
  role === 'attack' ? trapSide : otherColor(trapSide)

/** The colour at the bottom of a lesson's board. */
export const partColor = (lesson: LessonEntry, part: LessonPart): Color =>
  isPlan(lesson) ? lesson.side : roleColor(lesson.trapSide, part === 'attack' ? part : 'refute')

/**
 * Turns a lesson into one trainer guide per role, so `OpeningTrainer` can play it unchanged.
 * Refute lines that start after the defender already went wrong begin on that position: nobody
 * should have to practise the mistake first. With `fromEntry` every line starts where the trap
 * stands on the board, e.g. to continue from one of the user's own games.
 */
export function compileVideoLesson(
  lesson: VideoLesson,
  { fromEntry = false }: { fromEntry?: boolean } = {},
): Record<LessonRole, OpeningGuide> {
  const expanded = expandLesson(lesson)
  if (!expanded.ok) throw new Error(`${lesson.id}: ${expanded.errors.join('; ')}`)
  const { setup } = expanded.value
  const entryPly = entryPlyOf(lesson)

  const toLine = (branch: LessonBranch, role: LessonRole): OpeningLine => {
    const fromPly = branch.fromPly ?? setup.length
    const firstPly = role === 'refute' && fromPly > entryPly ? fromPly : fromEntry ? entryPly : 0
    const moves: GuideMove[] = [...lesson.setup.slice(firstPly, fromPly), ...branch.moves]
    return {
      id: branch.id,
      title: branch.title,
      when: whenText(branch, role, fromPly),
      ...(firstPly > 0 ? { startFen: setup[firstPly - 1]!.fenAfter } : {}),
      moves,
    }
  }

  const guide = (role: LessonRole): OpeningGuide => ({
    id: `${lesson.id}:${role}`,
    color: roleColor(lesson.trapSide, role),
    name: lesson.title,
    tagline: lesson.opening,
    idea: lesson.idea,
    offbookRule: lesson.takeaway,
    pros: [],
    cons: [],
    lines: lesson[role].map((branch) => toLine(branch, role)),
  })
  return { attack: guide('attack'), refute: guide('refute') }
}

/** Turns a plan into a trainer guide. Every line starts at move 1: the setup is part of the plan. */
export function compilePlan(plan: PlanLesson): OpeningGuide {
  const expanded = expandPlan(plan)
  if (!expanded.ok) throw new Error(`${plan.id}: ${expanded.errors.join('; ')}`)
  return {
    id: `${plan.id}:plan`,
    color: plan.side,
    name: plan.title,
    tagline: plan.opening,
    idea: plan.idea,
    offbookRule: plan.takeaway,
    next: plan.next,
    pros: [],
    cons: [],
    lines: expanded.value.lines.map(({ branch, fromPly }) => ({
      id: branch.id,
      title: branch.title,
      when: opponentPlays(branch, fromPly),
      moves: [...plan.setup.slice(0, fromPly), ...branch.moves],
    })),
  }
}

function opponentPlays(branch: LessonBranch, fromPly: number): BilingualText {
  const move = `${moveNumber(fromPly)}${branch.moves[0]!.san}`
  return { tr: `Rakip ${move} oynarsa`, en: `If the opponent plays ${move}` }
}

/** The cue under a line's title. A refute line must not give its own answer away. */
function whenText(branch: LessonBranch, role: LessonRole, fromPly: number): BilingualText {
  return role === 'attack'
    ? opponentPlays(branch, fromPly)
    : {
        tr: `Karar senin: ${Math.floor(fromPly / 2) + 1}. hamle`,
        en: `Your decision: move ${Math.floor(fromPly / 2) + 1}`,
      }
}

/** "4." for White's fourth move, "4…" for Black's, after `ply` half-moves. */
export const moveNumber = (ply: number): string =>
  `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'}`
