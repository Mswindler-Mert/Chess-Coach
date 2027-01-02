import type { PieceSymbol, Square } from 'chess.js'
import {
  attacks,
  checkersOf,
  inCheck,
  isStalemate,
  kingOf,
  other,
  safeMoves,
  wayMoves,
} from './attack'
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
import { castleWays, type CastleBar } from './castle'
import { bestCapture, gainOf, worthOf } from './exchange'
import type {
  CastleBoard,
  CaptureBoard,
  KidLine,
  KidTask,
  MoveAim,
  MoveBoard,
  ReachBoard,
  RescueBoard,
  RescueTask,
  TapBoard,
} from './types'

/** One position of a task as the child sees it. */
export type Question =
  | ({ kind: 'reach'; limit: number } & ReachBoard)
  | ({ kind: 'capture' } & CaptureBoard)
  | ({ kind: 'move'; aim: MoveAim; ask?: KidLine } & MoveBoard)
  | ({ kind: 'tap'; wrong: KidLine; sight: boolean } & TapBoard)
  | ({ kind: 'rescue'; ending: RescueTask['ending'] } & RescueBoard)
  | ({ kind: 'castle'; ask: KidLine; find: boolean } & CastleBoard)

const mirrorUci = (uci: string) =>
  mirrorSquare(uci.slice(0, 2) as Square) + mirrorSquare(uci.slice(2, 4) as Square)

export const toMove = (uci: string): KidMove => ({
  from: uci.slice(0, 2) as Square,
  to: uci.slice(2, 4) as Square,
})

const uciOf = ({ from, to }: KidMove) => from + to

/** How many different positions a task has: its own ones, then the same ones mirrored. */
export const questionCount = (task: KidTask): number =>
  task.boards.length * (task.fixed || task.kind === 'castle' ? 1 : 2)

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
      const own = { kind: task.kind, aim: task.aim, ...(task.ask ? { ask: task.ask } : {}) }
      if (!mirrored) return { ...own, ...base }
      return {
        ...own,
        board: mirrorBoard(base.board),
        good: base.good.map(mirrorUci),
        ...(base.asleep ? { asleep: base.asleep.map(mirrorSquare) } : {}),
        ...(base.then
          ? { then: { reply: mirrorUci(base.then.reply), good: base.then.good.map(mirrorUci) } }
          : {}),
      }
    }
    case 'rescue': {
      const base = task.boards[at]!
      const own = { kind: task.kind, ending: task.ending }
      if (!mirrored) return { ...own, ...base }
      return { ...own, board: mirrorBoard(base.board), answers: base.answers.map(mirrorSquare) }
    }
    case 'castle':
      return { kind: task.kind, ask: task.ask, find: task.find ?? false, ...task.boards[at]! }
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
  /** `say` replaces the praise of the task. */
  | { kind: 'right'; state: PlayState; say?: KidLine }
  /** A step on the way; the question goes on, after the lynx's `reply` if there is one. */
  | { kind: 'step'; state: PlayState; reply?: KidMove }
  /**
   * `state` is set when the move was played before it turned out wrong, `reply` when the lynx then
   * shows why. `title` replaces "That was not it." when half of the move was right.
   */
  | { kind: 'wrong'; say: KidLine; title?: KidLine; state?: PlayState; reply?: KidMove }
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

/** "The rook looks there.": the king may not go to that square. */
const LOOKS_LINES = {
  p: 'kids.looks.p',
  n: 'kids.looks.n',
  b: 'kids.looks.b',
  r: 'kids.looks.r',
  q: 'kids.looks.q',
  k: 'kids.looks.k',
} as const satisfies Record<PieceSymbol, KidLine>

