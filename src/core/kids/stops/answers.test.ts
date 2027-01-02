import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { tr } from '../../../i18n/tr'
import { SQUARES, toFen, type Placement } from '../board'
import {
  judgeMove,
  judgeTap,
  questionCount,
  questionOf,
  startPlay,
  type Question,
} from '../question'
import type { KidLine } from '../types'
import { KID_STOPS } from './index'

/**
 * What the words of a question mean, worked out with chess.js alone. Whatever a child may rightly
 * answer to the words must be taken, never ignored or called wrong: the positions may not hold a
 * second right answer that the lesson forgot about.
 */
const all = KID_STOPS.flatMap((stop) =>
  stop.tasks.flatMap((task) =>
    Array.from({ length: questionCount(task) }, (_, i): [string, KidLine, Question] => [
      `${task.id} #${i}`,
      task.say,
      questionOf(task, i),
    ]),
  ),
)

const chessOf = (board: Placement, turn: Color = 'w') =>
  new Chess(toFen(board, turn), { skipValidation: true })

const piecesOf = (board: Placement, color: Color, type?: PieceSymbol) =>
  (Object.keys(board) as Square[]).filter(
    (square) => board[square]![0] === color && (!type || board[square]![1]!.toLowerCase() === type),
  )

/** The squares a side takes on with pieces of a kind. */
const takenBy = (board: Placement, color: Color, type?: PieceSymbol) => [
  ...new Set(
    chessOf(board, color)
      .moves({ verbose: true })
      .filter((m) => m.captured && (!type || m.piece === type))
      .map((m) => m.to),
  ),
]

/** Whether the piece on `from` can get to `to` in any number of moves, the others standing still. */
function gets(board: Placement, from: Square, to: (square: Square) => boolean): boolean {
  const piece = board[from]!
  const seen = new Set<Square>([from])
  const queue: Square[] = [from]
  for (const square of queue) {
    if (to(square)) return true
    const { [from]: _gone, ...others } = board
    for (const m of chessOf({ ...others, [square]: piece }).moves({ square, verbose: true })) {
      if (!seen.has(m.to)) {
        seen.add(m.to)
        queue.push(m.to)
      }
    }
  }
  return false
}

type Answers = (board: Placement, options: readonly Square[]) => Square[]

const bishopLights: Answers = (board, options) => {
  const bishop = piecesOf(board, 'w', 'b')[0]!
  return options.filter((light) => gets(board, bishop, (square) => square === light))
}

/** The meaning of every question that is answered by pointing. A new one has to be added here. */
const POINTED: Partial<Record<KidLine, Answers>> = {
  'kids.task.bishopWhichLight': bishopLights,
  'kids.task.recallBishop': bishopLights,
  'kids.task.pawnCanQueen': (board) =>
    piecesOf(board, 'w', 'p').filter((pawn) => gets(board, pawn, (square) => square[1] === '8')),
  'kids.task.pawnCanTwo': (board) =>
    chessOf(board)
      .moves({ verbose: true })
      .filter((m) => m.piece === 'p' && Number(m.to[1]) - Number(m.from[1]) === 2)
      .map((m) => m.from),
  'kids.task.rookSees': (board) => takenBy(board, 'w', 'r'),
  'kids.task.bishopSees': (board) => takenBy(board, 'w', 'b'),
  'kids.task.lynxRookSees': (board) => takenBy(board, 'b', 'r'),
  'kids.task.lynxKnightSees': (board) => takenBy(board, 'b', 'n'),
  'kids.task.lynxPawnSees': (board) => takenBy(board, 'b', 'p'),
  'kids.task.lynxSees': (board) => takenBy(board, 'b'),
  'kids.task.recallUnguarded': (board) =>
    piecesOf(board, 'w').filter((square) => !chessOf(board).isAttacked(square, 'w')),
}

describe('the words of a question and what is taken as an answer', () => {
  const pointed = all.filter(([, , q]) => q.kind === 'tap')
  it.each(pointed)('%s: every square the words mean is taken, and no other', (_, say, q) => {
    if (q.kind !== 'tap') throw new Error('not a tap')
    const meaning = POINTED[say]
    // A new question has to be given its meaning above.
    expect([tr[say], typeof meaning]).toEqual([tr[say], 'function'])
    const right = meaning!(q.board, q.options).sort()
    expect(right).toEqual([...q.answers].sort())
    const taken = SQUARES.filter((square) => {
      const { kind } = judgeTap(q, startPlay(q), square)
      return kind === 'right' || kind === 'step'
    })
    expect(taken.sort()).toEqual(right)
  })

  const free: ReadonlySet<KidLine> = new Set([
    'kids.task.takeFree',
    'kids.task.recallFree',
    'kids.task.recallWhichFree',
    'kids.task.checkAndTake',
  ])
  const takingFree = all.filter(([, say]) => free.has(say))
  it.each(takingFree)('%s: every piece that is free can be taken', (_, say, q) => {
    if (q.kind !== 'move') throw new Error('not a move')
    const check = say === 'kids.task.checkAndTake'
    const moves = chessOf(q.board)
      .moves({ verbose: true })
      .filter((m) => m.captured && !q.asleep?.includes(m.from))
      .filter((m) => {
        const after = new Chess(m.after, { skipValidation: true })
        if (check && !after.inCheck()) return false
        return !after.moves({ verbose: true }).some((reply) => reply.to === m.to)
      })
      .map((m) => m.from + m.to)
    expect(moves.length).toBeGreaterThan(0)
    for (const uci of moves) {
      const verdict = judgeMove(q, startPlay(q), {
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
      })
      expect([uci, verdict.kind]).toEqual([uci, 'right'])
    }
  })
})
