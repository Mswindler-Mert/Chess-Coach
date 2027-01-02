import { describe, expect, it } from 'vitest'
import { startMatch } from './match'
import { KID_PATH } from './path'
import {
  canSkip,
  everythingOpen,
  isCamping,
  mergeKidProgress,
  newProgress,
  nextNode,
  nodeState,
  readKidProgress,
  starCount,
  starsOf,
  thirdStar,
  totalStars,
  withFinish,
  withMatch,
  withRound,
  withSave,
  withSkipTry,
  withStart,
  withStarTry,
  type KidProgressMap,
} from './progress'

const MON = '2027-01-04'
const TUE = '2027-01-05'

const finished = (count: number, day = MON): KidProgressMap =>
  Object.fromEntries(
    KID_PATH.slice(0, count).map((n) => [n.id, withFinish(newProgress(n.id), false, day)]),
  )

describe('the path', () => {
  it('opens one place at a time', () => {
    expect(nextNode({})?.id).toBe('rook-bishop')
    expect(nodeState({}, 'queen-king')).toBe('locked')
    const two = finished(2)
    expect(nodeState(two, 'queen-king')).toBe('done')
    expect(nodeState(two, 'knight')).toBe('current')
    expect(nextNode(finished(KID_PATH.length))).toBeNull()
  })
})

describe('looking around', () => {
  const all = Object.fromEntries(everythingOpen(MON).map((p) => [p.stopId, p]))

  it('has every place open, on the same day too', () => {
    expect(KID_PATH.filter(({ id }) => nodeState(all, id) !== 'done')).toEqual([])
    expect(KID_PATH.filter(({ id }) => isCamping(all, id, MON))).toEqual([])
  })
  it('makes records that a backup takes as they are', () => {
    for (const record of everythingOpen(MON)) {
      expect(readKidProgress(record)).toEqual(record)
    }
  })
})

describe('the daily limit', () => {
  const three = finished(3)
  it('makes camp after three new stops', () => {
    expect(isCamping(finished(2), 'knight', MON)).toBe(false)
    expect(isCamping(three, 'pawn', MON)).toBe(true)
    expect(isCamping(three, 'pawn', TUE)).toBe(false)
  })
  it('leaves old and already opened stops and the small games open', () => {
    expect(isCamping(three, 'knight', MON)).toBe(false)
    const open = { ...finished(2), pawn: withStart(newProgress('pawn'), MON) }
    expect(isCamping(open, 'pawn', MON)).toBe(false)
    expect(isCamping(finished(4), 'pawn-war', MON)).toBe(false)
  })
  it('counts the day a stop was opened, not the day it was finished', () => {
    const late = withFinish(withStart(newProgress('rook-bishop'), MON), false, TUE)
    expect(isCamping({ ...finished(3, TUE), 'rook-bishop': late }, 'pawn', TUE)).toBe(false)
  })
})

describe('stars', () => {
  it('keeps the second star when the stop is played again', () => {
    const once = withFinish(newProgress('knight'), true, MON)
    expect(starCount(starsOf(once))).toBe(2)
    const again = withFinish(once, false, TUE)
    expect(starsOf(again).second).toBe(true)
    expect(again.finishedOn).toBe(MON)
  })
  it('opens the third star on another day, once a day', () => {
    const p = withFinish(newProgress('knight'), false, MON)
    expect(thirdStar(undefined, MON)).toBe('none')
    expect(thirdStar(p, MON)).toBe('tomorrow')
    expect(thirdStar(p, TUE)).toBe('open')
    const missed = withStarTry(p, false, TUE)
    expect(thirdStar(missed, TUE)).toBe('tomorrow')
    expect(thirdStar(missed, '2027-01-06')).toBe('open')
    expect(thirdStar(withStarTry(p, true, TUE), TUE)).toBe('earned')
  })
  it('counts numbered stops only', () => {
    expect(totalStars(finished(5))).toBe(4)
  })
})

it('offers the skip quiz once a day until the stop is done', () => {
  const p = newProgress('knight')
  expect(canSkip(undefined, MON)).toBe(true)
  expect(canSkip(withSkipTry(p, MON), MON)).toBe(false)
  expect(canSkip(withSkipTry(p, MON), TUE)).toBe(true)
  expect(canSkip(withFinish(p, false, MON), TUE)).toBe(false)
})

describe('small games', () => {
  it('finish with a win or with the second round', () => {
    const p = newProgress('pawn-war')
    expect(withRound(p, true, MON).finishedOn).toBe(MON)
    const lost = withRound(p, false, MON)
    expect(lost).toMatchObject({ finishedOn: null, lostRounds: 1 })
    expect(withRound(lost, false, MON)).toMatchObject({ finishedOn: MON, lostRounds: 0 })
    const done = withRound(p, true, MON)
    expect(withRound(done, false, TUE)).toBe(done)
  })
})

describe('the first real game', () => {
  const left = withSave(newProgress('first-game'), { phase: 'match', match: startMatch() }, MON)

  it('ends the journey whatever its result', () => {
    const lost = withMatch(left, false, TUE)
    expect(lost).toMatchObject({ startedOn: MON, finishedOn: TUE, save: null })
    expect(starsOf(lost)).toEqual({ first: true, second: false, third: false })
  })
  it('gives a star for a win and one for the next win, and takes none away', () => {
    const won = withMatch(withMatch(left, false, MON), true, MON)
    expect(starsOf(won)).toEqual({ first: true, second: true, third: false })
    const again = withMatch(won, true, TUE)
    expect(starsOf(again)).toEqual({ first: true, second: true, third: true })
    expect(withMatch(again, false, TUE)).toEqual(again)
  })
})

describe('backups', () => {
  it('reads back what was written, without an unfinished visit', () => {
    const p = withFinish(newProgress('knight'), true, MON)
    expect(readKidProgress(JSON.parse(JSON.stringify(p)))).toEqual(p)
    expect(readKidProgress({ ...p, save: { phase: 'tasks' } })?.save).toBeNull()
  })
  it.each([
    null,
    'knight',
    {},
    { ...newProgress('knight'), startedOn: 'today' },
    { ...newProgress('knight'), lostRounds: -1 },
    { ...newProgress('knight'), secondStar: 1 },
    { ...newProgress('knight'), updatedAt: null },
  ])('rejects %j', (value) => {
    expect(readKidProgress(value)).toBeNull()
  })
  it('keeps everything earned on either device', () => {
    const here = { ...withFinish(newProgress('knight'), false, TUE), updatedAt: 5 }
    const other = { ...withFinish(newProgress('knight'), true, MON), updatedAt: 3 }
    const merged = mergeKidProgress(here, other)
    expect(merged).toMatchObject({ finishedOn: MON, secondStar: true, updatedAt: 5 })
    expect(mergeKidProgress(newProgress('a'), newProgress('a'))).toEqual(newProgress('a'))
  })
})
