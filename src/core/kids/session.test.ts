import { describe, expect, it } from 'vitest'
import {
  answerRight,
  answerWrong,
  currentItem,
  earnsSecondStar,
  firstTries,
  fitsStop,
  helpLevel,
  isFinished,
  markHinted,
  startSession,
  type Session,
} from './session'
import { KID_STOPS, stopOf } from './stops'

const stop = stopOf('rook-bishop')!

const solve = (session: Session, times: number) => {
  let next = session
  for (let i = 0; i < times; i++) next = answerRight(next)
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
    s = answerRight(s)
    expect(currentItem(s)).toMatchObject({ task: '1.3', serial: 2 })
    s = answerRight(s)
    expect(currentItem(s)?.task).toBe('1.4')
    expect(s.items[2]).toMatchObject({ first: false, done: true })
  })

  it('starts the row over after another mistake', () => {
    let s = solve(startSession(stop, 'learn'), 2)
    s = answerRight(answerWrong(stop, s))
    s = answerRight(answerWrong(stop, s))
    expect(currentItem(s)?.task).toBe('1.3')
  })

  it('keeps the board of a walk and asks for it once', () => {
    let s = answerWrong(stop, startSession(stop, 'learn'))
    expect(currentItem(s)).toMatchObject({ task: '1.1', serial: 0 })
    s = answerRight(s)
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
    s = answerRight(s)
    expect(currentItem(s)?.task).toBe('1.4')
    expect(isFinished(s)).toBe(false)
    s = solve(s, 2)
    expect(currentItem(s)).toMatchObject({ task: '1.3', serial: 4, returned: 1 })
    expect(helpLevel(s)).toBe(0)
    expect(isFinished(answerRight(s))).toBe(true)
  })

  it('never traps a child: the second time it is shown, the question is over', () => {
    let s = startSession(stop, 'learn')
    for (let round = 0; round < 2; round++) {
      while (currentItem(s) && !isFinished(s)) {
        if (round === 0 && s.queue.length === 1 && s.items[s.queue[0]!]!.returned === 1) break
        s = helpLevel(s) < 2 ? answerWrong(stop, s) : answerRight(s)
      }
    }
    expect(isFinished(s)).toBe(true)
    expect(firstTries(s)).toBe(0)
  })

  it('does not count a question with a hint as a first try', () => {
    const s = answerRight(markHinted(startSession(stop, 'learn')))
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
