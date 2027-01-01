import type { PieceSymbol, Square } from 'chess.js'
import { attacks, other, safeMoves, wayMoves } from './attack'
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
import { bestCapture, gainOf, worthOf } from './exchange'
import type {
  CaptureBoard,
  KidLine,
  KidTask,
  MoveAim,
  MoveBoard,
  ReachBoard,
  TapBoard,
} from './types'

/** One position of a task as the child sees it. */
export type Question =
  | ({ kind: 'reach'; limit: number } & ReachBoard)
  | ({ kind: 'capture' } & CaptureBoard)
  | ({ kind: 'move'; aim: MoveAim } & MoveBoard)
  | ({ kind: 'tap'; wrong: KidLine; sight: boolean } & TapBoard)

const mirrorUci = (uci: string) =>
  mirrorSquare(uci.slice(0, 2) as Square) + mirrorSquare(uci.slice(2, 4) as Square)

export const toMove = (uci: string): KidMove => ({
  from: uci.slice(0, 2) as Square,
  to: uci.slice(2, 4) as Square,
})

const uciOf = ({ from, to }: KidMove) => from + to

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
    case 'move': {
      const base = task.boards[at]!
      const own = { kind: task.kind, aim: task.aim }
      if (!mirrored) return { ...own, ...base }
      return {
        ...own,
        board: mirrorBoard(base.board),
        good: base.good.map(mirrorUci),
        ...(base.asleep ? { asleep: base.asleep.map(mirrorSquare) } : {}),
      }
    }
    case 'tap': {
      const base = task.boards[at]!
      const own = { kind: task.kind, wrong: task.wrong, sight: task.sight ?? false }
      if (!mirrored) return { ...own, ...base }
      return {
        ...own,
        board: mirrorBoard(base.board),
        options: base.options.map(mirrorSquare),
        answers: base.answers.map(mirrorSquare),
        ...(base.viewers ? { viewers: base.viewers.map(mirrorSquare) } : {}),
        ...(base.lights ? { lights: base.lights.map(mirrorSquare) } : {}),
        ...(base.show ? { show: base.show.map(mirrorUci) } : {}),
      }
    }
  }
}

/** Where the child is inside one question. */
export interface PlayState {
  board: Placement
  /** Goals still to visit, or answers still to find. */
  left: readonly Square[]
  /** Where the piece that has to get there stands now (reach tasks). */
  runner: Square | null
  used: number
}

export function startPlay(question: Question): PlayState {
  return {
    board: question.board,
    left:
      question.kind === 'reach' ? question.goals : question.kind === 'tap' ? question.answers : [],
    runner: question.kind === 'reach' ? question.from : null,
    used: 0,
  }
}

export type Verdict =
  | { kind: 'right'; state: PlayState }
  /** A step on the way; the question goes on. */
  | { kind: 'step'; state: PlayState }
  /**
   * `state` is set when the move was played before it turned out wrong, `reply` when the lynx then
   * shows why.
   */
  | { kind: 'wrong'; say: KidLine; state?: PlayState; reply?: KidMove }
  /** Not what was asked: the piece goes back and nothing is counted. */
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
} as const satisfies Record<PieceSymbol, KidLine>

/** "The pawn takes back.": the piece that just took something is lost. */
const BACK_LINES = {
  p: 'kids.back.p',
  n: 'kids.back.n',
  b: 'kids.back.b',
  r: 'kids.back.r',
  q: 'kids.back.q',
  k: 'kids.back.k',
} as const satisfies Record<PieceSymbol, KidLine>

