import { describe, expect, it } from 'vitest'
import { newProgress, withFinish, type KidProgressMap } from './progress'
import { questionCount, questionOf } from './question'
import { reviewPick } from './review'
import { taskOf } from './session'
import { KID_STOPS, stopOf } from './stops'

const finished = (...stops: [string, boolean][]): KidProgressMap =>
  Object.fromEntries(
    stops.map(([id, second]) => [id, withFinish(newProgress(id), second, '2027-01-02')]),
  )

const all = finished(...KID_STOPS.map(({ id }): [string, boolean] => [id, true]))

describe('practising old stops', () => {
  it('waits until two stops are behind the child', () => {
    expect(reviewPick({}, 0)).toBeNull()
    expect(reviewPick(finished(['knight', true]), 0)).toBeNull()
    expect(reviewPick(finished(['knight', true], ['pawn', true]), 0)).not.toBeNull()
  })

  it('goes round all finished stops, the shaky ones twice', () => {
    const some = finished(['rook-bishop', true], ['queen-king', false], ['knight', true])
    const picked = Array.from({ length: 4 }, (_, seed) => reviewPick(some, seed)!.stopId)
    expect(picked.toSorted()).toEqual(['knight', 'queen-king', 'queen-king', 'rook-bishop'])
  })

  it('only asks questions that exist', () => {
    for (let seed = 0; seed < 200; seed++) {
      const { stopId, questions } = reviewPick(all, seed)!
      expect(questions.length).toBeGreaterThan(0)
      for (const { task, serial } of questions) {
        const found = taskOf(stopOf(stopId)!, task)
        expect([stopId, task, serial < questionCount(found)]).toEqual([stopId, task, true])
        expect(questionOf(found, serial).board).toBeDefined()
      }
    }
  })
})
