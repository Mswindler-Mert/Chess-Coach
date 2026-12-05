import { describe, expect, it } from 'vitest'
import { fixtureGame } from '../../../tests/helpers'
import { buildReplay, clocksAt, fenAt } from '../games/replay'
import { hangingPieces } from './hanging'
import { buildGameTimeline } from './timeline'

describe('buildGameTimeline', () => {
  it('precomputes FEN, lastMove, clocks and hanging threats for every ply of a real game', () => {
    const replay = buildReplay(fixtureGame('ce051fa6').pgn)
    const timeline = buildGameTimeline(replay)

    expect(timeline).toHaveLength(replay.moves.length + 1)
    expect(timeline[0]).toEqual({
      fen: replay.startFen,
      lastMove: null,
      clocks: { white: null, black: null },
      threats: [],
    })

    // 7... Qg5?? (ply 14) hangs the Black queen on g5.
    const ply14 = timeline[14]!
    expect(ply14.fen).toBe(fenAt(replay, 14))
    expect(ply14.lastMove).toMatchObject({ san: 'Qg5', to: 'g5' })
    expect(ply14.clocks).toEqual(clocksAt(replay, 14))
    expect(ply14.threats).toContain('g5')
    expect(ply14.threats).toEqual([
      ...hangingPieces(ply14.fen, 'white'),
      ...hangingPieces(ply14.fen, 'black'),
    ])
  })

  it('tracks clocks accurately in timed games', () => {
    const replay = buildReplay(fixtureGame('d21dabaf').pgn)
    const timeline = buildGameTimeline(replay)

    expect(timeline[1]?.clocks).toEqual({ white: 180.8, black: null })
    expect(timeline[2]?.clocks).toEqual({ white: 180.8, black: 180.9 })
  })
})