/** "The pawn guards it.": the king may not take that piece. */
const GUARDS_LINES = {
  p: 'kids.guards.p',
  n: 'kids.guards.n',
  b: 'kids.guards.b',
  r: 'kids.guards.r',
  q: 'kids.guards.q',
  k: 'kids.guards.k',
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
  if (question.kind === 'tap' || question.kind === 'rescue') return { kind: 'ignore' }
  if (question.kind === 'castle') return judgeCastle(state, move)
  if (move.from === move.to || colorAt(board, move.from) !== 'w') return { kind: 'ignore' }
  // Dropping a piece on a friend is a slip of the finger more often than an answer.
  if (colorAt(board, move.to) === 'w') return { kind: 'ignore' }
  if (question.kind === 'move') return judgeAim(question, state, move)
  const legal = legalMoves(board).some((m) => m.from === move.from && m.to === move.to)

  if (question.kind === 'capture') {
    const target = colorAt(board, move.to) === 'b'
    if (!legal) {
      const say = illegalLine(board, move)
      return target ? { kind: 'wrong', say } : { kind: 'neutral', say }
    }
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

/** Why the own king is in danger after a move. */
function dangerLine(board: Placement, move: KidMove, next: Placement): KidLine {
  const color = colorAt(board, move.from)!
  if (typeAt(board, move.from) !== 'k') {
    return inCheck(board, color) ? 'kids.wrong.stillCheck' : 'kids.wrong.exposed'
  }
  const by = typeAt(next, checkersOf(next, color)[0]!)!
  return (board[move.to] ? GUARDS_LINES : LOOKS_LINES)[by]
}

/** What was right about a move that is wrong all the same. */
const HALF_LINES: Partial<Record<MoveAim, KidLine>> = {
  check: 'kids.half.check',
  checkTake: 'kids.half.check',
  escape: 'kids.half.escaped',
  best: 'kids.half.escaped',
}

/** The right moves now: after the lynx's answer in a mate in two they are others. */
const goodNow = (question: CaptureBoard | MoveBoard, state: PlayState): readonly string[] =>
  'then' in question && question.then && state.used > 0 ? question.then.good : question.good

/** From the river on the ways are known: only what a move leads to counts. */
function judgeAim(
  question: Extract<Question, { kind: 'move' }>,
  state: PlayState,
  move: KidMove,
): Verdict {
  const { board } = state
  const { aim } = question
  if (question.asleep?.includes(move.from)) return { kind: 'neutral', say: 'kids.neutral.asleep' }
  if (!wayMoves(board, 'w').some((m) => m.from === move.from && m.to === move.to)) {
    return { kind: 'neutral', say: illegalLine(board, move) }
  }
  const next: PlayState = { ...state, board: play(board, move), used: state.used + 1 }
  const first = question.then !== undefined && state.used === 0
  if (goodNow(question, state).includes(uciOf(move))) {
    return first
      ? { kind: 'step', state: next, reply: toMove(question.then!.reply) }
      : { kind: 'right', state: next }
  }
  if (inCheck(next.board, 'w')) {
    return { kind: 'wrong', say: dangerLine(board, move, next.board), state: next }
  }
  const took = colorAt(board, move.to) === 'b'
  if (aim === 'take' && !took) return { kind: 'neutral', say: 'kids.neutral.noCapture' }
  if (aim === 'kingTake' && !took) return { kind: 'neutral', say: 'kids.neutral.noTake' }
  if (first) {
    const reply = bestCapture(next.board, 'b')?.move
    if (!reply) return { kind: 'wrong', say: 'kids.wrong.twoMoves', state: next }
    return { kind: 'wrong', say: LOSE_LINES[typeAt(next.board, reply.to)!], state: next, reply }
  }
  if (aim === 'check' || aim === 'checkTake' || aim === 'mate') {
    if (aim === 'mate' && isStalemate(next.board, 'b')) {
      return { kind: 'wrong', say: 'kids.wrong.stalemate', state: next }
    }
    if (!inCheck(next.board, 'b')) {
      const say = aim === 'checkTake' && took ? 'kids.wrong.takeNoCheck' : 'kids.wrong.notCheck'
      return { kind: 'wrong', say, state: next }
    }
    if (aim === 'mate') return escapes(next)
  }

  const title = HALF_LINES[aim]
  const half = title ? { title } : {}
  const reply = bestCapture(next.board, 'b')?.move
  if (!reply) {
    const say =
      aim === 'best'
        ? 'kids.wrong.betterWay'
        : aim === 'checkTake'
          ? 'kids.wrong.noTake'
          : 'kids.wrong.better'
    return { kind: 'wrong', say, state: next, ...half }
  }
  const say =
    took && reply.to === move.to
      ? BACK_LINES[typeAt(next.board, reply.from)!]
      : LOSE_LINES[typeAt(next.board, reply.to)!]
  return { kind: 'wrong', say, state: next, reply, ...half }
}

/** A check that is not mate: the lynx shows its way out, the best capture first. */
function escapes(next: PlayState): Verdict {
  const ways = safeMoves(next.board, 'b')
  const king = kingOf(next.board, 'b')
  const taking = bestCapture(next.board, 'b')?.move
  const reply = taking ?? ways.find((way) => way.from === king) ?? ways[0]!
  const say =
    colorAt(next.board, reply.to) === 'w'
      ? LOSE_LINES[typeAt(next.board, reply.to)!]
      : reply.from === king
        ? 'kids.wrong.kingRuns'
        : 'kids.wrong.stepsBetween'
  return { kind: 'wrong', title: 'kids.half.check', say, state: next, reply }
}

/** What the lynx does when the child pointed at `square`: the king runs there, a piece helps. */
export function rescueBy(board: Placement, square: Square): KidMove | null {
  const ways = safeMoves(board, 'b')
  const king = kingOf(board, 'b')
  return (
    ways.find((way) => way.from === king && way.to === square) ??
    ways.find((way) => way.from !== king && (way.to === square || way.from === square)) ??
    null
  )
}

function judgeRescue(
  question: Extract<Question, { kind: 'rescue' }>,
  state: PlayState,
  square: Square,
): Verdict {
  const { board } = state
  const king = kingOf(board, 'b')!
  // The king is not an answer: where could it go?
  if (square === king) return { kind: 'neutral', say: 'kids.rescue.king' }
  if (question.answers.includes(square)) return { kind: 'right', state }
  if (colorAt(board, square) === 'b') {
    const say = question.ending === 'mate' ? 'kids.rescue.cannotHelp' : 'kids.rescue.cannotMove'
    return { kind: 'wrong', say }
  }
  if (!attacks(board, king).includes(square)) return { kind: 'ignore' }
  const step = { from: king, to: square }
  const next = { ...state, board: play(board, step) }
  return { kind: 'wrong', say: dangerLine(board, step, next.board), state: next }
}

/** The child pressed "Mate!" (or "Stalemate!"): there is no way out. */
export function judgeOver(question: Question, state: PlayState): Verdict {
  if (question.kind !== 'rescue') return { kind: 'ignore' }
  const mate = question.ending === 'mate'
  if (question.answers.length === 0) {
    return { kind: 'right', state, say: mate ? 'kids.rescue.mate' : 'kids.rescue.stalemate' }
  }
  return {
    kind: 'wrong',
    say: mate ? 'kids.rescue.notMate' : 'kids.rescue.notStalemate',
    state,
    reply: rescueBy(state.board, question.answers[0]!)!,
  }
}

type CastleQuestion = Extract<Question, { kind: 'castle' }>

const BAR_LINES = {
  between: 'kids.castle.between',
  check: 'kids.castle.check',
  through: 'kids.castle.through',
} as const satisfies Record<CastleBar, KidLine>

const SPOILER_LINES = {
  between: 'kids.castle.noBetween',
  check: 'kids.castle.noCheck',
  through: 'kids.castle.noThrough',
} as const satisfies Record<CastleBar, KidLine>

function judgeCastle(state: PlayState, move: KidMove): Verdict {
  const { board } = state
  if (move.from === move.to || colorAt(board, move.from) !== 'w') return { kind: 'ignore' }
  // Castling is a move of the king, two squares; not of the rook, and not onto the rook.
  if (typeAt(board, move.from) !== 'k') return { kind: 'neutral', say: 'kids.castle.useKing' }
  const way = castleWays(board).find(({ move: { to } }) => to === move.to)
  if (way && !board[move.to]) {
    if (way.bar) return { kind: 'wrong', say: BAR_LINES[way.bar] }
    return { kind: 'right', state: { ...state, board: play(board, move), used: 1 } }
  }
  const step = wayMoves(board, 'w').some((m) => m.from === move.from && m.to === move.to)
  return step
    ? { kind: 'wrong', say: 'kids.castle.oneStep' }
    : { kind: 'neutral', say: 'kids.castle.twoSteps' }
}

/** A tap on a piece says: this one does not let the king castle. */
function judgeSpoiler(question: CastleQuestion, state: PlayState, square: Square): Verdict {
  const { board } = state
  if (!board[square] || board[square] === 'wK') return { kind: 'ignore' }
  if (!question.find) {
    return colorAt(board, square) === 'w'
      ? { kind: 'neutral', say: 'kids.castle.useKing' }
      : { kind: 'ignore' }
  }
  const ways = castleWays(board)
  if (square === question.spoiler) {
    return { kind: 'right', state, say: SPOILER_LINES[ways.find(({ bar }) => bar)!.bar!] }
  }
  if (question.good.length === 0) return { kind: 'wrong', say: 'kids.castle.notThat' }
  const atRook = attacks(board, square).some((seen) => board[seen] === 'wR')
  return {
    kind: 'wrong',
    say:
      atRook && colorAt(board, square) === 'b' ? 'kids.castle.rookIsFine' : 'kids.castle.possible',
  }
}

/** Why castling is not possible, as arrows from the pieces that prevent it. */
export const castleThreats = (board: Placement): KidMove[] =>
  castleWays(board)
    .filter(({ bar }) => bar === 'check' || bar === 'through')
    .flatMap(({ by }) => [...by])

/** Judges a tap on the board for questions that are answered by pointing. */
export function judgeTap(question: Question, state: PlayState, square: Square): Verdict {
  if (question.kind === 'rescue') return judgeRescue(question, state, square)
  if (question.kind === 'castle') return judgeSpoiler(question, state, square)
  if (question.kind !== 'tap' || !question.options.includes(square)) return { kind: 'ignore' }
  if (!question.answers.includes(square)) return { kind: 'wrong', say: question.wrong }
  if (!state.left.includes(square)) return { kind: 'ignore' }
  const next = { ...state, left: state.left.filter((answer) => answer !== square) }
  return { kind: next.left.length === 0 ? 'right' : 'step', state: next }
}

/** The next right move, shown after the third mistake; null for questions answered with a tap. */
export function nextMove(question: Question, state: PlayState): KidMove | null {
  if (question.kind === 'capture' || question.kind === 'move') {
    return toMove(goodNow(question, state)[0]!)
  }
  if (question.kind === 'castle') return question.good[0] ? toMove(question.good[0]) : null
  if (question.kind !== 'reach' || !state.runner) return null
  const path = shortestPath(state.board, state.runner, state.left, question.limit - state.used)
  return path ? { from: state.runner, to: path[0]! } : null
}

/** Questions about the lynx's king. */
const huntsKing = (aim: MoveAim) => aim === 'check' || aim === 'checkTake' || aim === 'mate'

/** Pieces worth looking at first, for the first hint. */
export function hintSquares(question: Question, state: PlayState): Square[] {
  if (question.kind === 'reach') return state.runner ? [state.runner] : []
  if (question.kind === 'tap') return [...(question.viewers ?? [])]
  if (question.kind === 'rescue') return [kingOf(question.board, 'b')!]
  if (question.kind === 'castle') return [kingOf(question.board, 'w')!]
  const own = goodNow(question, state).map((m) => toMove(m).from)
  const king = question.kind === 'move' && huntsKing(question.aim) && kingOf(state.board, 'b')
  return [...new Set(king ? [king, ...own] : own)]
}

/** Empty squares a piece looks at: its line of sight, without giving away who stands at its end. */
export const sightOf = (board: Placement, square: Square): Square[] =>
  attacks(board, square).filter((seen) => !board[seen])

/** Squares where the piece on `from` would be lost, or the king in check: what the lantern shows. */
export function riskyWays(board: Placement, from: Square): Square[] {
  const color = colorAt(board, from)
  if (!color) return []
  const king = typeAt(board, from) === 'k'
  return wayMoves(board, color)
    .filter((move) => move.from === from)
    .filter((move) => {
      const next = play(board, move)
      if (king) return inCheck(next, color)
      return safeMoves(next, other(color)).some(
        (reply) => reply.to === move.to && worthOf(next, reply) > gainOf(board, move),
      )
    })
    .map((move) => move.to)
}

/** Squares where the piece on `from` leaves the lynx without a move but not in check. */
export const staleWays = (board: Placement, from: Square): Square[] =>
  wayMoves(board, 'w')
    .filter((move) => move.from === from && isStalemate(play(board, move), 'b'))
    .map((move) => move.to)

/** What to look at before answering, and how the fox asks for it. */
export interface LookFirst {
  say: KidLine
  /** Any of them will do. */
  squares: Square[]
}

/**
 * The piece the question is about: the enemy piece that can take something now, that would take back,
 * that gives check or that guards the squares around. A child who answers too fast has to point at
 * it before going on.
 */
export function lookFirst(question: Question): LookFirst | null {
  const found = (say: KidLine, squares: Iterable<Square>): LookFirst | null => {
    const list = [...new Set(squares)]
    return list.length > 0 ? { say, squares: list } : null
  }
  if (question.kind === 'tap') return found('kids.gate.look', question.viewers ?? [])
  if (question.kind === 'rescue') {
    const checkers = checkersOf(question.board, 'b')
    return (
      found('kids.gate.checker', checkers) ??
      found('kids.gate.where', [kingOf(question.board, 'b')!])
    )
  }
  if (question.kind === 'castle') return found('kids.gate.own', [kingOf(question.board, 'w')!])
  if (question.kind !== 'move') return null
  const { board, aim } = question
  if (aim === 'save') {
    const attackers = safeMoves(board, 'b').filter((m) => board[m.to] && worthOf(board, m) > 0)
    return found(
      'kids.gate.save',
      attackers.map((m) => m.from),
    )
  }
  if (aim === 'escape' || aim === 'best') return found('kids.gate.check', checkersOf(board, 'w'))
  if (aim === 'king' || aim === 'kingTake') {
    const near = wayMoves(board, 'w').map((m) => play(board, m))
    return found(
      'kids.gate.king',
      near.flatMap((next) => checkersOf(next, 'w')),
    )
  }
  const state = startPlay(question)
  const takers = wayMoves(board, 'w').flatMap((move) => {
    const verdict = judgeMove(question, state, move)
    return verdict.kind === 'wrong' && verdict.reply ? [verdict.reply.from] : []
  })
  const king = kingOf(board, 'b')
  if (king && (aim === 'mate' || takers.length === 0)) return found('kids.gate.where', [king])
  return found('kids.gate.take', takers)
}
