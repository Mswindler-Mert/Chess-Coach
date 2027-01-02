import { describe, expect, it } from 'vitest'
import { questionOf } from './question'
import {
  answerRight,
  answerWrong,
  currentItem,
  currentQuestion,
  earnsSecondStar,
  firstTries,
  fitsStop,
  helpLevel,
  isFinished,
  markHinted,
  smallQuestion,
  startSession,
  taskOf,
  type Session,
} from './session'
import { KID_STOPS, stopOf } from './stops'

const stop = stopOf('rook-bishop')!

const solve = (session: Session, times: number) => {
  let next = session
  for (let i = 0; i < times; i++) next = answerRight(stop, next)
  return next
}

describe('a lesson', () => {
  it('finishes after one right answer per question', () => {
    const done = solve(startSession(stop, 'learn'), stop.tasks.length)
    expect(isFinished(done)).toBe(true)
    expect(firstTries(done)).toBe(5)
  })

  it('asks for two in a row, in new positions, after a wrong choice', () => {
    let s = solve(startSession(stop, 'learn'), 2)
    expect(currentItem(s)).toMatchObject({ task: '1.3', serial: 0 })
    s = answerWrong(stop, s)
    expect(currentItem(s)).toMatchObject({ task: '1.3', serial: 1 })
    s = answerRight(stop, s)
    expect(currentItem(s)).toMatchObject({ task: '1.3', serial: 2 })
    s = answerRight(stop, s)
    expect(currentItem(s)?.task).toBe('1.4')
    expect(s.items[2]).toMatchObject({ first: false, done: true })
  })

  it('counts only the pieces to take as the choices of a capture', () => {
    const queens = stopOf('queen-king')!
    let s = startSession(queens, 'learn')
    for (let i = 0; i < 3; i++) s = answerRight(queens, s)
    s = answerWrong(queens, s)
    expect(currentItem(s)?.task).toBe('2.4')
    // A queen has many moves, but only three pieces to take: one lucky guess is not enough.
    expect(s.need).toBe(2)
  })

  it('starts the row over after another mistake', () => {
    let s = solve(startSession(stop, 'learn'), 2)
    s = answerRight(stop, answerWrong(stop, s))
    s = answerRight(stop, answerWrong(stop, s))
    expect(currentItem(s)?.task).toBe('1.3')
  })

  it('keeps the board of a walk and asks for it once', () => {
    let s = answerWrong(stop, startSession(stop, 'learn'))
    expect(currentItem(s)).toMatchObject({ task: '1.1', serial: 0 })
    s = answerRight(stop, s)
    expect(currentItem(s)?.task).toBe('1.2')
  })

  it('helps in three steps, then brings the question back at the end', () => {
    let s = solve(startSession(stop, 'learn'), 2)
    const levels = [helpLevel(s)]
    for (let i = 0; i < 3; i++) {
      s = answerWrong(stop, s)
      levels.push(helpLevel(s))
    }
    expect(levels).toEqual([0, 0, 1, 2])
    s = answerRight(stop, s)
    expect(currentItem(s)?.task).toBe('1.4')
    expect(isFinished(s)).toBe(false)
    s = solve(s, 2)
    expect(currentItem(s)).toMatchObject({ task: '1.3', serial: 4, returned: 1 })
    expect(helpLevel(s)).toBe(0)
    expect(isFinished(answerRight(stop, s))).toBe(true)
  })

  it('never traps a child: the second time it is shown, the question is over', () => {
    let s = startSession(stop, 'learn')
    for (let round = 0; round < 2; round++) {
      while (currentItem(s) && !isFinished(s)) {
        if (round === 0 && s.queue.length === 1 && s.items[s.queue[0]!]!.returned === 1) break
        s = helpLevel(s) < 2 ? answerWrong(stop, s) : answerRight(stop, s)
      }
    }
    expect(isFinished(s)).toBe(true)
    expect(firstTries(s)).toBe(0)
  })

  describe('after the answer was shown', () => {
    /** The last move of a mate in two is the small form of 14.2; 14.1 has none. */
    const mates = stopOf('give-mate')!
    const shown = (at: number) => {
      let s = startSession(mates, 'learn')
      for (let i = 0; i < at; i++) s = answerRight(mates, s)
      for (let i = 0; i < 3; i++) s = answerWrong(mates, s)
      while (currentItem(s)!.returned === 0) s = answerRight(mates, s)
      return s
    }

    it('a small question comes first, then the whole one', () => {
      let s = shown(1)
      expect(currentItem(s)).toMatchObject({ task: '14.2', returned: 1, small: 0 })
      const { serial } = currentItem(s)!
      expect(currentQuestion(mates, s)).toEqual(smallQuestion(mates, s))
      s = answerRight(mates, s)
      expect(smallQuestion(mates, s)).toBeNull()
      expect(currentQuestion(mates, s)).toEqual(questionOf(taskOf(mates, '14.2'), serial))
      expect(isFinished(answerRight(mates, s))).toBe(true)
    })

    it('comes at most twice and counts no mistakes', () => {
      let s = shown(1)
      const stars = firstTries(s)
      s = answerWrong(mates, s)
      expect(smallQuestion(mates, s)).not.toBeNull()
      expect(helpLevel(s)).toBe(0)
      s = answerWrong(mates, s)
      expect(smallQuestion(mates, s)).toBeNull()
      expect([s.wrongs, s.need, currentItem(s)!.returned]).toEqual([0, 1, 1])
      s = answerRight(mates, s)
      expect(isFinished(s)).toBe(true)
      expect(firstTries(s)).toBe(stars)
    })

    it('does not come in the middle of the whole question', () => {
      let s = answerRight(mates, shown(1))
      for (const level of [0, 1, 2]) {
        s = answerWrong(mates, s)
        expect([smallQuestion(mates, s), helpLevel(s)]).toEqual([null, level])
      }
      expect(isFinished(answerRight(mates, s))).toBe(true)
    })

    it('a question without a small form comes back whole', () => {
      const s = shown(0)
      expect(currentItem(s)!.task).toBe('14.1')
      expect(smallQuestion(mates, s)).toBeNull()
    })
  })

  it('does not count a question with a hint as a first try', () => {
    const s = answerRight(stop, markHinted(startSession(stop, 'learn')))
    expect(s.items[0]!.first).toBe(false)
    expect(s.hinted).toBe(false)
  })
})

