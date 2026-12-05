import { describe, expect, it } from 'vitest'
import { fixtureGame } from '../../../tests/helpers'
import { buildReplay } from '../games/replay'
import {
  appendExploreLine,
  appendExploreStep,
  buildExplorePositionRequest,
  createExploreBranch,
  createExploreFromSteps,
  exploreCurrentFen,
  exploreLastMove,
  legalTargetsFrom,
  stepExplore,
  tryPlayExploreMove,
} from './explore'

describe('explore mode helpers', () => {
  const replay = buildReplay(fixtureGame('ce051fa6').pgn)

  it('validates legal moves, promotes to queen by default, and rejects illegal moves', () => {
    const fen = replay.startFen
    const step = tryPlayExploreMove(fen, 'd2', 'd4')
    expect(step?.move.san).toBe('d4')
    expect(step?.fenBefore).toBe(fen)
    expect(tryPlayExploreMove(fen, 'e2', 'e5')).toBeNull()

    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
    const promo = tryPlayExploreMove(promoFen, 'a7', 'a8')
    expect(promo?.move.promotion).toBe('q')
    expect(promo?.move.san).toBe('a8=Q+')

    expect(legalTargetsFrom(fen, 'e2')).toEqual(expect.arrayContaining(['e3', 'e4']))
    expect(legalTargetsFrom(fen, 'e1')).toEqual([])
  })

  it('creates, advances, steps back, and replaces branch tails cleanly', () => {
    const first = tryPlayExploreMove(replay.startFen, 'd2', 'd4')!
    let branch = createExploreBranch(replay, 0, first)
    expect(branch.anchorPly).toBe(0)
    expect(exploreLastMove(branch)).toEqual({ from: 'd2', to: 'd4' })

    const second = tryPlayExploreMove(exploreCurrentFen(branch), 'd7', 'd5')!
    branch = appendExploreStep(branch, second)
    expect(branch.steps).toHaveLength(2)
    expect(branch.cursor).toBe(2)

    // Step back to cursor 1, then play the SAME second move -> preserves tail.
    branch = stepExplore(branch, 1)
    expect(exploreCurrentFen(branch)).toBe(first.fenAfter)
    branch = appendExploreStep(branch, second)
    expect(branch.cursor).toBe(2)

    // Step back to cursor 1, then play an alternative second move -> replaces tail.
    branch = stepExplore(branch, 1)
    const alt = tryPlayExploreMove(exploreCurrentFen(branch), 'g8', 'f6')!
    branch = appendExploreStep(branch, alt)
    expect(branch.steps.map((s) => s.move.san)).toEqual(['d4', 'Nf6'])
    expect(branch.cursor).toBe(2)
  })

  it('builds UCI position requests including anchor game moves and explore moves', () => {
    // Branch from ply 2 (after 1. e4 d5)
    const anchorFen = replay.moves[1]!.fen
    const step = tryPlayExploreMove(anchorFen, 'e4', 'd5')!
    const branch = createExploreBranch(replay, 2, step)
    const req = buildExplorePositionRequest(replay.startFen, branch)
    expect(req.startFen).toBe(replay.startFen)
    expect(req.moves).toEqual(['e2e4', 'd7d5', 'e4d5'])
    expect(req.fen).toBe(step.fenAfter)
  })

  it('seeds from PV steps and appends multi-step PV lines cleanly', () => {
    const anchorFen = replay.moves[1]!.fen
    const s1 = tryPlayExploreMove(anchorFen, 'e4', 'd5')!
    const s2 = tryPlayExploreMove(s1.fenAfter, 'd8', 'd5')!
    let branch = createExploreFromSteps(replay, 2, [s1], s2)
    expect(branch.steps.map((s) => s.move.san)).toEqual(['exd5', 'Qxd5'])

    const s3 = tryPlayExploreMove(s2.fenAfter, 'b1', 'c3')!
    const s4 = tryPlayExploreMove(s3.fenAfter, 'd5', 'a5')!
    branch = appendExploreLine(branch, [s3, s4])
    expect(branch.steps.map((s) => s.move.san)).toEqual(['exd5', 'Qxd5', 'Nc3', 'Qa5'])
    expect(branch.cursor).toBe(4)

    branch = stepExplore(branch, 0)
    expect(exploreLastMove(branch)).toBeNull()
    expect(exploreCurrentFen(branch)).toBe(anchorFen)
  })
})
