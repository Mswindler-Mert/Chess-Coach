import type { Color } from '../games/model'
import type { BilingualText } from '../openings/guides'

export const LESSON_SCHEMA_VERSION = 1

/** `attack` = set the trap, `refute` = answer it correctly. */
export type LessonRole = 'attack' | 'refute'

/** How good the trap is when the other side answers correctly. */
export type Soundness = 'sound' | 'risky' | 'unsound'

export interface LessonVideo {
  /** YouTube video id (11 characters). */
  id: string
  title: string
  channel: string
  /** "YYYY-MM-DD"; null when only the link was known. */
  publishedAt: string | null
}

export interface LessonMove {
  san: string
  note: BilingualText
  /** Second in the video where this move is shown. */
  timestampSec?: number
  /** Other moves (SAN) the engine rates as good as `san`. */
  acceptAlso?: string[]
  /** Why common wrong moves are wrong, keyed by SAN. */
  wrongMoves?: Record<string, BilingualText>
}

export interface LessonBranch {
  id: string
  title: BilingualText
  /**
   * Half-moves of `setup` played before this branch starts (default: all of them). Only `refute`
   * branches may start earlier: the best answer to a trap is often not to walk into it at all.
   */
  fromPly?: number
  moves: LessonMove[]
}

export interface LessonVerification {
  engine: string
  depth: number
  /** Prompt version that produced the draft; 0 for hand-written lessons. */
  promptVersion: number
  /** "YYYY-MM-DD" */
  checkedAt: string
  /** Hash of everything the engine check covered; an edited lesson no longer matches. */
  contentHash: string
}

/** One interactive trap lesson, stored as `public/lessons/<id>.json`. */
export interface VideoLesson {
  schemaVersion: typeof LESSON_SCHEMA_VERSION
  /** `yt-<videoId>` for lessons made from a video, `club-…` for hand-written ones. */
  id: string
  /** "YYYY-MM-DD" */
  addedAt: string
  /** Source video; null for hand-written lessons. */
  video: LessonVideo | null
  title: BilingualText
  opening: BilingualText
  idea: BilingualText
  /** One-sentence rule to remember. */
  takeaway: BilingualText
  /** The side that sets the trap. */
  trapSide: Color
  /** Moves from the start position to the key position, where the other side may take the bait. */
  setup: LessonMove[]
  /** From the key position: the bait first, then the punishment. */
  attack: LessonBranch[]
  /** The correct answers. */
  refute: LessonBranch[]
  soundness: Soundness
  verification: LessonVerification
}

/** What a reading of a video claims, before anything in it is checked. */
export type LessonDraft = Pick<
  VideoLesson,
  'title' | 'opening' | 'idea' | 'takeaway' | 'trapSide' | 'setup' | 'attack' | 'refute'
>

/** What the lesson list and the game matcher need, without loading every lesson. */
export interface LessonIndexEntry {
  id: string
  addedAt: string
  title: BilingualText
  opening: BilingualText
  trapSide: Color
  soundness: Soundness
  channel: string | null
  /** Position where the first real decision comes (also the card's picture). */
  entryFen: string
  /** Half-moves played at `entryFen`. */
  entryPly: number
  /** SAN of the whole setup. */
  setupSans: string[]
  /** First moves of the attack branches: playing one of them means falling into the trap. */
  baitSans: string[]
}

export interface LessonIndex {
  schemaVersion: typeof LESSON_SCHEMA_VERSION
  lessons: LessonIndexEntry[]
}

export const otherColor = (color: Color): Color => (color === 'white' ? 'black' : 'white')
