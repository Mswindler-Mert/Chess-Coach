import type { Square } from 'chess.js'
import type { MessageKey } from '../../i18n'
import type { Placement } from './board'

/** A sentence the fox says. The id is also where a recording can be attached later. */
export type KidLine = Extract<MessageKey, `kids.${string}`>

export type RegionId = 'meadow' | 'river' | 'forest' | 'mountain' | 'castle'

interface TaskBase {
  id: string
  say: KidLine
  /** What the child did well, said after a right answer. */
  praise: KidLine
  /** Comes from an earlier stop. */
  recall?: boolean
}

export interface ReachBoard {
  board: Placement
  from: Square
  /** Fireflies, or enemy pieces to take. All of them must be visited by the piece on `from`. */
  goals: readonly Square[]
}

/** Move one piece to the light within `limit` moves; nobody answers. */
export interface ReachTask extends TaskBase {
  kind: 'reach'
  limit: number
  boards: readonly ReachBoard[]
}

export interface CaptureBoard {
  board: Placement
  /** Every right move, as "b1g6". */
  good: readonly string[]
}

/** One move: take the right piece. */
export interface CaptureTask extends TaskBase {
  kind: 'capture'
  boards: readonly CaptureBoard[]
}

export interface TapBoard {
  board: Placement
  /** Squares that count as an answer; taps elsewhere are ignored. */
  options: readonly Square[]
  answer: Square
  /** Options that are fireflies rather than pieces. */
  lights?: readonly Square[]
  /** Moves shown after the right answer. */
  show?: readonly string[]
}

/** Point at the right square. */
export interface TapTask extends TaskBase {
  kind: 'tap'
  wrong: KidLine
  boards: readonly TapBoard[]
}

export type KidTask = ReachTask | CaptureTask | TapTask

export interface WatchStep {
  say: KidLine
  /** Sets up a new position; without it the previous one goes on. */
  board?: Placement
  move?: readonly [Square, Square]
  marks?: readonly Square[]
  ms: number
}

export interface KidStop {
  id: string
  watch: readonly WatchStep[]
  explore: { board: Placement; lights: readonly Square[] }
  tasks: readonly KidTask[]
  /** Three tasks for "I know this, skip"; the third star asks two of them. */
  quiz: readonly [string, string, string]
  /** One sentence on the end screen: what the child can do now. */
  done: KidLine
}
