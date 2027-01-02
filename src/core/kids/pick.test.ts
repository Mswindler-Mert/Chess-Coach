import { describe, expect, it } from 'vitest'
import {
  codeOf,
  MAX_PICKED,
  openedStops,
  pickedSession,
  readChallenge,
  readCode,
  suggest,
} from './pick'
import { newProgress } from './progress'
import { questionCount, questionOf } from './question'
import { currentQuestion, taskOf } from './session'
import { KID_STOPS, stopOf } from './stops'
import { nodeOf } from './path'

describe('the code of a question', () => {
  it('leads back to every position of every task', () => {
    for (const stop of KID_STOPS) {
      const stopId = nodeOf(stop.id)!.id
      for (const { id: task } of stop.tasks) {
        for (let serial = 0; serial < questionCount(taskOf(stop, task)); serial++) {
          const picked = { stopId, questions: [{ task, serial }] }
          expect(codeOf(picked)).toMatch(/^\d{1,2}-\d{2}$/)
          expect(readCode(codeOf(picked))).toEqual(picked)
        }
      }
    }
  })

  it('takes a serial that has gone round', () => {
    const count = questionCount(taskOf(stopOf('knight')!, '3.3'))
    const at = (serial: number) =>
      codeOf({ stopId: 'knight', questions: [{ task: '3.3', serial }] })
    expect(at(count + 1)).toBe(at(1))
  })

  it('drops what does not exist, what is too much and what comes twice', () => {
    expect(readCode('6-52-99-00-x-31')?.questions).toEqual([
      { task: '6.5', serial: 1 },
      { task: '6.3', serial: 0 },
    ])
    expect(readCode('6-11-21-31-41')?.questions).toHaveLength(3)
    expect(readCode('6-11-12')?.questions).toEqual([{ task: '6.1', serial: 0 }])
    expect(readCode(' 6 52 ')?.questions).toHaveLength(1)
  })

  it.each(['', '6', '6-', '17-11', '99-11', '-11', '6-5', '6-521', 'abc', '<b>-11', '06-11'])(
    '%j is nothing',
    (code) => {
      expect(readCode(code)).toBeNull()
    },
  )

  it('becomes a lesson with these questions', () => {
    const stop = stopOf('free-or-trap')!
    const session = pickedSession(readCode('6-52-31')!.questions)
    expect(currentQuestion(stop, session)).toEqual(questionOf(taskOf(stop, '6.5'), 1))
    expect(session.queue).toEqual([0, 1])
  })
})

describe('a challenge', () => {
  const opened = (...ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { ...newProgress(id), startedOn: '2027-01-01' }]))

  it('has up to three questions of different tasks, each time others, never the first position', () => {
    for (const stop of KID_STOPS) {
      const stopId = nodeOf(stop.id)!.id
      const codes = new Set<string>()
      for (let seed = 0; seed < 4; seed++) {
        const questions = suggest(stopId, seed)
        expect(questions).toHaveLength(Math.min(MAX_PICKED, stop.tasks.length))
        expect(questions.every(({ serial }) => serial > 0)).toBe(true)
        const code = codeOf({ stopId, questions })
        expect(readCode(code)).toEqual({ stopId, questions })
        codes.add(code)
      }
      expect(codes.size).toBe(4)
    }
  })

  it('is only from stops the child has opened', () => {
    const all = opened('knight', 'free-or-trap', 'pawn-race', 'intro')
    expect(openedStops(all)).toEqual(['knight', 'free-or-trap'])
    expect(readChallenge(all, '6-52-31')?.questions).toHaveLength(2)
    expect(readChallenge(all, '7-41')).toBeNull()
    expect(readChallenge(all, 'x')).toBeNull()
    expect(readChallenge({}, '6-52')).toBeNull()
  })
})
