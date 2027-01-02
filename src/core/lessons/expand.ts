import { Chess } from 'chess.js'
import type { Color } from '../games/model'
import {
  LESSON_SCHEMA_VERSION,
  otherColor,
  isPlan,
  type Lesson,
  type LessonBranch,
  type LessonEntry,
  type LessonIndexEntry,
  type LessonMove,
  type PlanIndexEntry,
  type PlanLesson,
  type VideoLesson,
} from './types'

/** One lesson move played on the board. */
export interface LessonStep {
  move: LessonMove
  san: string
  uci: string
  side: Color
  fenBefore: string
  fenAfter: string
  check: boolean
  mate: boolean
}

export interface ExpandedBranch {
  branch: LessonBranch
  /** Setup half-moves played before the branch. */
  fromPly: number
  steps: LessonStep[]
}

export interface ExpandedLesson {
  startFen: string
  setup: LessonStep[]
  attack: ExpandedBranch[]
  refute: ExpandedBranch[]
}

export interface ExpandedPlan {
  startFen: string
  setup: LessonStep[]
  lines: ExpandedBranch[]
}

export type ExpandResult<T = ExpandedLesson> =
  { ok: true; value: T } | { ok: false; errors: string[] }

/** Half-moves from move 1 to the end of a plan's line: long enough for a plan, short enough to learn. */
export const PLAN_PLIES = { min: 12, max: 20 } as const

export type TrapLines = Pick<VideoLesson, 'trapSide' | 'setup' | 'attack' | 'refute'>
export type PlanLines = Pick<PlanLesson, 'side' | 'setup' | 'lines'>

export const sideOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

/** Pieces, side to move, castling rights and en passant: the same position by any move order. */
export const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ')

/** SAN of a legal move in `fen` (with check marks), or null. */
export function canonicalSan(fen: string, san: string): string | null {
  try {
    return new Chess(fen).move(san).san
  } catch {
    return null
  }
}

/** Plays `moves` from `startFen`, reporting the first illegal move and any badly written one. */
function playMoves(
  startFen: string,
  moves: readonly LessonMove[],
  path: string,
  errors: string[],
): LessonStep[] {
  const chess = new Chess(startFen)
  const steps: LessonStep[] = []
  for (const [i, move] of moves.entries()) {
    const at = `${path}[${i}]`
    const fenBefore = chess.fen()
    let played
    try {
      played = chess.move(move.san)
    } catch {
      errors.push(`${at}: ${move.san} is not legal in ${fenBefore}`)
      return steps
    }
    if (played.san !== move.san) errors.push(`${at}: write ${played.san}, not ${move.san}`)
    const alternatives = [...(move.acceptAlso ?? []), ...Object.keys(move.wrongMoves ?? {})]
    for (const san of alternatives) {
      if (canonicalSan(fenBefore, san) !== san) {
        errors.push(`${at}: alternative ${san} is not legal in ${fenBefore}`)
      }
    }
    if (new Set([played.san, ...alternatives]).size !== alternatives.length + 1) {
      errors.push(`${at}: the same move is listed twice`)
    }
    steps.push({
      move,
      san: played.san,
      uci: played.lan,
      side: played.color === 'w' ? 'white' : 'black',
      fenBefore,
      fenAfter: chess.fen(),
      check: chess.inCheck(),
      mate: chess.isCheckmate(),
    })
  }
  return steps
}

/** Plays branches that leave the setup, each with a move of `starter`. */
function expandBranches(
  branches: readonly LessonBranch[],
  name: 'attack' | 'refute' | 'lines',
  setup: readonly LessonStep[],
  starter: { side: Color; text: string },
  errors: string[],
): ExpandedBranch[] {
  const fenAt = (ply: number) => (ply === 0 ? new Chess().fen() : setup[ply - 1]!.fenAfter)
  return branches.map((branch, i) => {
    const path = `${name}[${i}]`
    const fromPly = branch.fromPly ?? setup.length
    if (name === 'attack' && fromPly !== setup.length) {
      errors.push(`${path}: an attack starts at the key position`)
    }
    if (fromPly > setup.length || sideOf(fenAt(Math.min(fromPly, setup.length))) !== starter.side) {
      errors.push(`${path}: must start with a move of ${starter.text} inside the setup`)
      return { branch, fromPly, steps: [] }
    }
    if (branch.moves[0]?.san === setup[fromPly]?.san) {
      errors.push(`${path}: starts with the setup's own move`)
    }
    return {
      branch,
      fromPly,
      steps: playMoves(fenAt(fromPly), branch.moves, `${path}.moves`, errors),
    }
  })
}

function checkFirstMoves(branches: readonly ExpandedBranch[], errors: string[]): void {
  const firstMoves = branches.map((b) => `${b.fromPly}:${b.steps[0]?.san}`)
  if (new Set(firstMoves).size !== firstMoves.length) {
    errors.push('branches: two branches start with the same move')
  }
}

