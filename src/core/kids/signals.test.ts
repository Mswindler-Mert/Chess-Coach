import { describe, expect, it } from 'vitest'
import { journeyOf, SIGNALS, type StopReport } from './signals'
import { openLog, type QuestionNote, type Visit } from './visits'

const T0 = new Date(2027, 0, 4, 17, 0).getTime()
const MIN = 60_000
const LATER = T0 + 24 * 60 * MIN

const note = (id: string, more: Partial<QuestionNote> = {}): QuestionNote => ({
  id,
  wrongs: 0,
  fast: 0,
  hints: 0,
  right: true,
  firstMs: 5000,
  tries: [],
  ...more,
})
const five = (...first: QuestionNote[]) =>
  [...first, note('a'), note('b'), note('c'), note('d'), note('e')].slice(0, 5)

/** A finished visit of five minutes with five questions answered right, unless told otherwise. */
const visit = (stopId: string, more: Partial<Visit> = {}, startedAt = T0): Visit => ({
  ...openLog(stopId, 'learn', false, startedAt).visit,
  endedAt: startedAt + 5 * MIN,
  playedMs: 5 * MIN,
  done: true,
  at: 'a',
  questions: five(),
  ...more,
})
const game = (stopId: string, more: Partial<Visit>, startedAt = T0) =>
  visit(stopId, { kind: 'game', at: 'game', questions: [], ...more }, startedAt)

const report = (...visits: Visit[]): StopReport => journeyOf(visits, LATER).stops[0]!
const markOf = (...visits: Visit[]) => {
  const { mark, reason, tooEasy } = report(...visits)
  return [mark, reason, tooEasy]
}

describe('"went smoothly"', () => {
  it('needs four of five questions at the first try', () => {
    expect(markOf(visit('pawn'))).toEqual(['easy', null, false])
    expect(markOf(visit('pawn', { questions: five(note('x', { wrongs: 1 })) }))[0]).toBe('easy')
    const two = five(note('x', { wrongs: 1 }), note('y', { hints: 1 }))
    expect(markOf(visit('pawn', { questions: two }))[0]).toBeNull()
  })
  it('is also a small game won in the first round', () => {
    expect(markOf(game('collect', { results: ['won'] }))[0]).toBe('easy')
    expect(markOf(game('collect', { results: ['lost', 'won'] }))[0]).toBeNull()
  })
})

describe('"got stuck"', () => {
  it('needs trouble with two questions, or much of it with one', () => {
    const hard = note('x', { wrongs: 1, hints: 1 })
    expect(markOf(visit('pawn', { questions: five(hard) }))[0]).toBe('easy')
    const both = five(hard, note('y', { wrongs: 2 }))
    expect(markOf(visit('pawn', { questions: both }))).toEqual(['stuck', 'hard', false])
    const shown = five(note('x', { wrongs: 3 }))
    expect(markOf(visit('pawn', { questions: shown }))).toEqual(['stuck', 'hard', false])
  })
  it('is not for wrong answers without looking', () => {
    const quick = five(note('x', { wrongs: 3, fast: 3 }))
    expect(markOf(visit('pawn', { questions: quick, fastRun: 3 }))).toEqual(['bored', 'fast', true])
  })
  it('comes before being bored', () => {
    const shown = five(note('x', { wrongs: 3 }))
    expect(markOf(visit('pawn', { questions: shown, done: false }))[0]).toBe('stuck')
  })
  it('is also a small game without a win in two rounds', () => {
    expect(markOf(game('collect', { results: ['lost', 'draw'] }))).toEqual(['stuck', 'lost', false])
  })
  it('counts the same question over several visits', () => {
    const first = visit('pawn', { done: false, questions: five(note('x', { wrongs: 2 })) })
    const second = visit('pawn', { questions: [note('x', { wrongs: 1 })] }, T0 + 6 * MIN)
    expect(markOf(first, second)[0]).toBe('stuck')
    expect(report(first, second).questions[0]).toMatchObject({ id: 'x', wrongs: 3, trouble: 3 })
  })
})

describe('"may have been bored"', () => {
  const left = visit('pawn', { done: false, at: 'c' })

  it('is for leaving in the middle', () => {
    expect(markOf(left)).toEqual(['bored', 'left', true])
    expect(report(left).leaves).toEqual(['c'])
  })
  it('is not for a reload or a short break', () => {
    const back = visit('pawn', { questions: [] }, left.endedAt + SIGNALS.backWithinMs)
    expect(markOf(left, back)[0]).toBe('easy')
    expect(journeyOf([left], left.endedAt + MIN).stops[0]!.leaves).toEqual([])
  })
  it('is for several long pauses in one visit', () => {
    expect(markOf(visit('pawn', { lulls: 1 }))[0]).toBe('easy')
    expect(markOf(visit('pawn', { lulls: 2 }))).toEqual(['bored', 'lull', true])
  })
  it('does not look at replays', () => {
    const again = visit('pawn', { replay: true, done: false, at: 'b' }, T0 + 30 * MIN)
    expect(markOf(visit('pawn'), again)[0]).toBe('easy')
    expect(report(visit('pawn'), again)).toMatchObject({ replays: 1, playedMs: 10 * MIN })
  })
})

it('gives no mark while there is little to go by', () => {
  expect(markOf(visit('pawn', { playedMs: 30_000, done: false }))[0]).toBeNull()
  expect(markOf(visit('pawn', { questions: [note('x', { wrongs: 3 })] }))[0]).toBeNull()
})

describe('the whole journey', () => {
  const shown = (wrongs: number) => ({ questions: five(note('x', { wrongs })) })
  const all = [
    visit('stalemate', shown(4), T0 + 25 * 60 * MIN),
    visit('pawn', shown(3)),
    visit('knight'),
    visit('intro'),
  ]

  it('adds up time and days and names the hardest place', () => {
    expect(journeyOf(all, LATER * 2)).toMatchObject({
      playedMs: 20 * MIN,
      days: 2,
      hardest: 'stalemate',
    })
  })
  it('lists the places in the order of the path', () => {
    expect(journeyOf(all, LATER).stops.map((s) => s.stopId)).toEqual([
      'knight',
      'pawn',
      'stalemate',
    ])
  })
  it('is empty at the start', () => {
    expect(journeyOf([], LATER)).toEqual({ playedMs: 0, days: 0, hardest: null, stops: [] })
  })
  it('sees when the stops went well but their game did not', () => {
    const lost = game('collect', { results: ['lost', 'lost'] })
    const reasonOf = (...visits: Visit[]) => journeyOf(visits, LATER).stops.at(-1)!.reason
    expect(reasonOf(visit('run-or-take'), lost)).toBe('carry')
    expect(reasonOf(visit('run-or-take', shown(3)), lost)).toBe('lost')
    expect(reasonOf(visit('pawn'), lost)).toBe('lost')
  })
})
