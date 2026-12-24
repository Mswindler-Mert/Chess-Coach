import type { Color } from '../games/model'
import type { BilingualText, GuideMove, OpeningGuide, OpeningLine } from '../openings/guides'
import { entryPlyOf, expandLesson } from './expand'
import { otherColor, type LessonBranch, type LessonRole, type VideoLesson } from './types'

/** Leitner progress ids share the puzzle table, like `mate:` and `hang:`. */
export const VIDEO_PROGRESS_PREFIX = 'video:'

export const lessonProgressId = (lessonId: string, role: LessonRole): string =>
  `${VIDEO_PROGRESS_PREFIX}${lessonId}:${role}`

/** The colour the user plays in a role. */
export const roleColor = (trapSide: Color, role: LessonRole): Color =>
  role === 'attack' ? trapSide : otherColor(trapSide)

/**
 * Turns a lesson into one trainer guide per role, so `OpeningTrainer` can play it unchanged.
 * Refute lines that start after the defender already went wrong begin on that position: nobody
 * should have to practise the mistake first.
 */
export function compileVideoLesson(lesson: VideoLesson): Record<LessonRole, OpeningGuide> {
  const expanded = expandLesson(lesson)
  if (!expanded.ok) throw new Error(`${lesson.id}: ${expanded.errors.join('; ')}`)
  const { setup } = expanded.value
  const entryPly = entryPlyOf(lesson)

  const toLine = (branch: LessonBranch, role: LessonRole): OpeningLine => {
    const fromPly = branch.fromPly ?? setup.length
    const skipSetup = role === 'refute' && fromPly > entryPly
    const moves: GuideMove[] = [
      ...(skipSetup ? [] : lesson.setup.slice(0, fromPly)),
      ...branch.moves,
    ]
    return {
      id: branch.id,
      title: branch.title,
      when: whenText(branch, role, fromPly),
      ...(skipSetup ? { startFen: setup[fromPly - 1]!.fenAfter } : {}),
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

/** The cue under a line's title. A refute line must not give its own answer away. */
function whenText(branch: LessonBranch, role: LessonRole, fromPly: number): BilingualText {
  const move = `${moveNumber(fromPly)}${branch.moves[0]!.san}`
  return role === 'attack'
    ? { tr: `Rakip ${move} oynarsa`, en: `If the opponent plays ${move}` }
    : {
        tr: `Karar senin: ${Math.floor(fromPly / 2) + 1}. hamle`,
        en: `Your decision: move ${Math.floor(fromPly / 2) + 1}`,
      }
}

/** "4." for White's fourth move, "4…" for Black's, after `ply` half-moves. */
export const moveNumber = (ply: number): string =>
  `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'}`
