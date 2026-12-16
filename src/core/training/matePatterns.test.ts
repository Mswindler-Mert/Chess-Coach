import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { hasMessage } from '../../i18n'
import { recordAttempt, type PuzzleProgress } from './leitner'
import {
  applyUciMove,
  checkMateMove,
  findMateInOne,
  forcesMateInTwo,
  formatSolutionSan,
  hintSquareForStep,
  MATE_PATTERNS,
  MATE_PUZZLES,
  mateProgressId,
  pickOpponentReply,
  planMateQueue,
  sideToMove,
  summarizeByPattern,
  type MatePuzzle,
} from './matePatterns'

describe('MATE_PUZZLES curriculum validation', () => {
  it('has unique ids, covers all pattern groups, and has valid i18n keys', () => {
    const ids = new Set(MATE_PUZZLES.map((p) => p.id))
    expect(ids.size).toBe(MATE_PUZZLES.length)
    expect(MATE_PUZZLES.length).toBeGreaterThanOrEqual(35)

    for (const meta of MATE_PATTERNS) {
      expect(hasMessage(meta.titleKey), `${meta.titleKey}`).toBe(true)
      expect(hasMessage(meta.descKey), `${meta.descKey}`).toBe(true)
      expect(
        MATE_PUZZLES.some((p) => p.pattern === meta.id),
        `${meta.id}`,
      ).toBe(true)
    }

    for (const puzzle of MATE_PUZZLES) {
      expect(hasMessage(puzzle.hintKey), `${puzzle.hintKey}`).toBe(true)
    }
  })

  it('verifies every FEN is legal and every solution ends in checkmate', () => {
    for (const puzzle of MATE_PUZZLES) {
      const expectedLength = puzzle.mateIn === 1 ? 1 : 3
      expect(puzzle.solution.length, `${puzzle.id}`).toBe(expectedLength)

      const chess = new Chess(puzzle.fen)
      expect(chess.isGameOver(), `${puzzle.id}: starts already over`).toBe(false)

      for (const uci of puzzle.solution) {
        const applied = applyUciMove(chess.fen(), uci)
        expect(applied, `${puzzle.id}: illegal move ${uci}`).not.toBeNull()
        chess.load(applied!.fenAfter)
      }

      expect(chess.isCheckmate(), `${puzzle.id}: solution does not end in checkmate`).toBe(true)
    }
  })

  it('brute-force verifies every mate-in-2 forces checkmate against ALL legal replies', () => {
    const mateInTwos = MATE_PUZZLES.filter((p) => p.mateIn === 2)
    expect(mateInTwos.length).toBeGreaterThanOrEqual(5)

    for (const puzzle of mateInTwos) {
      expect(findMateInOne(puzzle.fen), `${puzzle.id}: has unintended mate in 1`).toBeNull()

      const firstMove = puzzle.solution[0]!
      const afterFirst = applyUciMove(puzzle.fen, firstMove)
      expect(afterFirst, `${puzzle.id}: first move illegal`).not.toBeNull()
      expect(afterFirst!.isCheckmate, `${puzzle.id}: first move is already mate`).toBe(false)

      const oppChess = new Chess(afterFirst!.fenAfter)
      const replies = oppChess.moves({ verbose: true })
      expect(replies.length, `${puzzle.id}: no legal replies`).toBeGreaterThan(0)

      for (const reply of replies) {
        const afterReply = new Chess(afterFirst!.fenAfter)
        afterReply.move(reply)
        const matingMove = findMateInOne(afterReply.fen())
        expect(
          matingMove,
          `${puzzle.id}: no mate in 1 after ${firstMove} ${reply.lan}`,
        ).not.toBeNull()
      }

      expect(forcesMateInTwo(puzzle.fen, firstMove), `${puzzle.id}`).toBe(true)
    }
  })
})

