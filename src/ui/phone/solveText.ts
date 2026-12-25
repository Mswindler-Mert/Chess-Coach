import type { BestReason } from '../../core/analysis/coachExplain'
import type { MessageKey } from '../../i18n'

/** The one-word cheer after a solved puzzle: the tactic's name when it has one. */
export function solvedTitle(reason: BestReason | undefined): MessageKey {
  switch (reason?.kind) {
    case 'checkmate':
    case 'forced-mate':
      return 'phone.solved.mate'
    case 'fork':
      return 'phone.solved.fork'
    case 'pin':
      return 'phone.solved.pin'
    case 'skewer':
      return 'phone.solved.skewer'
    case 'discovered-attack':
      return 'phone.solved.discovered'
    case 'free-capture':
      return 'phone.solved.free'
    case 'saves-piece':
    case 'defends-piece':
      return 'phone.solved.saved'
    default:
      return 'phone.solved.right'
  }
}

/**
 * How a visit of `total` puzzles counts: today's set goes on where it stopped, and a finished set
 * starts a new one. `ready` is how many puzzles are waiting.
 */
export function roundOf(
  doneToday: number,
  ready: number,
  size: number,
): { start: number; goal: number } {
  const start = doneToday < size ? doneToday : 0
  return { start, goal: Math.min(size, start + Math.max(1, ready)) }
}

const FOCUS_PREFIX = 'mistake:'

/** Route focus that opens one puzzle ("solve this one"). */
export const focusOfPuzzle = (puzzleId: string): string => FOCUS_PREFIX + puzzleId

export function puzzleFromFocus(focus: string | undefined): string | undefined {
  return focus?.startsWith(FOCUS_PREFIX) ? focus.slice(FOCUS_PREFIX.length) : undefined
}
