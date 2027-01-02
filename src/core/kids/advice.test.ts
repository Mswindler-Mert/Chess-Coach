import { describe, expect, it } from 'vitest'
import { hasMessage } from '../../i18n'
import { adviceFor, slipOf } from './advice'
import { SQUARES } from './board'
import { wayMoves } from './attack'
import { castleWays } from './castle'
import { judgeMove, judgeOver, judgeTap, questionCount, questionOf, startPlay } from './question'
import type { StopReport } from './signals'
import { KID_STOPS } from './stops'
import type { WrongTry } from './visits'

const tried = (say: string, more: Partial<WrongTry> = {}): WrongTry => ({
  board: '6k1/8/8/3p4/8/8/8/3R2K1',
  move: 'd1d5',
  lights: [],
  say,
  ...more,
})
const question = (id: string, tries: WrongTry[], slowWrongs = tries.length) => ({
  id,
  wrongs: slowWrongs,
  slowWrongs,
  hints: 0,
  trouble: slowWrongs,
  firstMs: 5000,
  tries,
})
const stuck = (...questions: ReturnType<typeof question>[]): StopReport => ({
  stopId: 'free-or-trap',
  playedMs: 300_000,
  visits: [],
  replays: 0,
  leaves: [],
  questions,
  results: [],
  mark: 'stuck',
  reason: 'hard',
  tooEasy: false,
})

describe('what may be behind the trouble', () => {
  it('names the kind of slow mistake that comes most', () => {
    const report = stuck(
      question('6.1', [tried('kids.back.p'), tried('kids.lose.r')]),
      question('6.2', [tried('kids.back.n')]),
    )
    expect(adviceFor(report)?.slip).toBe('takenBack')
  })

  it('shows the position with the fewest pieces', () => {
    const small = tried('kids.back.n', { board: '8/8/8/3p4/8/8/8/3R4' })
    const report = stuck(question('6.1', [tried('kids.back.p')]), question('6.2', [small]))
    expect(adviceFor(report)?.example).toEqual({ task: '6.2', tried: small })
  })

  it('draws nothing from fast answers, single ones, or a stop that went well', () => {
    const fast = tried('kids.back.p', { fast: true })
    expect(adviceFor(stuck(question('6.1', [fast, fast, fast], 0)))).toBeNull()
    expect(adviceFor(stuck(question('6.1', [tried('kids.back.p'), fast], 1)))).toBeNull()
    const two = question('6.1', [tried('kids.back.p'), tried('kids.back.p')])
    expect(adviceFor({ ...stuck(two), mark: 'bored' })).toBeNull()
    expect(adviceFor({ ...stuck(two), mark: null })).toBeNull()
  })

  it('knows trouble with setting up the army, without a position', () => {
    expect(adviceFor(stuck(question('setup-1', [], 2), question('16.1', [])))).toEqual({
      slip: 'setup',
      example: null,
    })
  })

  it('has a kind for everything the fox says about a wrong answer', () => {
    const said = new Set<string>()
    for (const stop of KID_STOPS) {
      for (const task of stop.tasks) {
        for (let i = 0; i < questionCount(task); i++) {
          const q = questionOf(task, i)
          const state = startPlay(q)
          const verdicts = [
            judgeOver(q, state),
            ...SQUARES.map((square) => judgeTap(q, state, square)),
            ...wayMoves(q.board, 'w').map((move) => judgeMove(q, state, move)),
            ...castleWays(q.board).map(({ move }) => judgeMove(q, state, move)),
          ]
          for (const verdict of verdicts) if (verdict.kind === 'wrong') said.add(verdict.say)
        }
      }
    }
    expect(said.size).toBeGreaterThan(25)
    const kinds = [...said].map((say) => [say, slipOf(say)] as const)
    expect(kinds.filter(([, slip]) => slip === null)).toEqual([])
    for (const [, slip] of kinds) {
      expect(hasMessage(`journey.see.${slip}`) && hasMessage(`journey.try.${slip}`)).toBe(true)
    }
  })
})
