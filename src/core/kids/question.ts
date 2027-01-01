import type { Square } from 'chess.js'
import {
  colorAt,
  legalMoves,
  mirrorBoard,
  mirrorSquare,
  play,
  shortestPath,
  typeAt,
  whyNot,
  type KidMove,
  type Placement,
} from './board'
import type { CaptureBoard, KidLine, KidTask, ReachBoard, TapBoard } from './types'

/** One position of a task as the child sees it. */
export type Question =
  | ({ kind: 'reach'; limit: number } & ReachBoard)
  | ({ kind: 'capture' } & CaptureBoard)
  | ({ kind: 'tap'; wrong: KidLine } & TapBoard)

const mirrorUci = (uci: string) =>
  mirrorSquare(uci.slice(0, 2) as Square) + mirrorSquare(uci.slice(2, 4) as Square)

export const toMove = (uci: string): KidMove => ({
  from: uci.slice(0, 2) as Square,
  to: uci.slice(2, 4) as Square,
})

/** How many different positions a task has: its own ones, then the same ones mirrored. */
export const questionCount = (task: KidTask): number => task.boards.length * 2

/** The `serial`-th position of a task; it starts over after the last one. */
export function questionOf(task: KidTask, serial: number): Question {
  const index = serial % questionCount(task)
  const mirrored = index >= task.boards.length
  const at = index % task.boards.length
  switch (task.kind) {
    case 'reach': {
      const base = task.boards[at]!
      const own = { kind: task.kind, limit: task.limit }
      if (!mirrored) return { ...own, ...base }
      return {
        ...own,
        board: mirrorBoard(base.board),
        from: mirrorSquare(base.from),
        goals: base.goals.map(mirrorSquare),
      }
    }
    case 'capture': {
      const base = task.boards[at]!
      if (!mirrored) return { kind: task.kind, ...base }
      return { kind: task.kind, board: mirrorBoard(base.board), good: base.good.map(mirrorUci) }
    }
    case 'tap': {
      const base = task.boards[at]!
      const own = { kind: task.kind, wrong: task.wrong }
      if (!mirrored) return { ...own, ...base }
      return {
        ...own,
        board: mirrorBoard(base.board),
        options: base.options.map(mirrorSquare),
        answer: mirrorSquare(base.answer),
        ...(base.lights ? { lights: base.lights.map(mirrorSquare) } : {}),
        ...(base.show ? { show: base.show.map(mirrorUci) } : {}),
      }
    }
  }
}

/** Where the child is inside one question. */
export interface PlayState {
  board: Placement
  /** Goals still to visit (reach tasks). */
  left: readonly Square[]
  /** Where the piece that has to get there stands now (reach tasks). */
  runner: Square | null
  used: number
}

export function startPlay(question: Question): PlayState {
  return {
    board: question.board,
    left: question.kind === 'reach' ? question.goals : [],
    runner: question.kind === 'reach' ? question.from : null,
    used: 0,
  }
}

export type Verdict =
  | { kind: 'right'; state: PlayState }
  /** A step on the way; the question goes on. */
  | { kind: 'step'; state: PlayState }
  /** `state` is set when the move was played before it turned out wrong. */
  | { kind: 'wrong'; say: KidLine; state?: PlayState }
  /** Legal, but not what was asked: the piece goes back and nothing is counted. */
  | { kind: 'neutral'; say: KidLine; state?: PlayState }
  | { kind: 'ignore' }

/** "The rook goes straight." and so on, by piece letter. */
const SHAPE_LINES = {
  p: 'kids.no.p',
  n: 'kids.no.n',
  b: 'kids.no.b',
  r: 'kids.no.r',
  q: 'kids.no.q',
  k: 'kids.no.k',
} as const satisfies Record<string, KidLine>

/** Why a piece cannot go there, in the words of the lesson. */
export function illegalLine(board: Placement, { from, to }: KidMove): KidLine {
  const type = typeAt(board, from)
  if (!type) return 'kids.no.blocked'
  return whyNot(board, from, to) === 'blocked' ? 'kids.no.blocked' : SHAPE_LINES[type]
}

/** Judges a move the child tried. */
export function judgeMove(question: Question, state: PlayState, move: KidMove): Verdict {
  const { board } = state
  if (question.kind === 'tap' || move.from === move.to || colorAt(board, move.from) !== 'w') {
    return { kind: 'ignore' }
  }
  // Dropping a piece on a friend is a slip of the finger more often than an answer.
  if (colorAt(board, move.to) === 'w') return { kind: 'ignore' }
  const legal = legalMoves(board).some((m) => m.from === move.from && m.to === move.to)

  if (question.kind === 'capture') {
    const target = colorAt(board, move.to) === 'b'
    if (!legal) return { kind: target ? 'wrong' : 'neutral', say: illegalLine(board, move) }
    const next = { ...state, board: play(board, move), used: 1 }
    if (question.good.includes(move.from + move.to)) return { kind: 'right', state: next }
    return target
      ? { kind: 'wrong', say: 'kids.wrong.other', state: next }
      : { kind: 'neutral', say: 'kids.neutral.noCapture', state: next }
  }

  if (!legal) return { kind: 'wrong', say: illegalLine(board, move) }
  const runs = move.from === state.runner
  const next: PlayState = {
    board: play(board, move),
    left: runs ? state.left.filter((goal) => goal !== move.to) : state.left,
    runner: runs ? move.to : state.runner,
    used: state.used + 1,
  }
  if (next.left.length === 0) return { kind: 'right', state: next }
  if (next.used >= question.limit) return { kind: 'wrong', say: 'kids.wrong.limit', state: next }
  return { kind: 'step', state: next }
}

/** Judges a tap on the board for "point at it" questions. */
export function judgeTap(question: Question, state: PlayState, square: Square): Verdict {
  if (question.kind !== 'tap' || !question.options.includes(square)) return { kind: 'ignore' }
  if (square === question.answer) return { kind: 'right', state }
  return { kind: 'wrong', say: question.wrong }
}

/** The next right move, shown after the third mistake; null for questions answered with a tap. */
export function nextMove(question: Question, state: PlayState): KidMove | null {
  if (question.kind === 'capture') return toMove(question.good[0]!)
  if (question.kind !== 'reach' || !state.runner) return null
  const path = shortestPath(state.board, state.runner, state.left, question.limit - state.used)
  return path ? { from: state.runner, to: path[0]! } : null
}

/** Pieces worth looking at first, for the first hint. */
export function hintSquares(question: Question, state: PlayState): Square[] {
  if (question.kind === 'reach') return state.runner ? [state.runner] : []
  if (question.kind === 'capture') return [...new Set(question.good.map((m) => toMove(m).from))]
  return []
}
