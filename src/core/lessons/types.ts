import type { Color } from '../games/model'
import type { BilingualText } from '../openings/guides'

export const LESSON_SCHEMA_VERSION = 1

/** `attack` = set the trap, `refute` = answer it correctly. */
export type LessonRole = 'attack' | 'refute'

/** What is reviewed on its own: a trap in each role, a plan as a whole. */
export type LessonPart = LessonRole | 'plan'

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

/** One opening plan, next to the traps in `public/lessons`: good moves for one side, and why. */
export interface PlanLesson extends Omit<VideoLesson, 'trapSide' | 'attack' | 'refute'> {
  kind: 'plan'
  /** The side that learns the plan. */
  side: Color
  /** Moves up to the opponent's first choice; ends with a move of `side`. */
  setup: LessonMove[]
  /** The opponent's common replies. Each line starts with their move and goes on from there. */
  lines: LessonBranch[]
  /** What to do once the lines are over. */
  next: BilingualText[]
}

export type Lesson = VideoLesson | PlanLesson

/** What a reading of a video claims, before anything in it is checked. */
export type LessonDraft = Pick<
  VideoLesson,
  'title' | 'opening' | 'idea' | 'takeaway' | 'trapSide' | 'setup' | 'attack' | 'refute'
>

/** The same for a video that teaches a plan. */
export type PlanDraft = Pick<
  PlanLesson,
  'kind' | 'title' | 'opening' | 'idea' | 'takeaway' | 'side' | 'setup' | 'lines' | 'next'
>

/** What the lesson list and the game matcher need of a trap, without loading every lesson. */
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

/** What the lesson list needs of a plan. `entryFen` is the position after the setup. */
export interface PlanIndexEntry extends Pick<
  LessonIndexEntry,
  'id' | 'addedAt' | 'title' | 'opening' | 'soundness' | 'channel' | 'entryFen'
> {
  kind: 'plan'
  side: Color
}

export type LessonEntry = LessonIndexEntry | PlanIndexEntry

export interface LessonIndex {
  schemaVersion: typeof LESSON_SCHEMA_VERSION
  lessons: LessonEntry[]
}

/** Trap files and entries have no `kind`: they are older than plans, and their hashes stay valid. */
export const isPlan = <T extends Lesson | LessonEntry>(
  lesson: T,
): lesson is Extract<T, { kind: 'plan' }> => 'kind' in lesson

export const otherColor = (color: Color): Color => (color === 'white' ? 'black' : 'white')
