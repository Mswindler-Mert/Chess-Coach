import { gameAccuracy } from '../analysis/accuracy'
import type { Motif } from '../analysis/motifs'
import type { GameAnalysis, MoveClass } from '../analysis/types'
import type { Color } from '../games/model'

const SERIOUS: ReadonlySet<MoveClass> = new Set(['mistake', 'blunder'])
const HUNG_THRESHOLD = 0.2
const BLUNDER_THRESHOLD = 0.3
const ACCURACY_THRESHOLD = 2

export interface PeerGameInput {
  userColor: Color
  analysis: Pick<GameAnalysis, 'moves' | 'positions' | 'summary'>
  /** Motifs for every move of the game (`index = ply - 1`), covering both sides. */
  motifs: readonly Motif[][]
  /** Optional precomputed per-side accuracy (e.g. from `derived.accuracyOf`). */
  accuracy?: Record<Color, number | null>
}

export interface PeerSideMetrics {
  blundersPerGame: number
  hungPerGame: number
  accuracy: number | null
}

export type PeerVerdictKind =
  'hung-worse' | 'blunders-worse' | 'accuracy-worse' | 'hung-better' | 'ahead' | 'even'

export interface PeerComparison {
  games: number
  you: PeerSideMetrics
  opponents: PeerSideMetrics
  /** `you - opponents`: negative is better for blunders and hung pieces. */
  blunderDelta: number
  hungDelta: number
  /** `you - opponents`: positive is better for accuracy. */
  accuracyDelta: number | null
  verdict: PeerVerdictKind | null
}

function mean(values: readonly number[]): number | null {
  return values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null
}

function pickVerdict(
  hungDelta: number,
  blunderDelta: number,
  accuracyDelta: number | null,
): PeerVerdictKind {
  if (hungDelta >= HUNG_THRESHOLD) return 'hung-worse'
  if (blunderDelta >= BLUNDER_THRESHOLD) return 'blunders-worse'
  if (accuracyDelta !== null && accuracyDelta <= -ACCURACY_THRESHOLD) return 'accuracy-worse'
  if (hungDelta <= -HUNG_THRESHOLD) return 'hung-better'
  if (
    (accuracyDelta !== null && accuracyDelta >= ACCURACY_THRESHOLD) ||
    blunderDelta <= -BLUNDER_THRESHOLD
  ) {
    return 'ahead'
  }
  return 'even'
}

/**
 * Compares the user against their opponents across the exact same analysed games:
 * blunders per game, hung pieces per game (`hanging-piece` motif on mistakes & blunders),
 * and mean game accuracy.
 */
export function compareWithPeers(entries: readonly PeerGameInput[]): PeerComparison {
  const n = entries.length
  if (n === 0) {
    return {
      games: 0,
      you: { blundersPerGame: 0, hungPerGame: 0, accuracy: null },
      opponents: { blundersPerGame: 0, hungPerGame: 0, accuracy: null },
      blunderDelta: 0,
      hungDelta: 0,
      accuracyDelta: null,
      verdict: null,
    }
  }

  let youBlunders = 0
  let oppBlunders = 0
  let youHung = 0
  let oppHung = 0
  const youAccs: number[] = []
  const oppAccs: number[] = []

  for (const entry of entries) {
    const oppColor: Color = entry.userColor === 'white' ? 'black' : 'white'
    youBlunders += entry.analysis.summary[entry.userColor].blunder
    oppBlunders += entry.analysis.summary[oppColor].blunder

    entry.analysis.moves.forEach((move, idx) => {
      if (!SERIOUS.has(move.moveClass)) return
      const tags = entry.motifs[idx]
      if (!tags || !tags.includes('hanging-piece')) return
      if (move.color === entry.userColor) youHung++
      else oppHung++
    })

    const acc = entry.accuracy ?? gameAccuracy(entry.analysis)
    const youAcc = acc[entry.userColor]
    const oppAcc = acc[oppColor]
    if (youAcc !== null) youAccs.push(youAcc)
    if (oppAcc !== null) oppAccs.push(oppAcc)
  }

  const you: PeerSideMetrics = {
    blundersPerGame: youBlunders / n,
    hungPerGame: youHung / n,
    accuracy: mean(youAccs),
  }
  const opponents: PeerSideMetrics = {
    blundersPerGame: oppBlunders / n,
    hungPerGame: oppHung / n,
    accuracy: mean(oppAccs),
  }

  const blunderDelta = you.blundersPerGame - opponents.blundersPerGame
  const hungDelta = you.hungPerGame - opponents.hungPerGame
  const accuracyDelta =
    you.accuracy !== null && opponents.accuracy !== null ? you.accuracy - opponents.accuracy : null

  return {
    games: n,
    you,
    opponents,
    blunderDelta,
    hungDelta,
    accuracyDelta,
    verdict: pickVerdict(hungDelta, blunderDelta, accuracyDelta),
  }
}
