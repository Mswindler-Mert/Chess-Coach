import type { Replay } from '../games/replay'
import { hangingPieces } from './hanging'

export interface TimelineLastMove {
  from: string
  to: string
  san: string
  uci: string
}

export interface TimelineFrame {
  fen: string
  lastMove: TimelineLastMove | null
  clocks: { white: number | null; black: number | null }
  /** Squares of hanging minor/major pieces for both sides in this position. */
  threats: readonly string[]
}

/**
 * Precomputes FEN, last move squares, clocks and hanging-piece threats for every ply
 * of a game in one O(N) pass so stepping forward/backward in the viewer is instant.
 */
export function buildGameTimeline(replay: Replay): TimelineFrame[] {
  const whiteStarts = replay.startFen.split(' ')[1] !== 'b'
  let whiteClock: number | null = null
  let blackClock: number | null = null

  const frames: TimelineFrame[] = [
    {
      fen: replay.startFen,
      lastMove: null,
      clocks: { white: null, black: null },
      threats: [
        ...hangingPieces(replay.startFen, 'white'),
        ...hangingPieces(replay.startFen, 'black'),
      ],
    },
  ]

  for (let i = 0; i < replay.moves.length; i++) {
    const move = replay.moves[i]!
    const isEven = i % 2 === 0
    const moverIsWhite = isEven === whiteStarts
    if (moverIsWhite) whiteClock = move.clockSeconds ?? null
    else blackClock = move.clockSeconds ?? null

    frames.push({
      fen: move.fen,
      lastMove: { from: move.from, to: move.to, san: move.san, uci: move.uci },
      clocks: { white: whiteClock, black: blackClock },
      threats: [...hangingPieces(move.fen, 'white'), ...hangingPieces(move.fen, 'black')],
    })
  }

  return frames
}