describe('checkMateMove', () => {
  const backRank = MATE_PUZZLES.find((p) => p.id === 'back-rank-1')!
  const ladderAlt = MATE_PUZZLES.find((p) => p.id === 'ladder-3')!
  const philidor = MATE_PUZZLES.find((p) => p.id === 'mate-in-2-2')!

  it('accepts the exact solution move for mate in 1', () => {
    const res = checkMateMove(backRank, backRank.fen, 0, 'd1d8')
    expect(res).toMatchObject({ status: 'mate', exact: true, san: 'Rd8#' })
  })

  it('accepts an alternative checkmate move even if different from the canonical solution', () => {
    // ladder-3 canonical solution is c3a3 (Qa3#); c3a5 (Qa5#) is also checkmate.
    const res = checkMateMove(ladderAlt, ladderAlt.fen, 0, 'c3a5')
    expect(res).toMatchObject({ status: 'mate', exact: false, san: 'Qa5#' })
  })

  it('rejects a legal non-mating move and flags illegal moves', () => {
    const wrong = checkMateMove(backRank, backRank.fen, 0, 'd1d2')
    expect(wrong.status).toBe('wrong')

    const illegal = checkMateMove(backRank, backRank.fen, 0, 'd1e8')
    expect(illegal.status).toBe('illegal')
  })

  it('handles 2-move mates step by step', () => {
    const step1 = checkMateMove(philidor, philidor.fen, 0, 'b3g8')
    expect(step1).toMatchObject({ status: 'continue', exact: true })
    if (step1.status !== 'continue') throw new Error('expected continue')

    const reply = pickOpponentReply(step1.fenAfter, philidor.solution[1])
    expect(reply?.uci).toBe('f8g8')

    const step2 = checkMateMove(philidor, reply!.fenAfter, 2, 'h6f7')
    expect(step2).toMatchObject({ status: 'mate', exact: true, san: 'Nf7#' })
  })

  it('rejects a checking first move that does not force mate in 2', () => {
    const puzzle: MatePuzzle = {
      id: 'not-forcing',
      pattern: 'mate-in-2',
      fen: '8/4k3/R7/1RR5/8/8/8/4K3 w - - 0 1',
      solution: ['b5b7', 'e7e8', 'a6a8'],
      mateIn: 2,
      hintKey: 'mates.hint.m2-ladder',
    }
    // Rc7+ lets the king escape to d6, so it is not a forced mate.
    expect(forcesMateInTwo(puzzle.fen, 'c5c7')).toBe(false)
    expect(checkMateMove(puzzle, puzzle.fen, 0, 'c5c7').status).toBe('wrong')
  })
})

describe('pickOpponentReply & hintSquareForStep', () => {
  const ladder2 = MATE_PUZZLES.find((p) => p.id === 'mate-in-2-4')!

  it('prefers the solution reply when legal and falls back to the first legal reply', () => {
    const step1 = applyUciMove(ladder2.fen, 'b5b7')!
    expect(pickOpponentReply(step1.fenAfter, 'e7e8')?.uci).toBe('e7e8')

    const fallback = pickOpponentReply(step1.fenAfter, 'e7e6')
    expect(fallback).not.toBeNull()
    expect(['e7d8', 'e7e8', 'e7f8']).toContain(fallback!.uci)
  })

  it('returns null when no legal opponent replies exist', () => {
    const backRank = MATE_PUZZLES.find((p) => p.id === 'back-rank-1')!
    const mated = applyUciMove(backRank.fen, 'd1d8')!
    expect(pickOpponentReply(mated.fenAfter)).toBeNull()
  })

  it('returns the piece origin square for hints, even after an alternate reply', () => {
    expect(hintSquareForStep(ladder2, ladder2.fen, 0)).toBe('b5')
    const afterFirst = applyUciMove(ladder2.fen, 'b5b7')!
    const altReply = applyUciMove(afterFirst.fenAfter, 'e7d8')!
    expect(hintSquareForStep(ladder2, altReply.fenAfter, 2)).toBe('a6')
  })

  it('formats canonical solution moves in SAN and identifies side to move', () => {
    const philidor = MATE_PUZZLES.find((p) => p.id === 'mate-in-2-2')!
    expect(formatSolutionSan(philidor)).toEqual(['Qg8+', 'Rxg8', 'Nf7#'])
    expect(sideToMove(philidor.fen)).toBe('white')

    const blackMate = MATE_PUZZLES.find((p) => p.id === 'back-rank-5')!
    expect(sideToMove(blackMate.fen)).toBe('black')
  })
})

describe('Leitner scheduling & pattern progress', () => {
  it('prefixes progress ids, counts solved per pattern, and schedules due before fresh', () => {
    const now = Date.UTC(2026, 11, 17, 12, 0, 0)
    const dayMs = 24 * 60 * 60 * 1000
    const progress = new Map<string, PuzzleProgress>()

    // Solve back-rank-1 two days ago (box 1 → interval 1 day → due now!)
    const p1 = recordAttempt(
      undefined,
      { puzzleId: mateProgressId('back-rank-1'), username: 'alice' },
      true,
      now - 2 * dayMs,
    )
    // Solve back-rank-2 just now (box 1 → waiting for tomorrow)
    const p2 = recordAttempt(
      undefined,
      { puzzleId: mateProgressId('back-rank-2'), username: 'alice' },
      true,
      now,
    )
    progress.set(p1.puzzleId, p1)
    progress.set(p2.puzzleId, p2)

    const summary = summarizeByPattern(MATE_PUZZLES, progress)
    const backRankSummary = summary.find((s) => s.id === 'back-rank')
    expect(backRankSummary).toEqual({ id: 'back-rank', solved: 2, total: 5 })

    const plan = planMateQueue(MATE_PUZZLES, 'back-rank', progress, now)
    expect(plan.due).toBe(1)
    expect(plan.fresh).toBe(3)
    expect(plan.waiting).toBe(1)
    expect(plan.queue.map((p) => p.id)).toEqual([
      'back-rank-1',
      'back-rank-3',
      'back-rank-4',
      'back-rank-5',
    ])
  })
})