/** "The lynx takes your knight." A king is never taken. */
const LOSE_LINES = {
  p: 'kids.lose.p',
  n: 'kids.lose.n',
  b: 'kids.lose.b',
  r: 'kids.lose.r',
  q: 'kids.lose.q',
  k: 'kids.wrong.other',
} as const satisfies Record<PieceSymbol, KidLine>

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
  if (question.kind === 'move') return judgeAim(question, state, move)
  const legal = legalMoves(board).some((m) => m.from === move.from && m.to === move.to)

  if (question.kind === 'capture') {
    const target = colorAt(board, move.to) === 'b'
    if (!legal) return { kind: target ? 'wrong' : 'neutral', say: illegalLine(board, move) }
    const next = { ...state, board: play(board, move), used: 1 }
    if (question.good.includes(uciOf(move))) return { kind: 'right', state: next }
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

/** From the river on the ways are known: only what a move leads to counts. */
function judgeAim(
  question: Extract<Question, { kind: 'move' }>,
  state: PlayState,
  move: KidMove,
): Verdict {
  const { board } = state
  if (question.asleep?.includes(move.from)) return { kind: 'neutral', say: 'kids.neutral.asleep' }
  if (!wayMoves(board, 'w').some((m) => m.from === move.from && m.to === move.to)) {
    return { kind: 'neutral', say: illegalLine(board, move) }
  }
  const next: PlayState = { ...state, board: play(board, move), used: state.used + 1 }
  if (question.good.includes(uciOf(move))) return { kind: 'right', state: next }
  const took = colorAt(board, move.to) === 'b'
  if (question.aim === 'take' && !took) return { kind: 'neutral', say: 'kids.neutral.noCapture' }

  const reply = bestCapture(next.board, 'b')?.move
  if (!reply) return { kind: 'wrong', say: 'kids.wrong.better', state: next }
  const say =
    took && reply.to === move.to
      ? BACK_LINES[typeAt(next.board, reply.from)!]
      : LOSE_LINES[typeAt(next.board, reply.to)!]
  return { kind: 'wrong', say, state: next, reply }
}

/** Judges a tap on the board for "point at it" questions. */
export function judgeTap(question: Question, state: PlayState, square: Square): Verdict {
  if (question.kind !== 'tap' || !question.options.includes(square)) return { kind: 'ignore' }
  if (!question.answers.includes(square)) return { kind: 'wrong', say: question.wrong }
  if (!state.left.includes(square)) return { kind: 'ignore' }
  const next = { ...state, left: state.left.filter((answer) => answer !== square) }
  return { kind: next.left.length === 0 ? 'right' : 'step', state: next }
}

/** The next right move, shown after the third mistake; null for questions answered with a tap. */
export function nextMove(question: Question, state: PlayState): KidMove | null {
  if (question.kind === 'capture' || question.kind === 'move') return toMove(question.good[0]!)
  if (question.kind !== 'reach' || !state.runner) return null
  const path = shortestPath(state.board, state.runner, state.left, question.limit - state.used)
  return path ? { from: state.runner, to: path[0]! } : null
}

/** Pieces worth looking at first, for the first hint. */
export function hintSquares(question: Question, state: PlayState): Square[] {
  if (question.kind === 'reach') return state.runner ? [state.runner] : []
  if (question.kind === 'tap') return [...(question.viewers ?? [])]
  return [...new Set(question.good.map((m) => toMove(m).from))]
}

/** Empty squares a piece looks at: its line of sight, without giving away who stands at its end. */
export const sightOf = (board: Placement, square: Square): Square[] =>
  attacks(board, square).filter((seen) => !board[seen])

/** Squares where the piece on `from` would be lost: what the lantern shows. */
export function riskyWays(board: Placement, from: Square): Square[] {
  const color = colorAt(board, from)
  if (!color) return []
  return wayMoves(board, color)
    .filter((move) => move.from === from)
    .filter((move) => {
      const next = play(board, move)
      return safeMoves(next, other(color)).some(
        (reply) => reply.to === move.to && worthOf(next, reply) > gainOf(board, move),
      )
    })
    .map((move) => move.to)
}

/**
 * What to look at before answering: the piece the question is about, the enemy pieces that can take
 * something now, or the ones that would take back. A child who answers too fast has to point at one
 * of them before going on.
 */
export function lookFirst(question: Question): Square[] {
  if (question.kind === 'tap') return [...(question.viewers ?? [])]
  if (question.kind !== 'move') return []
  const { board } = question
  const found = new Set<Square>()
  if (question.aim === 'save') {
    for (const move of safeMoves(board, 'b')) {
      if (board[move.to] && worthOf(board, move) > 0) found.add(move.from)
    }
    return [...found]
  }
  const state = startPlay(question)
  for (const move of wayMoves(board, 'w')) {
    const verdict = judgeMove(question, state, move)
    if (verdict.kind === 'wrong' && verdict.reply) found.add(verdict.reply.from)
  }
  return [...found]
}