describe('the second star', () => {
  it.each([
    [5, 3],
    [6, 4],
    [7, 5],
    [8, 5],
  ])('of %i questions needs %i first tries', (total, needed) => {
    const session = (right: number): Session => ({
      ...startSession(stop, 'learn'),
      items: Array.from({ length: total }, (_, i) => ({
        task: String(i),
        serial: 0,
        first: i < right,
        returned: 0,
        done: true,
      })),
    })
    expect(earnsSecondStar(session(needed - 1))).toBe(false)
    expect(earnsSecondStar(session(needed))).toBe(true)
  })
})

describe('quizzes', () => {
  it('skip asks three, the third star two, never the position of the lesson', () => {
    for (const s of KID_STOPS) {
      for (let seed = 0; seed < 12; seed++) {
        const skip = startSession(s, 'skip', seed)
        const star = startSession(s, 'star', seed)
        expect(skip.items).toHaveLength(3)
        expect(star.items).toHaveLength(2)
        for (const item of [...skip.items, ...star.items]) expect(item.serial).not.toBe(0)
      }
    }
  })

  it('end at the first mistake', () => {
    const s = answerWrong(stop, startSession(stop, 'skip', 3))
    expect(s.failed).toBe(true)
    expect(currentItem(s)).toBeNull()
    expect(isFinished(s)).toBe(false)
  })
})

it('drops a stored visit that belongs to other questions', () => {
  const session = startSession(stop, 'learn')
  expect(fitsStop(stop, session)).toBe(true)
  expect(fitsStop(stopOf('knight')!, session)).toBe(false)
  expect(fitsStop(stop, startSession(stop, 'skip'))).toBe(false)
})
