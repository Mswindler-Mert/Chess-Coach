import { Chess, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { hasMessage } from '../../../i18n'
import {
  colorAt,
  legalMoves,
  movesFrom,
  play,
  shortestPath,
  SQUARES,
  toFen,
  typeAt,
  type KidMove,
  type Placement,
} from '../board'
import { attackersOf, inCheck, wayMoves } from '../attack'
import { worthOf } from '../exchange'
import { KID_PATH } from '../path'
import {
  judgeMove,
  judgeOver,
  judgeTap,
  lookFirst,
  questionCount,
  questionOf,
  rescueBy,
  staleWays,
  startPlay,
  toMove,
  type Question,
} from '../question'
import { taskOf } from '../session'
import type { KidTask } from '../types'
import { KID_GAMES, KID_STOPS } from './index'

const WATCH_LIMIT_MS = 15_000

/** Every position of every task, mirrored ones included. */
const all: [string, KidTask, Question][] = KID_STOPS.flatMap((stop) =>
  stop.tasks.flatMap((task) =>
    Array.from({ length: questionCount(task) }, (_, i): [string, KidTask, Question] => [
      `${task.id} #${i}`,
      task,
      questionOf(task, i),
    ]),
  ),
)

const captures = (board: Placement) =>
  legalMoves(board)
    .filter((m) => colorAt(board, m.to) === 'b')
    .map((m) => m.from + m.to)
    .sort()

/** Castling by the rules of chess.js, with king and rooks that have not moved. */
function castling(board: Placement): string[] {
  const rights = (board.h1 === 'wR' ? 'K' : '') + (board.a1 === 'wR' ? 'Q' : '')
  if (board.e1 !== 'wK' || !rights) return []
  return new Chess(toFen(board).replace(' w - ', ` w ${rights} `), { skipValidation: true })
    .moves({ verbose: true })
    .filter((m) => m.isKingsideCastle() || m.isQueensideCastle())
    .map((m) => m.from + m.to)
}

describe('positions', () => {
  it.each(all)('%s has no pawn on the first or last rank', (_, __, { board }) => {
    const pawns = (Object.keys(board) as Square[]).filter((s) => typeAt(board, s) === 'p')
    expect(pawns.filter((s) => s[1] === '1' || s[1] === '8')).toEqual([])
  })

  const reach = all.filter(([, task]) => task.kind === 'reach')
  it.each(reach)('%s needs exactly the announced number of moves', (_, __, q) => {
    if (q.kind !== 'reach') throw new Error('not a walk')
    expect(colorAt(q.board, q.from)).toBe('w')
    for (const goal of q.goals) expect(colorAt(q.board, goal)).not.toBe('w')
    expect(shortestPath(q.board, q.from, q.goals)).toHaveLength(q.limit)
  })

  const capture = all.filter(([, task]) => task.kind === 'capture')
  it.each(capture)('%s has one capture and other pieces to be fooled by', (_, __, q) => {
    if (q.kind !== 'capture') throw new Error('not a capture')
    expect(captures(q.board)).toEqual([...q.good].sort())
    expect(q.good).toHaveLength(1)
    const enemies = Object.values(q.board).filter((piece) => piece[0] === 'b')
    expect(enemies.length).toBeGreaterThanOrEqual(2)
  })

  const tap = all.filter(([, task]) => task.kind === 'tap')
  it.each(tap)('%s: the moves shown after the answer are legal', (_, __, q) => {
    if (q.kind !== 'tap') throw new Error('not a tap')
    expect(q.options).toEqual(expect.arrayContaining([...q.answers]))
    expect(q.options.length).toBeGreaterThan(q.answers.length)
    let board = q.board
    for (const uci of q.show ?? []) {
      const move = toMove(uci)
      expect(movesFrom(board, move.from)).toContain(move.to)
      board = play(board, move)
    }
  })

  const move = all.filter(([, task]) => task.kind === 'move')
  const pays = move.filter(([, , q]) => q.kind === 'move' && (q.aim === 'take' || q.aim === 'save'))
  it.each(pays)('%s: exactly the moves that pay (or lose nothing) are right', (_, __, q) => {
    if (q.kind !== 'move') throw new Error('not a move')
    const awake = wayMoves(q.board, 'w').filter((m) => !q.asleep?.includes(m.from))
    const pool = awake.filter((m) => q.aim === 'save' || colorAt(q.board, m.to) === 'b')
    const worth = pool.map((m) => ({ uci: m.from + m.to, worth: worthOf(q.board, m) }))
    const bar = q.aim === 'save' ? 0 : Math.max(...worth.map((m) => m.worth))
    const right = worth.filter((m) => m.worth >= bar).map((m) => m.uci)
    expect(right.sort()).toEqual([...q.good].sort())
    expect(bar).toBeGreaterThanOrEqual(0)
    expect(pool.length).toBeGreaterThan(q.good.length)
    for (const square of q.asleep ?? []) {
      expect(attackersOf(q.board, square, 'b')).not.toEqual([])
    }
  })

  // Which moves are legal and what is check or mate comes from chess.js here, not from our own code.
  const inTwo = move.filter(([, , q]) => q.kind === 'move' && q.then)
  const aboutKings = move.filter((entry) => !pays.includes(entry) && !inTwo.includes(entry))
  it.each(aboutKings)('%s: exactly the moves that do what was asked are right', (_, __, q) => {
    if (q.kind !== 'move') throw new Error('not a move')
    const { board, aim } = q
    const after = (m: KidMove) => new Chess(toFen(play(board, m), 'b'), { skipValidation: true })
    const legal = legalMoves(board).map((m) => ({
      uci: m.from + m.to,
      king: typeAt(board, m.from) === 'k',
      took: colorAt(board, m.to) === 'b',
      check: after(m).inCheck(),
      mate: after(m).isCheckmate(),
      worth: worthOf(board, m),
    }))
    const most = Math.max(...legal.map((m) => m.worth))
    const does: Record<string, (m: (typeof legal)[number]) => boolean> = {
      check: (m) => m.check && m.worth >= 0,
      checkTake: (m) => m.check && m.took && m.worth > 0,
      king: (m) => m.king,
      kingTake: (m) => m.king && m.took,
      escape: (m) => m.worth >= 0,
      best: (m) => m.worth === most,
      mate: (m) => m.mate,
    }
    const right = legal.filter(does[aim]!)
    expect(right.map((m) => m.uci).sort()).toEqual([...q.good].sort())
    expect(wayMoves(board, 'w').length).toBeGreaterThan(q.good.length)
    // The word "mate" comes up later; before that no answer may end the game.
    expect(right.every((m) => m.mate === (aim === 'mate'))).toBe(true)
    // The lynx is never in check already, and the child only when it has to get out.
    expect(new Chess(toFen(board, 'b'), { skipValidation: true }).inCheck()).toBe(false)
    expect(new Chess(toFen(board), { skipValidation: true }).inCheck()).toBe(
      aim === 'escape' || aim === 'best',
    )
  })

  const mates = (board: Placement) =>
    legalMoves(board).filter((m) =>
      new Chess(toFen(play(board, m), 'b'), { skipValidation: true }).isCheckmate(),
    )
  it.each(inTwo)('%s: only one move forces mate in two', (_, __, q) => {
    if (q.kind !== 'move') throw new Error('not a move')
    expect(mates(q.board)).toEqual([])
    const forcing = legalMoves(q.board).filter((m) => {
      const next = play(q.board, m)
      const replies = legalMoves(next, 'b')
      return replies.length > 0 && replies.every((reply) => mates(play(next, reply)).length > 0)
    })
    expect(forcing.map((m) => m.from + m.to)).toEqual(q.good)
    const next = play(q.board, toMove(q.good[0]!))
    const reply = toMove(q.then!.reply)
    expect(movesFrom(next, reply.from)).toContain(reply.to)
    expect(mates(play(next, reply)).map((m) => m.from + m.to)).toEqual(q.then!.good)
  })

  const rescues = all.filter(([, task]) => task.kind === 'rescue')
  it.each(rescues)('%s: the answers are exactly the ways out', (_, __, q) => {
    if (q.kind !== 'rescue') throw new Error('not a rescue')
    const chess = new Chess(toFen(q.board, 'b'), { skipValidation: true })
    const ways = legalMoves(q.board, 'b').flatMap((m) =>
      typeAt(q.board, m.from) === 'k' ? [m.to] : [m.from, m.to],
    )
    expect([...new Set(ways)].sort()).toEqual([...q.answers].sort())
    expect(chess.inCheck()).toBe(q.ending === 'mate')
    for (const answer of q.answers) {
      expect(judgeTap(q, startPlay(q), answer).kind).toBe('right')
      const shown = rescueBy(q.board, answer)!
      expect(movesFrom(q.board, shown.from)).toContain(shown.to)
      expect([shown.from, shown.to]).toContain(answer)
    }
    const over = judgeOver(q, startPlay(q))
    expect(over.kind).toBe(q.answers.length === 0 ? 'right' : 'wrong')
    expect(SQUARES.filter((s) => judgeTap(q, startPlay(q), s).kind === 'right')).toHaveLength(
      q.answers.length,
    )
  })

  const castles = all.filter(([, task]) => task.kind === 'castle')
  it.each(castles)('%s: castling is possible, or exactly one piece prevents it', (_, __, q) => {
    if (q.kind !== 'castle') throw new Error('not castling')
    expect(castling(q.board)).toEqual(q.good)
    expect(q.good.length).toBeLessThanOrEqual(1)
    const freeing = (Object.keys(q.board) as Square[]).filter((square) => {
      if (['wK', 'wR'].includes(q.board[square]!) || q.good.length > 0) return false
      const { [square]: _gone, ...rest } = q.board
      return castling(rest).length > 0
    })
    expect(freeing).toEqual(q.spoiler ? [q.spoiler] : [])
    const right = SQUARES.filter((s) => judgeTap(q, startPlay(q), s).kind === 'right')
    expect(right).toEqual(freeing)
    for (const to of ['g1', 'c1'] as const) {
      const verdict = judgeMove(q, startPlay(q), { from: 'e1', to })
      expect(verdict.kind === 'right').toBe(q.good.includes(`e1${to}`))
    }
  })

  it('asks "castle, or why not" with both outcomes', () => {
    for (const stop of KID_STOPS) {
      for (const task of stop.tasks) {
        if (task.kind !== 'castle' || !task.find) continue
        const open = task.boards.map((board) => board.good.length > 0)
        expect(open).toContain(true)
        expect(open).toContain(false)
      }
    }
  })

  it('ends the two positions of a rescue differently, so one button does not solve both', () => {
    for (const stop of KID_STOPS) {
      for (const task of stop.tasks) {
        if (task.kind !== 'rescue') continue
        const over = task.boards.map((board) => board.answers.length === 0)
        expect([task.id, ...over].slice(1).sort()).toEqual([false, true])
      }
    }
  })

  it('tells why every wrong move is wrong', () => {
    for (const [name, , q] of move) {
      if (q.kind !== 'move') continue
      for (const m of wayMoves(q.board, 'w')) {
        const verdict = judgeMove(q, startPlay(q), m)
        if (verdict.kind !== 'wrong') continue
        expect([name, hasMessage(verdict.say)]).toEqual([name, true])
        const shown = !(
          inCheck(verdict.state!.board, 'w') ||
          [
            'kids.wrong.better',
            'kids.wrong.betterWay',
            'kids.wrong.notCheck',
            'kids.wrong.noTake',
            'kids.wrong.takeNoCheck',
            'kids.wrong.stalemate',
            'kids.wrong.twoMoves',
          ].includes(verdict.say)
        )
        expect([name, m, shown]).toEqual([name, m, Boolean(verdict.reply)])
      }
    }
  })

  it('asks for a different answer when a choice comes back', () => {
    for (const stop of KID_STOPS) {
      for (const task of stop.tasks.filter((t) => t.kind !== 'reach')) {
        // Here the side is given; only castling itself is practised.
        if (['16.1', '16.2'].includes(task.id)) continue
        const answers = Array.from({ length: questionCount(task) }, (_, i) => {
          const q = questionOf(task, i)
          if (q.kind === 'reach') return ''
          if (q.kind === 'castle') return q.good.join() + (q.spoiler ?? '')
          return q.kind === 'tap' || q.kind === 'rescue' ? q.answers.join() : q.good.join()
        })
        answers.forEach((answer, i) => expect(answer).not.toBe(answers[i + 1]))
      }
    }
  })

  it('does not always hide the same kind of piece behind a question', () => {
    for (const [stop, id] of [
      ['free-or-trap', '6.1'],
      ['free-or-trap', '6.2'],
      ['free-or-trap', '6.3'],
      ['free-or-trap', '6.4'],
      ['free-or-trap', '6.5'],
      ['free-or-trap', '6.6'],
      ['run-or-take', '7.6'],
      ['good-trade', '9.1'],
      ['good-trade', '9.2'],
      ['good-trade', '9.3'],
      ['give-check', '10.7'],
      ['give-check', '10.8'],
    ] as const) {
      const task = taskOf(
        KID_STOPS.find((s) => s.id === stop)!,
        id,
      )
      const taken = [0, 1].map((i) => {
        const q = questionOf(task, i)
        return q.kind === 'move' ? typeAt(q.board, toMove(q.good[0]!).to) : null
      })
      expect([id, taken[0] === taken[1]]).toEqual([id, false])
    }
  })

  it('gives at least three pieces to choose from in "free or trap"', () => {
    for (const [name, task, q] of move) {
      if (q.kind !== 'move' || !task.id.startsWith('6.')) continue
      const targets = new Set(captures(q.board).map((uci) => uci.slice(2)))
      expect([name, targets.size >= 3]).toEqual([name, true])
    }
  })
})

/** The position a task starts with. */
const first = (id: string) => {
  const stop = KID_STOPS.find((s) => s.tasks.some((t) => t.id === id))!
  return questionOf(taskOf(stop, id), 0)
}

/** The answers as the curriculum states them, apart from the code that holds them. */
describe('curriculum answers, river', () => {
  it.each([
    ['5.1', ['d6']],
    ['5.2', ['f4']],
    ['5.3', ['e5']],
    ['5.4', ['c3', 'f4']],
    ['5.5', ['d4']],
    ['5.6', ['e4']],
    ['6.7', ['b7']],
  ])('%s is answered with %j', (id, squares) => {
    expect(first(id)).toMatchObject({ kind: 'tap', answers: squares })
  })

  it.each([
    ['6.1', ['e4h4']],
    ['6.2', ['d4a7']],
    ['6.3', ['d1a4']],
    ['6.4', ['d3a3']],
    ['6.5', ['c3a5']],
    ['6.6', ['e4g3']],
    ['7.1', ['d4c6', 'd4f3']],
    ['7.2', ['g6g2']],
    ['7.3', ['d2f3']],
    ['7.4', ['b5e8']],
    ['7.5', ['b5c6', 'b5f1']],
    ['7.6', ['d5f7']],
    ['8.1', ['a1a5', 'a1e1']],
    ['8.2', ['c2c3']],
    ['8.3', ['c1e3']],
    ['8.4', ['b2b3', 'd2d3']],
    ['8.5', ['f2f3']],
    ['8.6', ['b1b4', 'b1b7', 'b1e1', 'd2d3']],
    ['8.7', ['c4b2', 'c4b6', 'c4d2', 'c4d6', 'c4e3', 'c4e5']],
    ['9.1', ['d4d8']],
    ['9.2', ['d3h3']],
    ['9.3', ['e4d6']],
    ['9.4', ['e4d5']],
    ['9.5', ['c1g5']],
    ['9.6', ['e2e3']],
  ])('%s is solved by %j', (id, good) => {
    const q = first(id)
    if (q.kind !== 'move') throw new Error('not a move')
    expect([...q.good].sort()).toEqual(good)
  })

  it('5.1 to 5.6: the answers are exactly the pieces that can be taken', () => {
    const looks = all.filter(([, task]) => /^5\.[1-6]$/.test(task.id))
    for (const [name, , q] of looks) {
      if (q.kind !== 'tap') throw new Error('not a tap')
      const side = colorAt(q.board, q.viewers![0]!)!
      const taken = wayMoves(q.board, side)
        .filter((m) => q.viewers!.includes(m.from) && q.board[m.to])
        .map((m) => m.to)
      expect([name, ...new Set(taken)].sort()).toEqual([name, ...q.answers].sort())
    }
  })

  it('6.7: three pieces are attacked and one of them has no guard', () => {
    const stop = KID_STOPS.find((s) => s.id === 'free-or-trap')!
    const task = taskOf(stop, '6.7')
    for (let i = 0; i < questionCount(task); i++) {
      const q = questionOf(task, i)
      if (q.kind !== 'tap') throw new Error('not a tap')
      const white = (Object.keys(q.board) as Square[]).filter((s) => colorAt(q.board, s) === 'w')
      const attacked = white.filter((s) => attackersOf(q.board, s, 'b').length > 0)
      expect(attacked.sort()).toEqual([...q.options].sort())
      expect(attacked.filter((s) => attackersOf(q.board, s, 'w').length === 0)).toEqual(q.answers)
    }
  })

  it('knows what to look at first', () => {
    expect(lookFirst(first('5.1'))?.squares).toEqual(['d1'])
    expect(lookFirst(first('6.1'))?.squares.sort()).toEqual(['a5', 'f8'])
    expect(lookFirst(first('1.1'))).toBeNull()
  })
})

describe('curriculum answers, forest', () => {
  it.each([
    ['10.1', ['b2b7', 'b2e2']],
    ['10.2', ['c1a3']],
    ['10.3', ['d2d8']],
    ['10.4', ['c6e7']],
    ['10.5', ['d4d5']],
    ['10.6', ['e4e5', 'e4f3']],
    ['10.7', ['e4f4']],
    ['10.8', ['d3a6']],
    ['11.1', ['g1g2']],
    ['11.2', ['e2f1', 'f3f1']],
    ['11.3', ['b4e1']],
    ['11.4', ['b1b2']],
    ['11.5', ['e1d1', 'e1f1']],
    ['11.6', ['g1g2']],
    ['11.7', ['b5e8']],
    ['11.8', ['b3g3']],
    ['12.1', ['a6a8']],
    ['12.2', ['b5d6']],
    ['12.3', ['f8g7']],
    ['12.4', ['d6c7']],
    ['12.5', ['f4c4']],
    ['12.6', ['g6f5']],
    ['12.7', ['f4g2', 'h1g1']],
  ])('%s is solved by %j', (id, good) => {
    const q = first(id)
    if (q.kind !== 'move') throw new Error('not a move')
    expect([...q.good].sort()).toEqual(good)
  })

  it('11.3 and 12.6: another kind of piece solves the second position', () => {
    for (const [stop, id] of [
      ['escape-check', '11.3'],
      ['safe-check', '12.5'],
      ['safe-check', '12.6'],
    ] as const) {
      const task = taskOf(
        KID_STOPS.find((s) => s.id === stop)!,
        id,
      )
      const movers = [0, 1].map((i) => {
        const q = questionOf(task, i)
        return q.kind === 'move' ? typeAt(q.board, toMove(q.good[0]!).from) : null
      })
      expect([id, movers[0] === movers[1]]).toEqual([id, false])
    }
  })
})

describe('curriculum answers, castle', () => {
  it.each([
    ['16.1', 'e1g1'],
    ['16.2', 'e1c1'],
    ['16.3', 'g1'],
    ['16.4', 'e8'],
    ['16.5', 'a6'],
    ['16.6', 'e1g1'],
    ['16.7', 'e1c1'],
  ])('%s: %s', (id, answer) => {
    const q = first(id)
    if (q.kind !== 'castle') throw new Error('not castling')
    expect(q.good[0] ?? q.spoiler).toBe(answer)
  })

  it('16.8 is solved by h6g7', () => {
    expect(first('16.8')).toMatchObject({ kind: 'move', good: ['h6g7'] })
  })

  it('16.6: the bishop looks at the rook, and that does not matter', () => {
    const q = first('16.6')
    expect(judgeTap(q, startPlay(q), 'b7')).toMatchObject({
      kind: 'wrong',
      say: 'kids.castle.rookIsFine',
    })
  })
})

describe('curriculum answers, mountain', () => {
  it.each([
    ['13.1', []],
    ['13.2', ['h7']],
    ['13.3', ['b5', 'e8']],
    ['13.4', []],
    ['13.5', ['b8', 'c6', 'd8']],
    ['13.6', ['g7']],
    ['13.7', []],
    ['14.8', ['d8', 'e7', 'f8']],
    ['15.1', []],
    ['15.2', ['h5', 'h6', 'h7']],
    ['15.3', []],
  ])('%s: the lynx gets away by %j', (id, answers) => {
    const q = first(id)
    if (q.kind !== 'rescue') throw new Error('not a rescue')
    expect([...q.answers].sort()).toEqual(answers)
  })

  it.each([
    ['13.8', 'a8a7'],
    ['14.1', 'b1b8'],
    ['14.4', 'e1e8'],
    ['14.5', 'b1b8'],
    ['14.6', 'h5h7'],
    ['14.7', 'g5e7'],
    ['15.4', 'f4f8'],
    ['15.5', 'e4h7'],
    ['15.6', 'd6d8'],
    ['15.7', 'h2a2'],
  ])('%s is solved by %s', (id, move) => {
    expect(first(id)).toMatchObject({ kind: 'move', good: [move] })
  })

  it.each([
    ['14.2', 'b1b7', 'e7e8', 'a6a8'],
    ['14.3', 'h1b1', 'b4a4', 'c8a8'],
  ])('%s is solved by %s, %s, %s', (id, one, reply, two) => {
    expect(first(id)).toMatchObject({ good: [one], then: { reply, good: [two] } })
  })

  it('15.4: seven moves end in stalemate', () => {
    const { board } = first('15.4')
    expect([...staleWays(board, 'f4'), ...staleWays(board, 'a6')]).toHaveLength(7)
  })

  it('15.6: taking the knight is stalemate, in both positions', () => {
    const task = taskOf(
      KID_STOPS.find((s) => s.id === 'stalemate')!,
      '15.6',
    )
    for (const serial of [0, 1]) {
      const { board } = questionOf(task, serial)
      const knight = (Object.keys(board) as Square[]).find((s) => board[s] === 'bN')!
      const rook = (Object.keys(board) as Square[]).find((s) => board[s] === 'wR')!
      expect(staleWays(board, rook)).toContain(knight)
    }
  })
})

describe('curriculum answers, meadow', () => {
  it.each([
    ['1.1', 1],
    ['1.2', 2],
    ['1.4', 3],
    ['2.1', 1],
    ['2.2', 2],
    ['2.3', 3],
    ['3.1', 1],
    ['3.2', 2],
    ['3.4', 2],
    ['3.5', 3],
    ['3.6', 2],
    ['3.7', 3],
    ['4.1', 1],
    ['4.4', 2],
  ])('%s takes %i moves', (id, moves) => {
    expect(first(id)).toMatchObject({ kind: 'reach', limit: moves })
  })

  it.each([
    ['1.5', 'b1g6'],
    ['2.4', 'd1g4'],
    ['3.3', 'e4f6'],
    ['4.2', 'e4d5'],
    ['4.3', 'c4b5'],
    ['4.5', 'a8h1'],
  ])('%s is solved by %s', (id, move) => {
    expect(first(id)).toMatchObject({ kind: 'capture', good: [move] })
  })

  it.each([
    ['1.3', 'a8'],
    ['2.5', 'h8'],
    ['4.6', 'd5'],
    ['4.7', 'b2'],
  ])('%s is answered with %s', (id, square) => {
    expect(first(id)).toMatchObject({ kind: 'tap', answers: [square] })
  })

  it.each(['1.3', '2.5'])('%s: the bishop reaches only one of the four lights', (id) => {
    const stop = KID_STOPS.find((s) => s.tasks.some((t) => t.id === id))!
    const task = taskOf(stop, id)
    for (let i = 0; i < questionCount(task); i++) {
      const q = questionOf(task, i)
      if (q.kind !== 'tap') throw new Error('not a tap')
      const from = Object.keys(q.board)[0] as Square
      expect(q.options).toHaveLength(4)
      expect(q.options.filter((light) => shortestPath(q.board, from, [light]))).toEqual(q.answers)
    }
  })

  it('4.6: only the answer has an open way to the last rank', () => {
    const task = taskOf(
      KID_STOPS.find((s) => s.id === 'pawn')!,
      '4.6',
    )
    for (let i = 0; i < questionCount(task); i++) {
      const q = questionOf(task, i)
      if (q.kind !== 'tap') throw new Error('not a tap')
      const open = q.options.filter((pawn) => movesFrom(q.board, pawn).length > 0)
      expect(open).toEqual(q.answers)
      const answer = q.answers[0]!
      expect(shortestPath(q.board, answer, [`${answer[0]}8` as Square])).not.toBeNull()
    }
  })

  it('4.7: only the answer may take two steps, each pawn with its own light', () => {
    const task = taskOf(
      KID_STOPS.find((s) => s.id === 'pawn')!,
      '4.7',
    )
    for (let i = 0; i < questionCount(task); i++) {
      const q = questionOf(task, i)
      if (q.kind !== 'tap') throw new Error('not a tap')
      const two = q.options.filter((pawn) =>
        movesFrom(q.board, pawn).includes(`${pawn[0]}${Number(pawn[1]) + 2}` as Square),
      )
      expect(two).toEqual(q.answers)
      expect(q.lights!.map((light) => light[0])).toEqual(q.options.map((pawn) => pawn[0]))
    }
  })
})

describe('stops', () => {
  it.each(KID_STOPS.map((stop) => [stop.id, stop] as const))(
    '%s shows only legal moves, in at most 15 seconds',
    (_, stop) => {
      let board: Placement = {}
      for (const step of stop.watch) {
        if (step.board) board = step.board
        if (!step.move) continue
        const [from, to] = step.move
        const ways = [...movesFrom(board, from).map((way) => from + way), ...castling(board)]
        expect(ways).toContain(from + to)
        board = play(board, { from, to })
      }
      expect(stop.watch.reduce((sum, step) => sum + step.ms, 0)).toBeLessThanOrEqual(WATCH_LIMIT_MS)
    },
  )

  it.each(KID_STOPS.flatMap(({ id, explore }) => (explore ? [[id, explore] as const] : [])))(
    '%s: every light of the free part can be reached',
    (_, explore) => {
      const white = (Object.keys(explore.board) as Square[]).filter(
        (square) => colorAt(explore.board, square) === 'w',
      )
      expect(explore.lights).toHaveLength(4)
      const unreachable = explore.lights.filter(
        (light) => !white.some((from) => shortestPath(explore.board, from, [light])),
      )
      expect(unreachable).toEqual([])
    },
  )

  it('has a picture for the first screen of every stop', () => {
    expect(KID_STOPS.filter((stop) => !stop.cover && !stop.explore)).toEqual([])
  })

  it('has between 5 and 8 tasks per stop, with a known quiz', () => {
    for (const stop of KID_STOPS) {
      expect(stop.tasks.length).toBeGreaterThanOrEqual(5)
      expect(stop.tasks.length).toBeLessThanOrEqual(8)
      expect(new Set(stop.quiz).size).toBe(3)
      for (const id of stop.quiz) expect(() => taskOf(stop, id)).not.toThrow()
    }
  })
})

describe('the path', () => {
  it('has 17 stops and 4 small games, in order, each with a name', () => {
    expect(KID_PATH.filter((n) => n.no !== null).map((n) => n.no)).toEqual(
      Array.from({ length: 17 }, (_, i) => i + 1),
    )
    expect(KID_PATH.filter((n) => n.no === null)).toHaveLength(4)
    const texts = KID_PATH.flatMap((n) => [n.name, n.goal])
    expect(texts.filter((key) => !hasMessage(key))).toEqual([])
  })

  it('knows every stop and game that can be played', () => {
    for (const id of [...KID_STOPS.map((s) => s.id), ...KID_GAMES]) {
      expect(KID_PATH.some((n) => n.id === id)).toBe(true)
    }
  })
})
