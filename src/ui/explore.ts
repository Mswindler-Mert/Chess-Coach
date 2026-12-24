import { useCallback, useEffect, useState } from 'react'
import { sideToMove, type PositionRequest } from '../core/analysis/analyzeGame'
import type { PositionEval, Score } from '../core/analysis/types'
import type { Color } from '../core/games/model'
import { getSharedEngine } from '../engine/shared'

/** Candidate moves shown (and searched) per position. */
export const EXPLORE_MULTI_PV = 3
const EXPLORE_DEBOUNCE_MS = 240
const EXPLORE_DEPTH = 10

const EXPLORE_ARROW_COLORS = [
  'rgba(16, 185, 129, 0.92)',
  'rgba(56, 189, 248, 0.78)',
  'rgba(251, 191, 36, 0.64)',
] as const

export interface LiveExploreState {
  fen: string
  candidates: PositionEval[]
  failed?: boolean
}

export interface ExploreEvalSnapshot {
  score: Score
  sideToMove: Color
}

/**
 * Live engine candidates for the position on the board while exploring. Waits a moment before
 * asking, so stepping quickly through moves does not queue searches. `barEval` keeps the last
 * score until the next one arrives, so the bar does not jump.
 */
export function useLiveExplore(
  request: PositionRequest | null,
  terminal: PositionEval | null,
): { live: LiveExploreState | null; barEval: ExploreEvalSnapshot | null; clear: () => void } {
  const [live, setLive] = useState<LiveExploreState | null>(null)
  const [barEval, setBarEval] = useState<ExploreEvalSnapshot | null>(null)
  const clear = useCallback(() => {
    setLive(null)
    setBarEval(null)
  }, [])

  useEffect(() => {
    if (!request || terminal) return
    const fen = request.fen
    const controller = new AbortController()

    const timer = window.setTimeout(() => {
      void getSharedEngine()
        .then((engine) =>
          engine.evaluateMultiPv(request, {
            depth: EXPLORE_DEPTH,
            multiPv: EXPLORE_MULTI_PV,
            signal: controller.signal,
            priority: 'interactive',
          }),
        )
        .then((candidates) => {
          if (controller.signal.aborted) return
          setLive({ fen, candidates })
          if (candidates[0]) setBarEval({ score: candidates[0].score, sideToMove: sideToMove(fen) })
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return
          if (err instanceof Error && err.name === 'AbortError') return
          setLive({ fen, candidates: [], failed: true })
        })
    }, EXPLORE_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [request, terminal])

  return { live, barEval, clear }
}

/** One arrow per different candidate move, best first. */
export function candidateArrows(
  candidates: readonly PositionEval[],
): { startSquare: string; endSquare: string; color: string }[] {
  const seen = new Set<string>()
  const arrows: { startSquare: string; endSquare: string; color: string }[] = []
  for (const { bestMove } of candidates) {
    const color = EXPLORE_ARROW_COLORS[arrows.length]
    if (!color) break
    const key = bestMove?.slice(0, 4)
    if (!key || key.length < 4 || seen.has(key)) continue
    seen.add(key)
    arrows.push({ startSquare: key.slice(0, 2), endSquare: key.slice(2, 4), color })
  }
  return arrows
}
