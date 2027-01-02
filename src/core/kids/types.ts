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
  /** The positions only make sense this way round, so they are never mirrored. */
  fixed?: boolean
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
  /** A miss leads to a new position instead of the same one, as it does for a choice. */
  changes?: boolean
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

/**
 * What a move is for.
 * - `take`: win as much as possible; moves that take nothing do not count.
 * - `save`: do not lose anything.
 * - `check`: give check and do not lose anything by it; `checkTake`: and win something at once.
 * - `king`: step to a safe square; `kingTake`: take something with the king.
 * - `escape`: out of check without losing anything; `best`: out of check and win the most.
 * - `mate`: give mate.
 */
export type MoveAim =
  'take' | 'save' | 'check' | 'checkTake' | 'king' | 'kingTake' | 'escape' | 'best' | 'mate'

export interface MoveBoard {
  board: Placement
  /** Every right move, as "b1g6". */
  good: readonly string[]
  /** Pieces that cannot move. */
  asleep?: readonly Square[]
  /** Mate in two: what the lynx answers, and the right moves after that. */
  then?: { reply: string; good: readonly string[] }
}

/** One move, and every other one shows what the lynx does about it. */
export interface MoveTask extends TaskBase {
  kind: 'move'
  aim: MoveAim
  /** What to think of, instead of the usual sentence for this aim. */
  ask?: KidLine
  boards: readonly MoveBoard[]
}

export interface TapBoard {
  board: Placement
  /** Squares that count as an answer; taps elsewhere are ignored. */
  options: readonly Square[]
  /** All of them must be found. */
  answers: readonly Square[]
  /** The pieces the question is about, for the hint. */
  viewers?: readonly Square[]
  /** Options that are fireflies rather than pieces. */
  lights?: readonly Square[]
  /** Moves shown after the right answer. */
  show?: readonly string[]
}

/** Point at the right square. */
export interface TapTask extends TaskBase {
  kind: 'tap'
  wrong: KidLine
  /** A tap on any other piece shows where it looks. */
  sight?: boolean
  boards: readonly TapBoard[]
}

export interface RescueBoard {
  board: Placement
  /**
   * Where the lynx's king can go, its pieces that can help and the squares they go to. Any of them
   * is right; none means that it is over.
   */
  answers: readonly Square[]
}

/** The lynx is to move: show how it gets away, or press the button when it cannot. */
export interface RescueTask extends TaskBase {
  kind: 'rescue'
  ending: 'mate' | 'stalemate'
  boards: readonly RescueBoard[]
}

export interface CastleBoard {
  board: Placement
  /** Every way to castle, as "e1g1"; empty when it is not possible. */
  good: readonly string[]
  /** The piece that prevents it. */
  spoiler?: Square
}

/** Castle, or tap the piece that does not let the king. */
export interface CastleTask extends TaskBase {
  kind: 'castle'
  /** What to look at. */
  ask: KidLine
  /** Castling may be impossible: a tap on a piece is an answer. */
  find?: boolean
  boards: readonly CastleBoard[]
}

export type KidTask = ReachTask | CaptureTask | MoveTask | TapTask | RescueTask | CastleTask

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
  /** Before the lesson the child sets up its army. */
  setup?: boolean
  watch: readonly WatchStep[]
  /** Free play before the questions; only where the pieces do something new. */
  explore?: { board: Placement; lights: readonly Square[] }
  /** Shown before the lesson starts; without it, the free play board. */
  cover?: Placement
  /** Every piece shows what it is worth. */
  values?: boolean
  tasks: readonly KidTask[]
  /** Three tasks for "I know this, skip"; the third star asks two of them. */
  quiz: readonly [string, string, string]
  /** One sentence on the end screen: what the child can do now. */
  done: KidLine
}