/** Plays every line of a plan with chess.js. Any illegal move makes the whole plan fail. */
export function expandPlan(plan: PlanLines): ExpandResult<ExpandedPlan> {
  const errors: string[] = []
  const startFen = new Chess().fen()
  const setup = playMoves(startFen, plan.setup, 'setup', errors)
  if (errors.length > 0) return { ok: false, errors }
  const opponent = otherColor(plan.side)
  if (setup.at(-1)?.side !== plan.side) {
    errors.push('setup: must end with a move of the side that learns the plan')
  }
  const starter = { side: opponent, text: 'the opponent' }
  const lines = expandBranches(plan.lines, 'lines', setup, starter, errors)
  checkFirstMoves(lines, errors)
  for (const [i, { fromPly, branch }] of lines.entries()) {
    const plies = fromPly + branch.moves.length
    if (plies < PLAN_PLIES.min || plies > PLAN_PLIES.max) {
      errors.push(
        `lines[${i}]: must end between moves ${PLAN_PLIES.min / 2} and ${PLAN_PLIES.max / 2}`,
      )
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { startFen, setup, lines } }
}

/** Plays a lesson of either kind. */
export const expandAny = (
  lesson: TrapLines | PlanLines,
): ExpandResult<ExpandedLesson | ExpandedPlan> =>
  'lines' in lesson ? expandPlan(lesson) : expandLesson(lesson)

/** Plays every line of a trap with chess.js. Any illegal move makes the whole lesson fail. */
export function expandLesson(lesson: TrapLines): ExpandResult {
  const errors: string[] = []
  const startFen = new Chess().fen()
  const setup = playMoves(startFen, lesson.setup, 'setup', errors)
  if (errors.length > 0) return { ok: false, errors }

  const defender = otherColor(lesson.trapSide)
  if (setup.at(-1)?.side !== lesson.trapSide) {
    errors.push('setup: must end with a move of the side that sets the trap')
  }

  const starter = { side: defender, text: 'the defending side' }
  const attack = expandBranches(lesson.attack, 'attack', setup, starter, errors)
  const refute = expandBranches(lesson.refute, 'refute', setup, starter, errors)
  checkFirstMoves([...attack, ...refute], errors)
  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, value: { startFen, setup, attack, refute } }
}

/** Half-moves until the defender's first real decision: the earliest branch point. */
export function entryPlyOf(lesson: Pick<VideoLesson, 'setup' | 'refute'>): number {
  return Math.min(lesson.setup.length, ...lesson.refute.map((b) => b.fromPly ?? Infinity))
}

/** The lesson's line in `index.json`. Throws when the lesson is not playable. */
export function indexEntryOf(lesson: VideoLesson): LessonIndexEntry {
  const expanded = expandLesson(lesson)
  if (!expanded.ok) throw new Error(`${lesson.id}: ${expanded.errors.join('; ')}`)
  const entryPly = entryPlyOf(lesson)
  return {
    id: lesson.id,
    addedAt: lesson.addedAt,
    title: lesson.title,
    opening: lesson.opening,
    trapSide: lesson.trapSide,
    soundness: lesson.soundness,
    channel: lesson.video?.channel ?? null,
    entryFen: expanded.value.setup[entryPly - 1]!.fenAfter,
    entryPly,
    setupSans: lesson.setup.map((m) => m.san),
    baitSans: lesson.attack.map((b) => b.moves[0]!.san),
  }
}

/** The plan's line in `index.json`. Throws when the plan is not playable. */
export function planEntryOf(plan: PlanLesson): PlanIndexEntry {
  const expanded = expandPlan(plan)
  if (!expanded.ok) throw new Error(`${plan.id}: ${expanded.errors.join('; ')}`)
  return {
    kind: 'plan',
    id: plan.id,
    addedAt: plan.addedAt,
    title: plan.title,
    opening: plan.opening,
    channel: plan.video?.channel ?? null,
    entryFen: expanded.value.setup.at(-1)!.fenAfter,
    side: plan.side,
    soundness: plan.soundness,
  }
}

/** `index.json` for a set of lessons, newest first. */
export function buildLessonIndex(lessons: readonly Lesson[]) {
  return {
    schemaVersion: LESSON_SCHEMA_VERSION,
    lessons: lessons
      .map((lesson): LessonEntry => (isPlan(lesson) ? planEntryOf(lesson) : indexEntryOf(lesson)))
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.id.localeCompare(b.id)),
  }
}

/** Hash of everything in the lesson except the verification stamp (two 32-bit FNV-1a halves). */
export function lessonContentHash(lesson: Lesson): string {
  const { verification: _stamp, ...content } = lesson
  const text = JSON.stringify(content)
  const fnv = (seed: number) => {
    let hash = seed
    for (let i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0
    }
    return hash.toString(16).padStart(8, '0')
  }
  return fnv(0x811c9dc5) + fnv(0x9747b28c)
}
