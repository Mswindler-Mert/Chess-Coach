import { describe, expect, it } from 'vitest'
import { ALL_STARS, armyOf, foundAt, nextStar, SHELF } from './army'
import { KID_PATH } from './path'
import {
  everythingOpen,
  newProgress,
  totalStars,
  withFinish,
  type KidProgressMap,
} from './progress'

const DAY = '2027-01-02'
const finished = (...ids: string[]): KidProgressMap =>
  Object.fromEntries(ids.map((id) => [id, withFinish(newProgress(id), false, DAY)]))

describe('the army', () => {
  it('starts with an empty table', () => {
    expect(armyOf({})).toEqual([])
    expect(armyOf({ knight: { ...newProgress('knight'), startedOn: DAY } })).toEqual([])
  })

  it('grows with the first four stops', () => {
    expect(armyOf(finished('rook-bishop'))).toEqual(['r', 'b'])
    expect(armyOf(finished('rook-bishop', 'queen-king', 'knight'))).toEqual([
      'r',
      'b',
      'q',
      'k',
      'n',
    ])
    expect(armyOf(finished('rook-bishop', 'queen-king', 'knight', 'pawn'))).toEqual(SHELF)
  })

  it('has every piece in exactly one stop', () => {
    expect(KID_PATH.flatMap((n) => foundAt(n.id)).toSorted()).toEqual(SHELF.toSorted())
    expect(foundAt('set-up')).toEqual([])
  })
})

describe('stars', () => {
  const open = Object.fromEntries(everythingOpen(DAY).map((p) => [p.stopId, p]))
  const full = Object.fromEntries(
    Object.values(open).map((p) => [p.stopId, { ...p, secondStar: true, thirdStarOn: DAY }]),
  )

  it('counts three for each numbered stop', () => {
    expect(ALL_STARS).toBe(51)
    expect(totalStars(full)).toBe(ALL_STARS)
  })

  it('finds the first stop with a star left', () => {
    expect(nextStar(open)).toBe('rook-bishop')
    expect(nextStar({ ...full, knight: open.knight! })).toBe('knight')
    expect(nextStar(full)).toBeNull()
  })
})
