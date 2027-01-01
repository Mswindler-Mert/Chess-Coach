import type { Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { hasMessage } from '../../../i18n'
import {
  colorAt,
  legalMoves,
  movesFrom,
  play,
  shortestPath,
  typeAt,
  type Placement,
} from '../board'
import { KID_PATH } from '../path'
import { questionCount, questionOf, toMove, type Question } from '../question'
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

describe('positions', () => {
  it.each(all)('%s has no pawn on the first or last rank', (_, __, { board }) => {
    for (const square of Object.keys(board) as Square[]) {
      if (typeAt(board, square) === 'p') expect(['1', '8']).not.toContain(square[1])
    }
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
    expect(q.options).toContain(q.answer)
    let board = q.board
    for (const uci of q.show ?? []) {
      const move = toMove(uci)
      expect(movesFrom(board, move.from)).toContain(move.to)
      board = play(board, move)
    }
  })

  it('asks for a different answer when a choice comes back', () => {
    for (const stop of KID_STOPS) {
      for (const task of stop.tasks.filter((t) => t.kind !== 'reach')) {
        const answers = Array.from({ length: questionCount(task) }, (_, i) => {
          const q = questionOf(task, i)
          return q.kind === 'tap' ? q.answer : q.kind === 'capture' ? q.good.join() : ''
        })
        answers.forEach((answer, i) => expect(answer).not.toBe(answers[i + 1]))
      }
    }
  })
})

/** The answers as the curriculum states them, apart from the code that holds them. */
describe('curriculum answers, meadow', () => {
  const first = (id: string) => {
    const stop = KID_STOPS.find((s) => s.tasks.some((t) => t.id === id))!
    return questionOf(taskOf(stop, id), 0)
  }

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
    expect(first(id)).toMatchObject({ kind: 'tap', answer: square })
  })

  it.each(['1.3', '2.5'])('%s: the bishop reaches only one of the four lights', (id) => {
    const stop = KID_STOPS.find((s) => s.tasks.some((t) => t.id === id))!
    const task = taskOf(stop, id)
    for (let i = 0; i < questionCount(task); i++) {
      const q = questionOf(task, i)
      if (q.kind !== 'tap') throw new Error('not a tap')
      const from = Object.keys(q.board)[0] as Square
      expect(q.options).toHaveLength(4)
      expect(q.options.filter((light) => shortestPath(q.board, from, [light]))).toEqual([q.answer])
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
      expect(open).toEqual([q.answer])
      expect(shortestPath(q.board, q.answer, [`${q.answer[0]}8` as Square])).not.toBeNull()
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
      expect(two).toEqual([q.answer])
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
        expect(movesFrom(board, from), `${from}${to}`).toContain(to)
        board = play(board, { from, to })
      }
      expect(stop.watch.reduce((sum, step) => sum + step.ms, 0)).toBeLessThanOrEqual(WATCH_LIMIT_MS)
    },
  )

  it.each(KID_STOPS.map((stop) => [stop.id, stop] as const))(
    '%s: every light of the free part can be reached',
    (_, { explore }) => {
      const white = (Object.keys(explore.board) as Square[]).filter(
        (square) => colorAt(explore.board, square) === 'w',
      )
      expect(explore.lights).toHaveLength(4)
      for (const light of explore.lights) {
        expect(
          white.some((from) => shortestPath(explore.board, from, [light])),
          light,
        ).toBe(true)
      }
    },
  )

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
    for (const n of KID_PATH) {
      expect(hasMessage(n.name), n.name).toBe(true)
      expect(hasMessage(n.goal), n.goal).toBe(true)
    }
  })

  it('knows every stop and game that can be played', () => {
    for (const id of [...KID_STOPS.map((s) => s.id), ...KID_GAMES]) {
      expect(KID_PATH.some((n) => n.id === id)).toBe(true)
    }
  })
})
