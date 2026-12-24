import { Chess } from 'chess.js'
import type { Color } from '../games/model'
import {
  LESSON_SCHEMA_VERSION,
  otherColor,
  type LessonBranch,
  type LessonIndexEntry,
  type LessonMove,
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

export type ExpandResult = { ok: true; value: ExpandedLesson } | { ok: false; errors: string[] }

type LessonLines = Pick<VideoLesson, 'trapSide' | 'setup' | 'attack' | 'refute'>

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

/** Plays every line of a lesson with chess.js. Any illegal move makes the whole lesson fail. */
export function expandLesson(lesson: LessonLines): ExpandResult {
  const errors: string[] = []
  const startFen = new Chess().fen()
  const setup = playMoves(startFen, lesson.setup, 'setup', errors)
  if (errors.length > 0) return { ok: false, errors }

  const keyPly = setup.length
  const fenAt = (ply: number) => (ply === 0 ? startFen : setup[ply - 1]!.fenAfter)
  const defender = otherColor(lesson.trapSide)
  if (sideOf(fenAt(keyPly)) !== defender) {
    errors.push('setup: must end with a move of the side that sets the trap')
  }

  const expand = (branches: readonly LessonBranch[], name: 'attack' | 'refute') =>
    branches.map((branch, i): ExpandedBranch => {
      const path = `${name}[${i}]`
      const fromPly = branch.fromPly ?? keyPly
      if (name === 'attack' && fromPly !== keyPly) {
        errors.push(`${path}: an attack starts at the key position`)
      }
      if (fromPly > keyPly || sideOf(fenAt(Math.min(fromPly, keyPly))) !== defender) {
        errors.push(`${path}: must start with a move of the defending side inside the setup`)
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
  const attack = expand(lesson.attack, 'attack')
  const refute = expand(lesson.refute, 'refute')

  const firstMoves = [...attack, ...refute].map((b) => `${b.fromPly}:${b.steps[0]?.san}`)
  if (new Set(firstMoves).size !== firstMoves.length) {
    errors.push('branches: two branches start with the same move')
  }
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

/** `index.json` for a set of lessons, newest first. */
export function buildLessonIndex(lessons: readonly VideoLesson[]) {
  return {
    schemaVersion: LESSON_SCHEMA_VERSION,
    lessons: lessons
      .map(indexEntryOf)
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.id.localeCompare(b.id)),
  }
}

/** Hash of everything in the lesson except the verification stamp (two 32-bit FNV-1a halves). */
export function lessonContentHash(lesson: VideoLesson): string {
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
