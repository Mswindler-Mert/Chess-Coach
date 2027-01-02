import type { Square } from 'chess.js'
import { inCheck, isMate, kingOf, safeMoves, wayMoves } from './attack'
import { colorAt, legalMoves, play, toFen, typeAt, type KidMove, type Placement } from './board'
import { worthOf } from './exchange'
import { judgeMove, startPlay, toMove, type Question } from './question'

/** After taking pieces away, wrong answers by this many pieces or with this many moves are left. */
const WRONG_PIECES = 2
const WRONG_MOVES = 8
/** One piece less among many is not easier yet; it is when no more than this many are left. */
const FEW = 5

type Choice = Extract<Question, { kind: 'capture' | 'move' }>

const uci = ({ from, to }: KidMove) => from + to

/** Every right answer by the rules of the task, whatever its `good` says. */
function solve(question: Choice): string[] {
  const { board } = question
  if (question.kind === 'capture') {
    return legalMoves(board)
      .filter((m) => colorAt(board, m.to) === 'b')
      .map(uci)
  }
  const { aim, asleep } = question
  const moves = safeMoves(board, 'w')
    .filter((m) => !asleep?.includes(m.from))
    .map((move) => {
      const next = play(board, move)
      return {
        move,
        took: colorAt(board, move.to) === 'b',
        king: typeAt(board, move.from) === 'k',
        check: inCheck(next, 'b'),
        mate: isMate(next, 'b'),
        worth: worthOf(board, move),
      }
    })
  const most = (from: typeof moves) => Math.max(...from.map((m) => m.worth))
  const right = {
    take: () => {
      const takes = moves.filter((m) => m.took)
      return takes.filter((m) => m.worth === most(takes))
    },
    save: () => moves.filter((m) => m.worth >= 0),
    check: () => moves.filter((m) => m.check && m.worth >= 0),
    checkTake: () => moves.filter((m) => m.check && m.took && m.worth > 0),
    king: () => moves.filter((m) => m.king),
    kingTake: () => moves.filter((m) => m.king && m.took),
    escape: () => moves.filter((m) => m.worth >= 0),
    best: () => moves.filter((m) => m.worth === most(moves)),
    mate: () => moves.filter((m) => m.mate),
  }[aim]()
  return right.map((m) => uci(m.move))
}

/** What the lesson says to every move: the same moves have to be wrong for the same reason. */
function verdicts(question: Choice) {
  const state = startPlay(question)
  const asleep = question.kind === 'move' ? question.asleep : undefined
  const all = new Map<string, { move: KidMove; wrong: boolean; by?: Square; text: string }>()
  for (const move of wayMoves(question.board, 'w')) {
    if (asleep?.includes(move.from)) continue
    const verdict = judgeMove(question, state, move)
    const reply = 'reply' in verdict ? verdict.reply : undefined
    all.set(uci(move), {
      move,
      wrong: verdict.kind === 'wrong',
      ...(reply ? { by: reply.from } : {}),
      text: [verdict.kind, 'say' in verdict && verdict.say, reply && uci(reply)].join(),
    })
  }
  return all
}

const without = (board: Placement, square: Square): Placement => {
  const { [square]: _gone, ...rest } = board
  return rest
}

/** The same question with fewer pieces; null when too few can go. */
function withFewer(question: Choice): Choice | null {
  const answer = toMove(question.good[0]!)
  const before = verdicts(question)
  const keep = new Set<Square | null | undefined>([
    kingOf(question.board, 'w'),
    kingOf(question.board, 'b'),
    answer.from,
    answer.to,
    ...(question.kind === 'move' ? (question.asleep ?? []) : []),
    ...[...before.values()].map(({ by }) => by),
  ])
  const holds = (small: Choice): boolean => {
    if (solve(small).join() !== uci(answer)) return false
    const after = [...verdicts(small)]
    const wrong = after.filter(([, verdict]) => verdict.wrong)
    return (
      after.every(([key, { text }]) => (before.get(key)?.text ?? text) === text) &&
      (wrong.length >= WRONG_MOVES ||
        new Set(wrong.map(([, { move }]) => move.from)).size >= WRONG_PIECES)
    )
  }
  let small = question
  for (const square of Object.keys(question.board) as Square[]) {
    if (keep.has(square)) continue
    const fewer = { ...small, board: without(small.board, square) }
    if (holds(fewer)) small = fewer
  }
  const left = Object.keys(small.board).length
  const gone = Object.keys(question.board).length - left
  return gone > 1 || (gone === 1 && left <= FEW) ? small : null
}

const known = new Map<string, Question | null>()

/**
 * The same idea in a smaller position, for a child who was shown the answer: of a mate in two only
 * the last move, otherwise the same question without the pieces that do not matter. The answer stays
 * the same and the only one. Null for a question that cannot be made smaller this way.
 */
export function shrink(question: Question): Question | null {
  if (question.kind !== 'move' && question.kind !== 'capture') return null
  if (question.good.length !== 1) return null
  if (question.kind === 'move' && question.then) {
    const { then, good, board, aim } = question
    if (then.good.length !== 1) return null
    const next = play(play(board, toMove(good[0]!)), toMove(then.reply))
    return { kind: 'move', aim, board: next, good: then.good }
  }
  const key = toFen(question.board) + question.good[0] + question.kind
  let small = known.get(key)
  if (small === undefined) known.set(key, (small = withFewer(question)))
  return small
}
