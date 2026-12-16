import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { analyzeGame, type Evaluator } from '../analysis/analyzeGame'
import type { Game } from '../games/model'
import { buildReplay } from '../games/replay'
import {
  checkSafeMove,
  checkThreatAnswer,
  detectOpponentThreats,
  generateBlunderChecks,
} from './blunderCheck'

function makeGame(pgn: string, userColor: 'white' | 'black'): Game {
  return {
    id: 'game-check-1',
    username: 'alice',
    url: 'https://www.chess.com/game/live/1',
    timeClass: 'blitz',
    timeControl: '300',
    rated: true,
    endTime: 1_700_000_000_000,
    userColor,
    outcome: 'loss',
    resultCode: 'resigned',
    endReason: 'resigned',
    white: { username: userColor === 'white' ? 'alice' : 'bob', rating: 320 },
    black: { username: userColor === 'black' ? 'alice' : 'bob', rating: 315 },
    opening: null,
    plies: null,
    pgn,
  }
}

describe('detectOpponentThreats', () => {
  it('detects a newly hanging minor piece attacked by the opponent’s last move', () => {
    // White knight undefended on e5; Black plays Bd6 attacking it.
    const before = '4k3/8/8/4N3/8/8/8/4K2b b - - 0 1'
    const chess = new Chess(before)
    const move = chess.move('Bf3') // not attacking e5
    expect(detectOpponentThreats(before, chess.fen(), move.lan, 'white')).toEqual([])

    const beforeAttack = '4k2b/8/8/4N3/8/8/8/4K3 b - - 0 1'
    const attackChess = new Chess(beforeAttack)
    const attackMove = attackChess.move('Bf6')
    expect(detectOpponentThreats(beforeAttack, attackChess.fen(), attackMove.lan, 'white')).toEqual(
      ['e5'],
    )
  })

  it('detects both targets of an opponent fork', () => {
    // Black knight jumps to c2, forking White's king on e1 and rook on a1.
    const before = '4k3/8/8/8/1n6/8/8/R3K3 b - - 0 1'
    const chess = new Chess(before)
    const move = chess.move('Nc2+')
    expect(detectOpponentThreats(before, chess.fen(), move.lan, 'white')).toEqual(['e1', 'a1'])
  })

  it('detects a discovered attack created by the opponent’s last move', () => {
    // Black rook on e8 sits behind knight on e5; knight moves to c4 uncovering attack on Qe2.
    const before = '4r1k1/8/8/4n3/8/8/4Q3/6K1 b - - 0 1'
    const chess = new Chess(before)
    const move = chess.move('Nc4')
    expect(detectOpponentThreats(before, chess.fen(), move.lan, 'white')).toEqual(['e2'])
  })
})

describe('generateBlunderChecks', () => {
  it('builds a Leitner-id drill when the opponent threatened a piece and the user blundered', async () => {
    // 3... d5 attacks Bc4 (defended by Qd8 & Nf6), then 4. a3?? blunders by ignoring the threat.
    const pgn = '1. e4 e5 2. Bc4 Nf6 3. Nh3 d5 4. a3 dxc4'
    const game = makeGame(pgn, 'white')
    const replay = buildReplay(pgn)

    // Make ply 7 (4. a3, index 6) a blunder with best move 4. exd5 (e4d5).
    const evaluate: Evaluator = async ({ moves }) => {
      const ply = moves.length
      if (ply === 6) {
        return { score: { type: 'cp', value: 20 }, bestMove: 'e4d5', pv: [], depth: 12 }
      }
      if (ply === 7) {
        return { score: { type: 'cp', value: 450 }, bestMove: 'd5c4', pv: [], depth: 12 }
      }
      return {
        score: { type: 'cp', value: 0 },
        bestMove: replay.moves[ply]?.uci ?? null,
        pv: [],
        depth: 12,
      }
    }
    const analysis = await analyzeGame(replay, evaluate)
    const drills = generateBlunderChecks(
      game,
      replay,
      analysis,
      replay.moves.map(() => []),
    )

    expect(drills).toHaveLength(1)
    expect(drills[0]).toMatchObject({
      id: 'check:game-check-1:7',
      gameId: 'game-check-1',
      ply: 7,
      color: 'white',
      opponentMove: { uci: 'd7d5', san: 'd5', from: 'd7', to: 'd5' },
      threatSquares: ['c4'],
      playedSan: 'a3',
      bestUci: 'e4d5',
      bestSan: 'exd5',
    })
  })

  it('skips user mistakes when the opponent’s previous move created no threat', async () => {
    const pgn = '1. e4 e5 2. Nf3 a6 3. Bc4 Nc6'
    const game = makeGame(pgn, 'white')
    const replay = buildReplay(pgn)

    // Make ply 5 (3. Bc4, index 4) a blunder even though 2... a6 threatened nothing.
    const evaluate: Evaluator = async ({ moves }) => {
      const ply = moves.length
      if (ply === 4) {
        return { score: { type: 'cp', value: 50 }, bestMove: 'd2d4', pv: [], depth: 12 }
      }
      if (ply === 5) {
        return { score: { type: 'cp', value: 400 }, bestMove: 'b8c6', pv: [], depth: 12 }
      }
      return {
        score: { type: 'cp', value: 0 },
        bestMove: replay.moves[ply]?.uci ?? null,
        pv: [],
        depth: 12,
      }
    }
    const analysis = await analyzeGame(replay, evaluate)
    expect(
      generateBlunderChecks(
        game,
        replay,
        analysis,
        replay.moves.map(() => []),
      ),
    ).toEqual([])
  })
})

describe('checkThreatAnswer & checkSafeMove', () => {
  // Position after 1. e4 e5 2. Bc4 Nf6 3. Nh3 d5 (White's bishop on c4 is threatened by d5).
  const fen = 'rnbqkb1r/ppp2ppp/5n2/3pp3/2B1P3/7N/PPPP1PPP/RNBQK2R w KQkq - 0 4'

  it('grades threat taps and the "no threat" choice', () => {
    expect(checkThreatAnswer(['c4'], ['c4']).correct).toBe(true)
    expect(checkThreatAnswer([], ['c4'])).toEqual({
      correct: false,
      found: [],
      missed: ['c4'],
      wrong: [],
    })
    expect(checkThreatAnswer([], []).correct).toBe(true)
  })

  it('accepts the engine’s best move and any statically safe move, rejecting hanging moves', () => {
    const drill = { fen, color: 'white' as const, bestUci: 'e4d5' }

    const bestRes = checkSafeMove(drill, 'e4d5')
    expect(bestRes).toMatchObject({ status: 'correct', reason: 'best', san: 'exd5' })

    // Retreating the bishop to b3 also leaves no static hanging pieces for White.
    const safeRes = checkSafeMove(drill, 'c4b3')
    expect(safeRes).toMatchObject({ status: 'correct', reason: 'safe', san: 'Bb3' })

    // Ignoring the threat with a3 still leaves c4 hanging.
    const wrongRes = checkSafeMove(drill, 'a2a3')
    expect(wrongRes).toMatchObject({ status: 'wrong', san: 'a3', hangingAfter: ['c4'] })

    // Illegal move returns illegal.
    expect(checkSafeMove(drill, 'c4c8')).toEqual({ status: 'illegal' })
  })
})
