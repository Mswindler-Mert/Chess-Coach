import { describe, expect, it } from 'vitest'
import {
  daysOf,
  finish,
  goTo,
  IDLE_MS,
  markHint,
  markLight,
  markResult,
  markRight,
  markUndo,
  markWrong,
  MAX_VISITS,
  mergeVisits,
  openLog,
  readVisit,
  rest,
  touch,
  type Log,
} from './visits'

const T0 = new Date(2027, 0, 4, 17, 0).getTime()
const SEC = 1000
const begin = (at = '5.1'): Log => goTo(openLog('who-sees-whom', 'learn', false, T0), at, T0)
const TRIED = { board: '8/8/8/8/8/8/8/R7', move: 'a1a7', lights: ['a7'] }

describe('the time played', () => {
  it('runs from touch to touch and stops after a minute without one', () => {
    let log = touch(begin(), T0 + 20 * SEC)
    expect(log.visit).toMatchObject({ playedMs: 20 * SEC, lulls: 0 })
    log = touch(log, T0 + 20 * SEC + 10 * IDLE_MS)
    expect(log.visit).toMatchObject({ playedMs: 20 * SEC + IDLE_MS, lulls: 1 })
  })
  it('leaves out the time in the background', () => {
    let log = rest(begin(), T0 + 5 * SEC)
    log = touch(log, T0 + 600 * SEC)
    log = touch(log, T0 + 602 * SEC)
    expect(log.visit).toMatchObject({ playedMs: 7 * SEC, lulls: 0 })
    expect(log.visit.endedAt).toBe(T0 + 602 * SEC)
  })
  it('does not run backwards when the clock of the device is changed', () => {
    expect(touch(begin(), T0 - 50 * SEC).visit.playedMs).toBe(0)
  })
})

describe('questions', () => {
  it('notes wrong answers, hints and the time until the first answer', () => {
    let log = goTo(touch(begin('watch'), T0 + 10 * SEC), '5.1', T0 + 10 * SEC)
    log = markWrong(log, T0 + 14 * SEC, false, TRIED)
    log = markHint(log, T0 + 15 * SEC)
    log = markRight(log, T0 + 30 * SEC)
    expect(log.visit.questions).toEqual([
      {
        id: '5.1',
        wrongs: 1,
        fast: 0,
        hints: 1,
        right: true,
        firstMs: 4 * SEC,
        tries: [TRIED],
      },
    ])
  })
  it('keeps the longest run of answers without looking, and three tries at most', () => {
    let log = begin()
    for (const fast of [true, true, true, false, true]) log = markWrong(log, T0, fast, TRIED)
    expect(log.visit.fastRun).toBe(3)
    expect(log.visit.questions[0]).toMatchObject({ wrongs: 5, fast: 4 })
    expect(log.visit.questions[0]!.tries).toHaveLength(3)
  })
  it('keeps slow answers rather than fast ones, with what the fox said', () => {
    let log = begin()
    for (const fast of [true, true, true, false, false, true]) {
      log = markWrong(log, T0, fast, { ...TRIED, say: 'kids.wrong.limit', serial: 1 })
    }
    const { tries } = log.visit.questions[0]!
    expect(tries.map((tried) => tried.fast ?? false)).toEqual([true, false, false])
    expect(readVisit(JSON.parse(JSON.stringify(log.visit)))).toEqual(log.visit)
    const odd = { ...TRIED, say: '<b>', serial: -1, fast: 'yes' }
    const questions = [{ ...log.visit.questions[0]!, tries: [odd] }]
    expect(readVisit({ ...log.visit, questions })?.questions[0]!.tries).toEqual([TRIED])
  })
  it('puts a question that comes back with its first time', () => {
    let log = markWrong(begin('5.1'), T0, false)
    log = markRight(goTo(log, '5.2', T0), T0)
    log = markRight(goTo(log, '5.1', T0), T0)
    expect(log.visit.questions.map((q) => [q.id, q.wrongs, q.right])).toEqual([
      ['5.1', 1, true],
      ['5.2', 0, true],
    ])
  })
})

describe('the end of a visit', () => {
  it('is where the child was, or the end of the stop', () => {
    expect(begin('5.3').visit).toMatchObject({ done: false, at: '5.3' })
    expect(finish(begin(), T0 + SEC).visit.done).toBe(true)
  })
  it('of a game has its rounds, the lantern and the moves taken back', () => {
    let log = markResult(begin('game'), T0, 'lost', false)
    expect(log.visit).toMatchObject({ done: false, results: ['lost'] })
    log = markUndo(markLight(goTo(log, 'game', T0)))
    log = markResult(log, T0, 'won', true)
    expect(log.visit).toMatchObject({ done: true, results: ['lost', 'won'], lights: 1, undos: 1 })
  })
})

describe('stored visits', () => {
  const visit = finish(markWrong(begin(), T0 + SEC, true, TRIED), T0 + 2 * SEC).visit

  it('are read back as they were written', () => {
    expect(readVisit(JSON.parse(JSON.stringify(visit)))).toEqual(visit)
  })
  it.each([
    ['startedAt', 'yesterday'],
    ['kind', 'exam'],
    ['results', ['best']],
    ['at', '<b>'],
    ['questions', [{ ...visit.questions[0], tries: [{ ...TRIED, board: 'x' }] }]],
    ['questions', [{ ...visit.questions[0], tries: [{ ...TRIED, move: 'a1a9' }] }]],
    ['questions', [{ ...visit.questions[0], tries: [{ ...TRIED, lights: ['<b>'] }] }]],
    ['questions', [{ ...visit.questions[0], wrongs: -1 }]],
  ])('are refused with a damaged %s', (key, value) => {
    expect(readVisit({ ...visit, [key]: value })).toBeNull()
  })
  it('of two devices are put together, the longer story of the same visit', () => {
    const longer = { ...visit, endedAt: visit.endedAt + SEC, lulls: 1 }
    const other = openLog('pawn', 'learn', false, T0 - SEC).visit
    expect(mergeVisits([visit], [longer, other])).toEqual([other, longer])
    expect(mergeVisits([longer], [visit])).toEqual([longer])
  })
  it('never pile up', () => {
    const many = Array.from({ length: MAX_VISITS + 5 }, (_, i) =>
      openLog('pawn', 'learn', false, i),
    )
    const kept = mergeVisits(
      [],
      many.map((log) => log.visit),
    )
    expect(kept).toHaveLength(MAX_VISITS)
    expect(kept[0]!.startedAt).toBe(5)
  })
  it('count the days', () => {
    const next = openLog('pawn', 'learn', false, T0 + 24 * 3600 * SEC).visit
    expect(daysOf([visit, { ...visit, startedAt: T0 + SEC }, next])).toBe(2)
  })
})
