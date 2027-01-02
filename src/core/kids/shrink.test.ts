import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { wayMoves } from './attack'
import { toFen, type Placement } from './board'
import { judgeMove, questionCount, questionOf, startPlay, toMove, type Question } from './question'
import { shrink } from './shrink'
import { KID_STOPS } from './stops'

/**
 * Every small question there can be, checked with chess.js alone: none of the code that made it
 * smaller is used to find out what is right.
 */
type Choice = Extract<Question, { kind: 'move' | 'capture' }>

const all = KID_STOPS.flatMap((stop) =>
  stop.tasks.flatMap((task) =>
    Array.from({ length: questionCount(task) }, (_, i): [string, Question] => [
      `${task.id} #${i}`,
      questionOf(task, i),
    ]),
  ),
)
const small = all.flatMap(([name, whole]): [string, Choice, Choice][] => {
  const less = shrink(whole)
  return less ? [[name, less as Choice, whole as Choice]] : []
})
const fewer = small.filter(([, , whole]) => !('then' in whole && whole.then))
const lastMoves = small.filter((entry) => !fewer.includes(entry))

const chessOf = (board: Placement, turn: Color = 'w') =>
  new Chess(toFen(board, turn), { skipValidation: true })
/** Without castling, and a pawn always becomes a queen. */
const movesOf = (chess: Chess): Move[] =>
  chess.moves({ verbose: true }).filter((m) => !m.promotion || m.promotion === 'q')
const uci = (m: Move) => m.from + m.to

const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** What a move wins when both sides then go on taking as long as it pays. */
function worth(chess: Chess, move: Move): number {
  const wins = (move.captured ? WORTH[move.captured] : 0) + (move.promotion ? WORTH.q - 1 : 0)
  chess.move(move)
  const takes = movesOf(chess).filter((m) => m.captured)
  const best = Math.max(0, ...takes.map((m) => worth(chess, m)))
  chess.undo()
  return wins - best
}

function rightMoves(q: Choice): string[] {
  const chess = chessOf(q.board)
  const asleep = q.kind === 'move' ? (q.asleep ?? []) : []
  const moves = movesOf(chess)
    .filter((m) => !asleep.includes(m.from))
    .map((m) => {
      const next = new Chess(m.after, { skipValidation: true })
      return {
        uci: uci(m),
        took: Boolean(m.captured),
        king: m.piece === 'k',
        check: next.inCheck(),
        mate: next.isCheckmate(),
        worth: worth(chess, m),
      }
    })
  const takes = moves.filter((m) => m.took)
  if (q.kind === 'capture') return takes.map((m) => m.uci)
  const most = (from: typeof moves) => Math.max(...from.map((m) => m.worth))
  const does: Record<typeof q.aim, (m: (typeof moves)[number]) => boolean> = {
    take: (m) => m.took && m.worth === most(takes),
    save: (m) => m.worth >= 0,
    check: (m) => m.check && m.worth >= 0,
    checkTake: (m) => m.check && m.took && m.worth > 0,
    king: (m) => m.king,
    kingTake: (m) => m.king && m.took,
    escape: (m) => m.worth >= 0,
    best: (m) => m.worth === most(moves),
    mate: (m) => m.mate,
  }
  return moves.filter(does[q.aim]).map((m) => m.uci)
}

const count = (board: Placement) => Object.keys(board).length

describe('small questions', () => {
  it('exist for the lessons that are about looking at the whole board', () => {
    const tasks = new Set(small.map(([name]) => name.split(' ')[0]))
    expect(tasks.size).toBeGreaterThanOrEqual(20)
    expect(lastMoves.map(([name]) => name.split(' ')[0])).toEqual(
      expect.arrayContaining(['14.2', '14.3']),
    )
  })

  it.each(small)('%s: the answer is right, and the only one', (_, q) => {
    expect(q.good).toHaveLength(1)
    expect(rightMoves(q)).toEqual(q.good)
    expect(judgeMove(q, startPlay(q), toMove(q.good[0]!)).kind).toBe('right')
  })

  it.each(fewer)('%s: only pieces that do not matter are gone', (_, q, whole) => {
    expect(q.good).toEqual(whole.good)
    for (const [square, piece] of Object.entries(q.board)) {
      expect(whole.board[square as Square]).toBe(piece)
    }
    const kings = Object.entries(whole.board).filter(([, piece]) => piece[1] === 'K')
    for (const [square, king] of kings) expect(q.board[square as Square]).toBe(king)
    const gone = count(whole.board) - count(q.board)
    expect(gone > 1 || (gone === 1 && count(q.board) <= 5)).toBe(true)
  })

  it.each(fewer)('%s: who takes back in the whole question still does', (_, q, whole) => {
    const wrong = movesOf(chessOf(whole.board)).flatMap(({ from, to }) => {
      const before = judgeMove(whole, startPlay(whole), { from, to })
      return before.kind === 'wrong' ? [{ from, to, before }] : []
    })
    const taking = wrong.flatMap(({ before }) => (before.reply ? [before.reply.from] : []))
    expect(taking.filter((square) => q.board[square] !== whole.board[square])).toEqual([])
    const same = wrong.filter(
      ({ from, to }) => q.board[from] && Boolean(q.board[to]) === Boolean(whole.board[to]),
    )
    for (const { from, to, before } of same) {
      const after = judgeMove(q, startPlay(q), { from, to })
      expect(after).toMatchObject({ kind: 'wrong', say: before.say })
      expect('reply' in after && after.reply).toEqual('reply' in before && before.reply)
    }
  })

  it.each(fewer)('%s: there are still enough ways to be wrong', (_, q) => {
    // A move that leaves the king in check can be tried here, so it is not chess.js that counts.
    const wrong = wayMoves(q.board, 'w').filter(
      (m) => judgeMove(q, startPlay(q), m).kind === 'wrong',
    )
    const pieces = new Set(wrong.map((m) => m.from))
    expect(pieces.size >= 2 || wrong.length >= 8).toBe(true)
  })

  it.each(lastMoves)('%s: the position comes from the whole question', (_, q, whole) => {
    if (whole.kind !== 'move' || !whole.then) throw new Error('not a mate in two')
    const chess = chessOf(whole.board)
    chess.move(toMove(whole.good[0]!))
    chess.move(toMove(whole.then.reply))
    expect(toFen(q.board).split(' ')[0]).toBe(chess.fen().split(' ')[0])
  })
})
