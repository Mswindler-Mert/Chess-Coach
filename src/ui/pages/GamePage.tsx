import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { gameAccuracy, whiteWinPercents } from '../../core/analysis/accuracy'
import { sideToMove, terminalEval } from '../../core/analysis/analyzeGame'
import { explainMistake } from '../../core/analysis/coachExplain'
import { formatScore } from '../../core/analysis/display'
import { buildLineSteps, describeMove, type LineStep } from '../../core/analysis/explainMove'
import { legalTargetsFrom, tryPlayExploreMove } from '../../core/analysis/explore'
import {
  createVariationTree,
  deleteVariationBranch,
  exitVariation,
  getActiveVariationLine,
  getBranchedPlies,
  getBranchesAtPly,
  playVariationLine,
  playVariationMove,
  resetVariationToAnchor,
  selectVariationNode,
  stepVariationBack,
  stepVariationForward,
  type ActiveVariationLine,
  type VariationNode,
  type VariationTree,
} from '../../core/analysis/variationTree'
import {
  isSyzygyEligible,
  type SyzygyCategory,
  type SyzygyResult,
} from '../../core/endgames/syzygy'
import { fetchSyzygyWithCache } from '../../db/syzygy'
import { buildVariationPositionRequest, getBranchCountsByPly } from '../gameViewModel'
import { hangingPieces } from '../../core/analysis/hanging'
import { tagGame, type Motif } from '../../core/analysis/motifs'
import { commentMove } from '../../core/analysis/moveComment'
import { formatMoveComment } from '../moveComment'
import { keyMoments, nextCriticalPly, prevCriticalPly } from '../../core/analysis/review'
import { buildGameTimeline } from '../../core/analysis/timeline'
import type { PositionEval, Score } from '../../core/analysis/types'
import { gameSource } from '../../core/api/source'
import { safeExternalGameUrl } from '../../core/games/externalUrl'
import { filterByDateRange, type GameFilter } from '../../core/games/filter'
import { isImportedGameId } from '../../core/games/importPgn'
import type { Color, Game, PlayerInfo } from '../../core/games/model'
import { buildReplay, formatClock, type Replay } from '../../core/games/replay'
import { isSparringGameId } from '../../core/rivals/saveSparring'
import { getAnalysis } from '../../db/analyses'
import { getGame, getGameFilter } from '../../db/games'
import type { AnalysisRecord } from '../../db/schema'
import { analysisRunner } from '../../engine/runner'
import { getSharedEngine } from '../../engine/shared'
import { formatNumber, formatPercent, t } from '../../i18n'
import { ErrorChips, MotifChips, ProgressBar } from '../analysis'
import { MOVE_CLASS_TEXT, MOVE_SYMBOLS, useAnalysisRunner } from '../analysisStyles'
import { EvalBar } from '../EvalBar'
import { EvalGraph } from '../EvalGraph'
import {
  endReasonLabel,
  formatDateTime,
  outcomeStyles,
  timeClassLabel,
  timeControlLabel,
} from '../format'
import { MoveHistory, type MoveHistoryItem } from '../MoveHistory'
import {
  formatBestReason,
  formatCoachTip,
  formatMoveAction,
  formatMoveBadge,
  formatPlayedReason,
} from '../moveText'
import { routeHref } from '../router'
import { playMoveSan, playSound } from '../sound'
import { useBoardColors } from '../theme'

const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.45)' }
const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.6)' }
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
}
const THREAT_STYLE: CSSProperties = { boxShadow: 'inset 0 0 0 4px rgba(244, 63, 94, 0.9)' }
const BEST_ARROW = 'rgba(16, 185, 129, 0.88)'
const PV_OPP_ARROW = 'rgba(56, 189, 248, 0.9)'
const EXPLORE_ARROW_COLORS = [
  'rgba(16, 185, 129, 0.92)',
  'rgba(56, 189, 248, 0.78)',
  'rgba(251, 191, 36, 0.64)',
] as const
const EXPLORE_RANK_STYLES = [
  'border-emerald-500/60 bg-emerald-500/20 text-emerald-200',
  'border-sky-500/60 bg-sky-500/20 text-sky-200',
  'border-amber-500/60 bg-amber-500/20 text-amber-200',
] as const

const AUTO_SEEK_INTERVAL_MS = 270
const PV_AUTO_INTERVAL_MS = 950
const EXPLORE_DEBOUNCE_MS = 240
const EXPLORE_DEPTH = 10
const EXPLORE_MULTI_PV = 3
const RAPID_STEP_WINDOW_MS = 150

export function GamePage({
  username,
  id,
  initialPly = 0,
  autoAnalyze = false,
}: {
  username: string
  id: string
  /** Half-move to show first, e.g. the mistake a puzzle came from. */
  initialPly?: number
  /** Immediately start Stockfish analysis when opened from the browser extension bridge. */
  autoAnalyze?: boolean
}) {
  const [game, setGame] = useState<Game | null | undefined>(undefined)

  useEffect(() => {
    getGame(id).then(
      (g) => setGame(g ?? null),
      () => setGame(null),
    )
  }, [id])

  const back = (
    <a
      href={routeHref({ name: 'games', username })}
      className="self-start text-sm text-emerald-400 hover:underline"
    >
      ← {t('nav.backToGames')}
    </a>
  )

  if (game === undefined) return <p className="text-slate-400">{t('viewer.loading')}</p>
  if (game === null) {
    return (
      <div className="flex flex-col gap-3">
        {back}
        <p className="text-rose-400">{t('viewer.notFound')}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2.5">
      {back}
      <Viewer game={game} initialPly={initialPly} autoAnalyze={autoAnalyze} />
    </div>
  )
}

function Viewer({
  game,
  initialPly,
  autoAnalyze,
}: {
  game: Game
  initialPly: number
  autoAnalyze: boolean
}) {
  const replay = useMemo<Replay | null>(() => {
    try {
      return buildReplay(game.pgn)
    } catch {
      return null
    }
  }, [game.pgn])

  const [analysis, setAnalysis] = useState<AnalysisRecord | null>(null)
  useEffect(() => {
    const load = () => void getAnalysis(game.id).then((record) => setAnalysis(record ?? null))
    load()
    return analysisRunner.onSaved(load)
  }, [game.id])

  if (!replay) return <p className="text-rose-400">{t('viewer.parseError')}</p>
  // Ignore an analysis that does not match the moves (should not happen, but never mislabel).
  const matching = analysis && analysis.moves.length === replay.moves.length ? analysis : null
  return (
    <ReplayView
      game={game}
      replay={replay}
      analysis={matching}
      initialPly={initialPly}
      autoAnalyze={autoAnalyze}
    />
  )
}

interface PvPreviewState {
  anchorPly: number
  startFen: string
  steps: LineStep[]
}

interface LiveExploreState {
  fen: string
  candidates: PositionEval[]
  failed?: boolean
}

interface ExploreEvalSnapshot {
  score: Score
  sideToMove: Color
}

interface SyzygyViewState {
  fen: string
  status: 'ready' | 'offline'
  result: SyzygyResult | null
}

function ReplayView({
  game,
  replay,
  analysis,
  initialPly,
  autoAnalyze,
}: {
  game: Game
  replay: Replay
  analysis: AnalysisRecord | null
  initialPly: number
  autoAnalyze: boolean
}) {
  const total = replay.moves.length
  const externalUrl = safeExternalGameUrl(game.url)
  const boardColors = useBoardColors()
  const [ply, setPly] = useState(() => Math.max(0, Math.min(total, initialPly)))
  const [showArrow, setShowArrow] = useState(true)
  const [showThreats, setShowThreats] = useState(false)
  const [autoSeekTarget, setAutoSeekTarget] = useState<number | null>(null)
  const [pvPreview, setPvPreview] = useState<PvPreviewState | null>(null)
  const [pvStep, setPvStep] = useState(0)
  const [pvAuto, setPvAuto] = useState(false)
  const [variationTree, setVariationTree] = useState<VariationTree>(() => createVariationTree())
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null)
  const [liveExplore, setLiveExplore] = useState<LiveExploreState | null>(null)
  const [exploreBarEval, setExploreBarEval] = useState<ExploreEvalSnapshot | null>(null)
  const [syzygyState, setSyzygyState] = useState<SyzygyViewState | null>(null)
  const [snapAnim, setSnapAnim] = useState(false)

  // Precompute FEN, last move, clocks, and hanging pieces for all game plies once on load.
  const timeline = useMemo(() => buildGameTimeline(replay), [replay])
  const frame = timeline[ply] ?? timeline[0]!

  const activeVariation = useMemo(() => getActiveVariationLine(variationTree), [variationTree])
  const branchedPlies = useMemo(() => getBranchedPlies(variationTree), [variationTree])
  const branchCounts = useMemo(() => getBranchCountsByPly(variationTree), [variationTree])
  const activeSiblingBranches = useMemo(
    () => (activeVariation ? getBranchesAtPly(variationTree, activeVariation.anchorPly) : []),
    [activeVariation, variationTree],
  )
  const mainLineBranches = useMemo(
    () => (!activeVariation ? getBranchesAtPly(variationTree, ply) : []),
    [activeVariation, ply, variationTree],
  )

  const review = useMemo(
    () =>
      analysis
        ? {
            wins: whiteWinPercents(analysis),
            accuracy: gameAccuracy(analysis),
            motifs: tagGame(game, replay, analysis),
          }
        : null,
    [analysis, game, replay],
  )

  const moments = useMemo(
    () => (analysis ? keyMoments(analysis.moves, game.userColor) : []),
    [analysis, game.userColor],
  )
  const prevCritical = useMemo(() => prevCriticalPly(moments, ply), [moments, ply])
  const nextCritical = useMemo(() => nextCriticalPly(moments, ply), [moments, ply])

  const plyRef = useRef(ply)
  const lastStepAtRef = useRef(0)

  const exitPv = useCallback(() => {
    setPvPreview(null)
    setPvStep(0)
    setPvAuto(false)
  }, [])

  const exitExplore = useCallback(() => {
    setVariationTree((prev) => exitVariation(prev))
    setSelectedSquare(null)
    setLiveExplore(null)
    setExploreBarEval(null)
  }, [])

  const go = useCallback(
    (next: number) => {
      const now = performance.now()
      const rapid = now - lastStepAtRef.current < RAPID_STEP_WINDOW_MS
      lastStepAtRef.current = now
      setSnapAnim(rapid)
      setAutoSeekTarget(null)
      setPvPreview(null)
      setPvStep(0)
      setPvAuto(false)
      setVariationTree((prev) => exitVariation(prev))
      setSelectedSquare(null)
      setLiveExplore(null)
      setExploreBarEval(null)
      const current = plyRef.current
      const clamped = Math.max(0, Math.min(total, next))
      if (clamped !== current && clamped > 0) {
        const moved = replay.moves[clamped - 1]
        if (moved) playMoveSan(moved.san)
      }
      setPly(clamped)
    },
    [replay.moves, total],
  )

  const stepPvTo = useCallback(
    (next: number) => {
      if (!pvPreview) return
      const clamped = Math.max(0, Math.min(pvPreview.steps.length, next))
      setPvAuto(false)
      setSnapAnim(false)
      if (clamped > pvStep && pvPreview.steps[clamped - 1]) {
        playMoveSan(pvPreview.steps[clamped - 1]!.move.san)
      } else if (clamped < pvStep) {
        playSound('move')
      }
      setPvStep(clamped)
    },
    [pvPreview, pvStep],
  )

  const startPvPreview = useCallback(
    (anchorPly: number, startFen: string, steps: LineStep[]) => {
      if (steps.length === 0) return
      setAutoSeekTarget(null)
      exitExplore()
      setSnapAnim(false)
      setPvPreview({ anchorPly, startFen, steps })
      setPvStep(1)
      setPvAuto(false)
      playMoveSan(steps[0]!.move.san)
    },
    [exitExplore],
  )

  const stepExploreTo = useCallback((nextCursor: number) => {
    setSelectedSquare(null)
    setSnapAnim(false)
    setVariationTree((prev) => {
      const line = getActiveVariationLine(prev)
      if (!line) return prev
      const clamped = Math.max(0, Math.min(line.nodes.length, nextCursor))
      if (clamped === line.cursor) return prev
      if (clamped === 0) {
        playSound('move')
        return resetVariationToAnchor(prev)
      }
      if (clamped === line.cursor - 1) {
        playSound('move')
        return stepVariationBack(prev)
      }
      if (clamped === line.cursor + 1) {
        const nextNode = line.nodes[clamped - 1]
        if (nextNode) playMoveSan(nextNode.san)
        return stepVariationForward(prev)
      }
      const target = line.nodes[clamped - 1]
      if (!target) return prev
      if (clamped > line.cursor) playMoveSan(target.san)
      else playSound('move')
      return selectVariationNode(prev, target.id)
    })
  }, [])

  const selectVariationBranch = useCallback((nodeId: string) => {
    setSelectedSquare(null)
    setAutoSeekTarget(null)
    setPvPreview(null)
    setPvStep(0)
    setPvAuto(false)
    setSnapAnim(false)
    setVariationTree((prev) => {
      const node = prev.nodes[nodeId]
      if (!node) return prev
      playMoveSan(node.san)
      return selectVariationNode(prev, nodeId)
    })
  }, [])

  const deleteVariationNode = useCallback((nodeId: string) => {
    setSelectedSquare(null)
    setSnapAnim(false)
    setVariationTree((prev) => deleteVariationBranch(prev, nodeId))
  }, [])

  const playExploreLine = useCallback((lineSteps: readonly LineStep[]) => {
    if (lineSteps.length === 0) return
    setSelectedSquare(null)
    setSnapAnim(false)
    playMoveSan(lineSteps[lineSteps.length - 1]!.move.san)
    const ucis = lineSteps.map((s) => s.move.uci)
    setVariationTree((prev) => {
      const line = getActiveVariationLine(prev)
      if (!line) return prev
      const currentFen =
        line.cursor > 0 ? (line.nodes[line.cursor - 1]?.fenAfter ?? line.anchorFen) : line.anchorFen
      return playVariationLine(prev, line.anchorPly, currentFen, ucis)
    })
  }, [])

  const startAutoSeek = useCallback(
    (target: number | null) => {
      if (autoSeekTarget !== null) {
        setAutoSeekTarget(null)
        return
      }
      if (target === null || target === plyRef.current) return
      exitPv()
      exitExplore()
      setSnapAnim(false)
      setAutoSeekTarget(target)
    },
    [autoSeekTarget, exitExplore, exitPv],
  )

  // Step through intermediate moves (~270ms per ply) until reaching the target critical moment.
  useEffect(() => {
    if (autoSeekTarget === null || ply === autoSeekTarget) return
    const timer = window.setTimeout(() => {
      const next = ply < autoSeekTarget ? ply + 1 : ply - 1
      const moved = next > 0 ? replay.moves[next - 1] : undefined
      if (moved) playMoveSan(moved.san)
      else playSound('move')
      setPly(next)
      if (next === autoSeekTarget) setAutoSeekTarget(null)
    }, AUTO_SEEK_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [autoSeekTarget, ply, replay.moves])

  // Auto-play the engine PV steps when user enables auto-play.
  useEffect(() => {
    if (!pvPreview || !pvAuto || pvStep >= pvPreview.steps.length) return
    const timer = window.setTimeout(() => {
      const next = pvStep + 1
      const s = pvPreview.steps[next - 1]
      if (s) playMoveSan(s.move.san)
      setPvStep(next)
      if (next >= pvPreview.steps.length) setPvAuto(false)
    }, PV_AUTO_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [pvPreview, pvAuto, pvStep])

  // Live debounced Stockfish MultiPV evaluation exclusively in Explore (What-If) mode.
  const explorePositionReq = useMemo(
    () => (activeVariation ? buildVariationPositionRequest(replay, activeVariation) : null),
    [activeVariation, replay],
  )
  const exploreTerminal = useMemo(
    () => (explorePositionReq ? terminalEval(explorePositionReq.fen) : null),
    [explorePositionReq],
  )

  useEffect(() => {
    if (!explorePositionReq || exploreTerminal) return
    const fen = explorePositionReq.fen
    const controller = new AbortController()

    const timer = window.setTimeout(() => {
      void getSharedEngine()
        .then((engine) =>
          engine.evaluateMultiPv(explorePositionReq, {
            depth: EXPLORE_DEPTH,
            multiPv: EXPLORE_MULTI_PV,
            signal: controller.signal,
            priority: 'interactive',
          }),
        )
        .then((candidates) => {
          if (controller.signal.aborted) return
          setLiveExplore({ fen, candidates })
          if (candidates[0]) {
            setExploreBarEval({ score: candidates[0].score, sideToMove: sideToMove(fen) })
          }
        })
        .catch((err) => {
          if (controller.signal.aborted) return
          if (err instanceof Error && err.name === 'AbortError') return
          setLiveExplore({ fen, candidates: [], failed: true })
        })
    }, EXPLORE_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [explorePositionReq, exploreTerminal])

  // Stable keyboard navigation handler backed by refs so listeners never tear down on every ply.
  const keyStateRef = useRef({
    ply,
    total,
    autoSeekTarget,
    pvPreview,
    pvStep,
    activeVariation,
    go,
    exitPv,
    stepPvTo,
    exitExplore,
    stepExploreTo,
  })
  useEffect(() => {
    plyRef.current = ply
    keyStateRef.current = {
      ply,
      total,
      autoSeekTarget,
      pvPreview,
      pvStep,
      activeVariation,
      go,
      exitPv,
      stepPvTo,
      exitExplore,
      stepExploreTo,
    }
  }, [
    ply,
    total,
    autoSeekTarget,
    pvPreview,
    pvStep,
    activeVariation,
    go,
    exitPv,
    stepPvTo,
    exitExplore,
    stepExploreTo,
  ])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      ) {
        return
      }
      const st = keyStateRef.current
      if (st.autoSeekTarget !== null) {
        setAutoSeekTarget(null)
        if (e.key === ' ' || e.key === 'Escape') {
          e.preventDefault()
          return
        }
      }
      if (st.activeVariation) {
        if (e.key === 'Escape') {
          e.preventDefault()
          st.exitExplore()
          return
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          st.stepExploreTo(st.activeVariation.cursor - 1)
          return
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          st.stepExploreTo(st.activeVariation.cursor + 1)
          return
        }
        return
      }
      if (st.pvPreview) {
        if (e.key === 'Escape') {
          e.preventDefault()
          st.exitPv()
          return
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          st.stepPvTo(st.pvStep - 1)
          return
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          st.stepPvTo(st.pvStep + 1)
          return
        }
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        st.go(st.ply - 1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        st.go(st.ply + 1)
      } else if (e.key === 'Home') {
        e.preventDefault()
        st.go(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        st.go(st.total)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const activePvStepObj = pvPreview && pvStep > 0 ? (pvPreview.steps[pvStep - 1] ?? null) : null
  const nextPvStepObj = pvPreview ? (pvPreview.steps[pvStep] ?? null) : null
  const currentVariationNode =
    activeVariation && activeVariation.cursor > 0
      ? (activeVariation.nodes[activeVariation.cursor - 1] ?? null)
      : null

  const boardFen = activeVariation
    ? currentVariationNode
      ? currentVariationNode.fenAfter
      : activeVariation.anchorFen
    : pvPreview
      ? activePvStepObj
        ? activePvStepObj.fenAfter
        : pvPreview.startFen
      : frame.fen

  const syzygyEligible = useMemo(() => isSyzygyEligible(boardFen), [boardFen])

  useEffect(() => {
    if (!syzygyEligible) return
    const targetFen = boardFen
    const controller = new AbortController()
    void fetchSyzygyWithCache(targetFen, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return
      setSyzygyState({
        fen: targetFen,
        status: result ? 'ready' : 'offline',
        result,
      })
    })
    return () => controller.abort()
  }, [boardFen, syzygyEligible])

  const activeLastMove = activeVariation
    ? currentVariationNode
      ? { from: currentVariationNode.from, to: currentVariationNode.to }
      : null
    : pvPreview
      ? activePvStepObj
        ? { from: activePvStepObj.move.from, to: activePvStepObj.move.to }
        : null
      : frame.lastMove

  const activeClocks = activeVariation
    ? (timeline[activeVariation.anchorPly]?.clocks ?? frame.clocks)
    : frame.clocks

  // Use precomputed O(1) threats during game navigation; compute only when branched/previewed.
  const branchThreats = useMemo(
    () =>
      showThreats && (activeVariation !== null || pvPreview !== null)
        ? [...hangingPieces(boardFen, 'white'), ...hangingPieces(boardFen, 'black')]
        : [],
    [boardFen, activeVariation, pvPreview, showThreats],
  )
  const activeThreats = showThreats
    ? activeVariation !== null || pvPreview !== null
      ? branchThreats
      : frame.threats
    : []

  const turnPrefix = sideToMove(boardFen) === 'white' ? 'w' : 'b'
  const legalTargets = useMemo(
    () => (selectedSquare ? legalTargetsFrom(boardFen, selectedSquare) : []),
    [boardFen, selectedSquare],
  )

  const squareStyles: Record<string, CSSProperties> = {}
  if (activeLastMove) {
    squareStyles[activeLastMove.from] = LAST_MOVE_STYLE
    squareStyles[activeLastMove.to] = LAST_MOVE_STYLE
  }
  if (selectedSquare) {
    squareStyles[selectedSquare] = SELECTED_STYLE
    for (const sq of legalTargets) {
      squareStyles[sq] = TARGET_STYLE
    }
  }
  for (const square of activeThreats) {
    squareStyles[square] = { ...squareStyles[square], ...THREAT_STYLE }
  }

  function tryBoardMove(from: string, to: string): boolean {
    const step = tryPlayExploreMove(boardFen, from, to)
    if (!step) return false
    setSelectedSquare(null)
    setAutoSeekTarget(null)
    setSnapAnim(false)
    playMoveSan(step.move.san)

    if (activeVariation) {
      setVariationTree((prev) =>
        playVariationMove(prev, activeVariation.anchorPly, boardFen, step.move.uci),
      )
      return true
    }

    if (pvPreview) {
      const priorUcis = pvPreview.steps.slice(0, pvStep).map((s) => s.move.uci)
      const anchor = pvPreview.anchorPly
      const anchorFen = timeline[anchor]?.fen ?? replay.startFen
      exitPv()
      setVariationTree((prev) =>
        playVariationLine(exitVariation(prev), anchor, anchorFen, [...priorUcis, step.move.uci]),
      )
      return true
    }

    // Playing the exact next move of the game steps along the main line; any deviation opens/branches Explore.
    const nextGameMove = replay.moves[ply]
    if (nextGameMove && nextGameMove.uci === step.move.uci) {
      setPly((p) => Math.min(total, p + 1))
      return true
    }
    setVariationTree((prev) =>
      playVariationMove(exitVariation(prev), ply, frame.fen, step.move.uci),
    )
    return true
  }

  function playSyzygyUci(uci: string) {
    if (uci.length < 4) return
    const from = uci.slice(0, 2)
    const to = uci.slice(2, 4)
    const promotion = uci.length === 5 ? (uci.slice(4, 5) as 'q' | 'r' | 'b' | 'n') : undefined
    const step = tryPlayExploreMove(boardFen, from, to, promotion)
    if (!step) return
    setSelectedSquare(null)
    setAutoSeekTarget(null)
    setSnapAnim(false)
    playMoveSan(step.move.san)

    if (activeVariation) {
      setVariationTree((prev) =>
        playVariationMove(prev, activeVariation.anchorPly, boardFen, step.move.uci),
      )
      return
    }
    if (pvPreview) {
      const priorUcis = pvPreview.steps.slice(0, pvStep).map((s) => s.move.uci)
      const anchor = pvPreview.anchorPly
      const anchorFen = timeline[anchor]?.fen ?? replay.startFen
      exitPv()
      setVariationTree((prev) =>
        playVariationLine(exitVariation(prev), anchor, anchorFen, [...priorUcis, step.move.uci]),
      )
      return
    }
    const nextGameMove = replay.moves[ply]
    if (nextGameMove && nextGameMove.uci === step.move.uci) {
      setPly((p) => Math.min(total, p + 1))
      return
    }
    setVariationTree((prev) =>
      playVariationMove(exitVariation(prev), ply, frame.fen, step.move.uci),
    )
  }

  function handleSquareClick(square: string, pieceType: string | undefined) {
    if (selectedSquare && legalTargets.includes(square) && tryBoardMove(selectedSquare, square)) {
      return
    }
    if (selectedSquare === square) {
      setSelectedSquare(null)
      return
    }
    setSelectedSquare(pieceType?.startsWith(turnPrefix) ? square : null)
  }

  const showClocks = game.timeClass !== 'daily'
  const topColor: Color = game.userColor === 'white' ? 'black' : 'white'
  const reason = endReasonLabel(game.endReason)
  const positionEval = analysis?.positions[ply]

  const barSnapshot: ExploreEvalSnapshot | null = activeVariation
    ? exploreTerminal
      ? { score: exploreTerminal.score, sideToMove: sideToMove(boardFen) }
      : (exploreBarEval ??
        (positionEval ? { score: positionEval.score, sideToMove: sideToMove(frame.fen) } : null))
    : positionEval
      ? { score: positionEval.score, sideToMove: sideToMove(frame.fen) }
      : null

  const exploreCandidates =
    activeVariation && !exploreTerminal && liveExplore && liveExplore.fen === boardFen
      ? liveExplore.candidates
      : []

  const arrows = (() => {
    if (activeVariation) {
      if (!showArrow || exploreCandidates.length === 0) return []
      const seen = new Set<string>()
      const list: { startSquare: string; endSquare: string; color: string }[] = []
      for (let i = 0; i < exploreCandidates.length && list.length < EXPLORE_MULTI_PV; i++) {
        const uci = exploreCandidates[i]?.bestMove
        if (!uci || uci.length < 4) continue
        const key = uci.slice(0, 4)
        if (seen.has(key)) continue
        seen.add(key)
        list.push({
          startSquare: uci.slice(0, 2),
          endSquare: uci.slice(2, 4),
          color: EXPLORE_ARROW_COLORS[list.length] ?? BEST_ARROW,
        })
      }
      return list
    }
    if (pvPreview) {
      return nextPvStepObj
        ? [
            {
              startSquare: nextPvStepObj.move.from,
              endSquare: nextPvStepObj.move.to,
              color:
                sideToMove(nextPvStepObj.fenBefore) === game.userColor ? BEST_ARROW : PV_OPP_ARROW,
            },
          ]
        : []
    }
    const bestMove = positionEval && showArrow ? positionEval.bestMove : null
    return bestMove
      ? [{ startSquare: bestMove.slice(0, 2), endSquare: bestMove.slice(2, 4), color: BEST_ARROW }]
      : []
  })()

  const moveHistoryItems: MoveHistoryItem[] = useMemo(
    () =>
      replay.moves.map((m, i) => {
        const cls = analysis?.moves[i]?.moveClass
        return {
          ply: i + 1,
          san: m.san,
          symbol: cls ? MOVE_SYMBOLS[cls] : null,
          symbolClass: cls ? MOVE_CLASS_TEXT[cls] : undefined,
        }
      }),
    [replay.moves, analysis],
  )
  const blackStarts = replay.startFen.split(' ')[1] === 'b'
  const startMoveNumber = Number(replay.startFen.split(' ')[5] ?? '1') || 1

  const handleSeeLine = useCallback(
    (steps: LineStep[]) => startPvPreview(plyRef.current, frame.fen, steps),
    [frame.fen, startPvPreview],
  )

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4">
      <div className="flex w-full max-w-[560px] flex-col gap-1.5 self-center lg:max-w-[min(560px,max(320px,calc(100dvh-236px)))] lg:self-start">
        <PlayerBar
          player={game[topColor]}
          color={topColor}
          clock={showClocks ? activeClocks[topColor] : null}
        />
        <div className="flex items-stretch gap-2">
          {barSnapshot && (
            <EvalBar
              score={barSnapshot.score}
              sideToMove={barSnapshot.sideToMove}
              orientation={game.userColor}
            />
          )}
          <div className="club-board-frame min-w-0 flex-1">
            <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
              <Chessboard
                options={{
                  id: 'game-viewer',
                  position: boardFen,
                  boardOrientation: game.userColor,
                  allowDragging: true,
                  canDragPiece: ({ piece }) => piece.pieceType.startsWith(turnPrefix),
                  onPieceDrop: ({ sourceSquare, targetSquare }) =>
                    targetSquare ? tryBoardMove(sourceSquare, targetSquare) : false,
                  onSquareClick: ({ square, piece }) => handleSquareClick(square, piece?.pieceType),
                  allowDrawingArrows: true,
                  arrows,
                  squareStyles,
                  animationDurationInMs: snapAnim ? 0 : 110,
                  ...boardColors,
                }}
              />
            </div>
          </div>
        </div>
        <PlayerBar
          player={game[game.userColor]}
          color={game.userColor}
          clock={showClocks ? activeClocks[game.userColor] : null}
        />
        <Controls ply={ply} total={total} go={go} />
        {moments.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={prevCritical === null && autoSeekTarget === null}
              onClick={() => startAutoSeek(prevCritical)}
              className={`min-h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                autoSeekTarget !== null && autoSeekTarget < ply
                  ? 'animate-pulse border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/70 hover:text-white'
              }`}
            >
              {autoSeekTarget !== null && autoSeekTarget < ply
                ? `⏸ ${t('viewer.critical.stop')}`
                : `⏮ ${t('viewer.critical.prev')}`}
            </button>
            <button
              type="button"
              disabled={nextCritical === null && autoSeekTarget === null}
              onClick={() => startAutoSeek(nextCritical)}
              className={`min-h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                autoSeekTarget !== null && autoSeekTarget > ply
                  ? 'animate-pulse border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/70 hover:text-white'
              }`}
            >
              {autoSeekTarget !== null && autoSeekTarget > ply
                ? `⏸ ${t('viewer.critical.stop')}`
                : `⏭ ${t('viewer.critical.next')}`}
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs text-slate-300">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={showThreats}
              onChange={(e) => setShowThreats(e.target.checked)}
              className="size-3.5 accent-rose-500"
            />
            {t('viewer.review.threats')}
          </label>
          {(analysis || activeVariation) && (
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={showArrow}
                onChange={(e) => setShowArrow(e.target.checked)}
                className="size-3.5 accent-emerald-500"
              />
              {t('viewer.review.bestArrow')}
            </label>
          )}
        </div>
        {showThreats && (
          <p className="text-[11px] text-slate-500">{t('viewer.review.threatsLegend')}</p>
        )}
        {analysis && review && (
          <EvalGraph
            wins={review.wins}
            moves={analysis.moves}
            ply={activeVariation ? activeVariation.anchorPly : ply}
            onSelect={go}
            branchPlies={branchedPlies}
            branchCounts={branchCounts}
          />
        )}
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-bold ${outcomeStyles[game.outcome]}`}
            >
              {t(`outcome.${game.outcome}`)}
            </span>
            {reason && <span className="text-slate-300">{reason}</span>}
          </div>
          <p className="text-xs text-slate-400">
            {timeClassLabel(game.timeClass)} · {timeControlLabel(game.timeControl)} ·{' '}
            {formatDateTime(game.endTime)}
          </p>
          {game.opening && <p className="text-xs text-slate-300">{game.opening.name}</p>}
          {isSparringGameId(game.id) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
              <span className="rounded-md bg-fuchsia-500/20 px-2 py-0.5 font-semibold text-fuchsia-200">
                {t('viewer.sparringBadge')}
              </span>
              <a
                href={routeHref({ name: 'rivals', username: game.username })}
                className="font-medium text-fuchsia-300 hover:underline"
              >
                {t('viewer.backToRivals')} →
              </a>
            </div>
          ) : (
            (externalUrl || isImportedGameId(game.id)) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                {externalUrl && (
                  <a
                    href={externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="self-start text-emerald-400 hover:underline"
                  >
                    {t(`viewer.open.${gameSource(game.id)}`)} ↗
                  </a>
                )}
                {isImportedGameId(game.id) && (
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">
                    {t('viewer.importedBadge')}
                  </span>
                )}
              </div>
            )
          )}
        </div>

        {syzygyEligible && (
          <SyzygyTablebaseCard boardFen={boardFen} state={syzygyState} onPlayMove={playSyzygyUci} />
        )}

        {activeVariation ? (
          <ExplorePanel
            tree={variationTree}
            line={activeVariation}
            siblingBranches={activeSiblingBranches}
            boardFen={boardFen}
            live={liveExplore}
            terminal={exploreTerminal}
            onStep={stepExploreTo}
            onSelectNode={selectVariationBranch}
            onDeleteBranch={deleteVariationNode}
            onPlayLine={playExploreLine}
            onExit={exitExplore}
          />
        ) : (
          <>
            {mainLineBranches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-950/25 px-3 py-2 text-xs">
                <span className="font-mono font-semibold text-sky-300">
                  ◆ {t('viewer.explore.savedBranches', { count: mainLineBranches.length })}
                </span>
                {mainLineBranches.map((branch, idx) => (
                  <button
                    key={branch.id}
                    type="button"
                    onClick={() => selectVariationBranch(branch.id)}
                    className="rounded-md border border-sky-500/45 bg-sky-500/15 px-2 py-0.5 font-mono font-semibold text-sky-100 transition-colors hover:border-sky-400 hover:bg-sky-500/25"
                    title={t('viewer.explore.openBranch')}
                  >
                    {t('viewer.explore.branchLabel', { index: idx + 1 })}: {branch.san}
                  </button>
                ))}
              </div>
            )}
            {analysis && review ? (
              <>
                {pvPreview && (
                  <PvPreviewPanel
                    preview={pvPreview}
                    step={pvStep}
                    autoPlaying={pvAuto}
                    userColor={game.userColor}
                    onStep={stepPvTo}
                    onToggleAuto={() => {
                      if (!pvAuto && pvStep >= pvPreview.steps.length) setPvStep(0)
                      setPvAuto((v) => !v)
                    }}
                    onClose={exitPv}
                  />
                )}
                <MoveInsight
                  game={game}
                  timeline={timeline}
                  analysis={analysis}
                  ply={ply}
                  motifs={review.motifs}
                  accuracy={review.accuracy}
                  pvActive={pvPreview !== null && pvPreview.anchorPly === ply}
                  onSeeLine={handleSeeLine}
                  onExitLine={exitPv}
                />
                <KeyMoments
                  game={game}
                  timeline={timeline}
                  analysis={analysis}
                  motifs={review.motifs}
                  go={go}
                  ply={ply}
                />
              </>
            ) : (
              <>
                <AnalyzePrompt game={game} autoAnalyze={autoAnalyze} />
                <p className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs text-slate-400">
                  🧭 {t('viewer.explore.hint')}
                </p>
              </>
            )}
          </>
        )}

        <MoveHistory
          moves={moveHistoryItems}
          activePly={ply}
          onSelectPly={go}
          blackStarts={blackStarts}
          startMoveNumber={startMoveNumber}
          showControls
          maxHeightClass="max-h-60 lg:max-h-[340px]"
        />
        <p className="hidden text-xs text-slate-500 sm:block">{t('viewer.keyboardHint')}</p>
      </aside>
    </div>
  )
}

const PlayerBar = memo(function PlayerBar({
  player,
  color,
  clock,
}: {
  player: PlayerInfo
  color: Color
  clock: number | null
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="flex min-w-0 items-center gap-2">
        <span
          aria-label={t(`color.${color}`)}
          className={`inline-block size-3 shrink-0 rounded-sm border border-slate-500 ${
            color === 'white' ? 'bg-slate-100' : 'bg-slate-950'
          }`}
        />
        <span className="truncate font-medium">{player.username}</span>
        <span className="text-slate-400">({player.rating})</span>
      </span>
      {clock !== null && (
        <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs tabular-nums">
          {formatClock(clock)}
        </span>
      )}
    </div>
  )
})

const Controls = memo(function Controls({
  ply,
  total,
  go,
}: {
  ply: number
  total: number
  go: (ply: number) => void
}) {
  const buttons = [
    { label: t('viewer.first'), icon: '⏮', target: 0, disabled: ply === 0 },
    { label: t('viewer.prev'), icon: '◀', target: ply - 1, disabled: ply === 0 },
    { label: t('viewer.next'), icon: '▶', target: ply + 1, disabled: ply === total },
    { label: t('viewer.last'), icon: '⏭', target: total, disabled: ply === total },
  ]
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {buttons.map((b) => (
        <button
          key={b.label}
          type="button"
          aria-label={b.label}
          title={b.label}
          disabled={b.disabled}
          onClick={() => go(b.target)}
          className="min-h-9 rounded-lg bg-slate-800 text-base hover:bg-slate-700 disabled:opacity-40"
        >
          {b.icon}
        </button>
      ))}
    </div>
  )
})

const SYZYGY_CATEGORY_STYLES: Record<SyzygyCategory, string> = {
  win: 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200',
  'cursed-win': 'border-amber-500/60 bg-amber-500/20 text-amber-200',
  draw: 'border-slate-500/60 bg-slate-700/40 text-slate-200',
  'blessed-loss': 'border-amber-500/60 bg-amber-500/20 text-amber-200',
  loss: 'border-rose-500/60 bg-rose-500/20 text-rose-200',
}

function SyzygyTablebaseCard({
  boardFen,
  state,
  onPlayMove,
}: {
  boardFen: string
  state: SyzygyViewState | null
  onPlayMove: (uci: string) => void
}) {
  const matching = state && state.fen === boardFen ? state : null
  const isLoading = !matching
  const result = matching?.result ?? null

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-cyan-500/40 bg-slate-900/95 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono font-bold tracking-wider text-cyan-300 uppercase">
            ♔ {t('viewer.syzygy.title')}
          </span>
          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
            {t('viewer.syzygy.badge')}
          </span>
        </div>
        {isLoading ? (
          <span className="animate-pulse font-mono text-[11px] text-slate-400">
            {t('viewer.syzygy.loading')}
          </span>
        ) : result ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-md border px-2 py-0.5 font-semibold ${SYZYGY_CATEGORY_STYLES[result.category]}`}
            >
              {t(`viewer.syzygy.category.${result.category}`)}
            </span>
            {result.dtm !== null && (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                {t('viewer.syzygy.dtm', { value: Math.abs(result.dtm) })}
              </span>
            )}
            {result.dtz !== null && (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                {t('viewer.syzygy.dtz', { value: Math.abs(result.dtz) })}
              </span>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">{t('viewer.syzygy.offline')}</span>
        )}
      </div>

      {result && result.moves.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-slate-800/80 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400">
            <span className="font-mono font-semibold uppercase">
              {t('viewer.syzygy.bestMoves')}
            </span>
            <span>{t('viewer.syzygy.playMoveHint')}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {result.moves.map((move) => (
              <button
                key={move.uci}
                type="button"
                onClick={() => onPlayMove(move.uci)}
                className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/85 px-2.5 py-1 font-mono text-xs text-slate-100 transition-colors hover:border-cyan-400 hover:bg-cyan-500/15"
              >
                <span className="font-bold">{move.san}</span>
                <span
                  className={`rounded border px-1 py-0.25 text-[10px] font-semibold ${SYZYGY_CATEGORY_STYLES[move.wdlCategory]}`}
                >
                  {t(`viewer.syzygy.category.${move.wdlCategory}`)}
                </span>
                {move.dtz !== null && (
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {t('viewer.syzygy.dtz', { value: Math.abs(move.dtz) })}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function ExplorePanel({
  tree,
  line,
  siblingBranches,
  boardFen,
  live,
  terminal,
  onStep,
  onSelectNode,
  onDeleteBranch,
  onPlayLine,
  onExit,
}: {
  tree: VariationTree
  line: ActiveVariationLine
  siblingBranches: readonly VariationNode[]
  boardFen: string
  live: LiveExploreState | null
  terminal: PositionEval | null
  onStep: (nextCursor: number) => void
  onSelectNode: (nodeId: string) => void
  onDeleteBranch: (nodeId: string) => void
  onPlayLine: (steps: readonly LineStep[]) => void
  onExit: () => void
}) {
  const matching = !terminal && live && live.fen === boardFen ? live : null
  const isEvaluating = !terminal && !matching
  const turnColor = sideToMove(boardFen)
  const topScore = terminal?.score ?? matching?.candidates[0]?.score ?? null
  const currentNode = line.cursor > 0 ? (line.nodes[line.cursor - 1] ?? null) : null
  const subBranches = useMemo(() => {
    if (!currentNode || currentNode.childrenIds.length <= 1) return []
    return currentNode.childrenIds
      .map((id) => tree.nodes[id])
      .filter((n): n is VariationNode => Boolean(n))
  }, [currentNode, tree.nodes])

  const candidateLines = useMemo(() => {
    const list = matching ? matching.candidates : []
    return list.slice(0, EXPLORE_MULTI_PV).map((c) => ({
      evalText: formatScore(c.score, turnColor),
      steps: buildLineSteps(boardFen, c.pv, 5),
    }))
  }, [boardFen, matching, turnColor])

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-emerald-500/50 bg-slate-900 p-3.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold tracking-wider text-emerald-300 uppercase">
            🧭 {t('viewer.explore.title')}
          </span>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
            {line.anchorPly > 0
              ? t('viewer.explore.fromMove', { move: Math.ceil(line.anchorPly / 2) })
              : t('viewer.analysis.startPosition')}
          </span>
          {siblingBranches.length > 1 && (
            <span className="rounded-md bg-sky-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-200">
              ◆ {t('viewer.explore.branches', { count: siblingBranches.length })}
            </span>
          )}
          {topScore ? (
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-xs font-bold text-emerald-200 tabular-nums">
              {formatScore(topScore, turnColor)}
            </span>
          ) : (
            isEvaluating && (
              <span className="animate-pulse font-mono text-[11px] text-slate-400">
                {t('viewer.explore.thinking')}
              </span>
            )
          )}
        </div>
        <button
          type="button"
          onClick={onExit}
          className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-500"
        >
          ↩ {t('viewer.explore.backToGame')}
        </button>
      </div>

      {/* Sibling root branches at this anchor ply */}
      {siblingBranches.length > 0 && (
        <div className="flex flex-col gap-1 rounded-lg border border-slate-800/90 bg-slate-950/60 p-2">
          {siblingBranches.length > 1 && (
            <span className="text-[11px] text-slate-400">{t('viewer.explore.siblingHint')}</span>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {siblingBranches.map((branch, idx) => {
              const isActive = branch.id === line.rootId
              return (
                <div
                  key={branch.id}
                  className={`inline-flex items-center overflow-hidden rounded-lg border text-xs ${
                    isActive
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onSelectNode(branch.id)}
                    className="px-2 py-1 font-mono font-semibold hover:text-white"
                  >
                    {t('viewer.explore.branchLabel', { index: idx + 1 })}: {branch.san}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t('viewer.explore.deleteBranch')}: ${branch.san}`}
                    title={t('viewer.explore.deleteBranch')}
                    onClick={() => onDeleteBranch(branch.id)}
                    className="border-l border-slate-700/70 px-1.5 py-1 text-[11px] text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    ×
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Variation controls + clickable move breadcrumb */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={line.cursor <= 0}
          onClick={() => onStep(line.cursor - 1)}
          aria-label={t('viewer.prev')}
          className="min-h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-40"
        >
          ◀
        </button>
        <button
          type="button"
          disabled={line.cursor >= line.nodes.length}
          onClick={() => onStep(line.cursor + 1)}
          aria-label={t('viewer.next')}
          className="min-h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-40"
        >
          ▶
        </button>
        <button
          type="button"
          disabled={line.cursor === 0}
          onClick={() => onStep(0)}
          className="min-h-8 rounded-lg border border-slate-800 bg-slate-950 px-2.5 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white disabled:opacity-40"
        >
          ⟲ {t('viewer.explore.reset')}
        </button>
        <button
          type="button"
          onClick={() => onDeleteBranch(line.rootId)}
          className="ml-auto min-h-8 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-xs font-medium text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-500/20"
        >
          ✕ {t('viewer.explore.deleteBranch')}
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {line.nodes.map((node, idx) => {
          const absPly = line.anchorPly + idx + 1
          const moveNum = Math.ceil(absPly / 2)
          const isWhite = sideToMove(node.fenBefore) === 'white'
          const active = line.cursor === idx + 1
          const hasSubBranches = node.childrenIds.length > 1
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onStep(idx + 1)}
              className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold transition-colors ${
                active
                  ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                  : 'border-slate-700 bg-slate-950/80 text-slate-200 hover:border-slate-500'
              }`}
            >
              {moveNum}
              {isWhite ? '.' : '…'} {node.san}
              {hasSubBranches && ' ◆'}
            </button>
          )
        })}
      </div>

      {/* Inline sub-branch switcher when the active variation node forks further */}
      {subBranches.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] text-slate-400">{t('viewer.explore.subBranches')}</span>
          {subBranches.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => onSelectNode(child.id)}
              className="rounded-md border border-sky-500/45 bg-sky-500/15 px-2 py-0.5 font-mono font-semibold text-sky-200 hover:border-sky-400 hover:bg-sky-500/25"
            >
              {child.san}
            </button>
          ))}
        </div>
      )}

      {/* Live Stockfish MultiPV candidate moves */}
      <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            {t('viewer.explore.candidates')}
          </span>
          {isEvaluating && (
            <span className="animate-pulse text-[11px] text-emerald-300">
              {t('viewer.explore.thinking')}
            </span>
          )}
        </div>

        {terminal ? (
          <p className="text-xs text-slate-300">{t('viewer.explore.terminal')}</p>
        ) : candidateLines.length === 0 ? (
          <p className="text-xs text-slate-400">{t('viewer.explore.noEval')}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {candidateLines.map((candidate, idx) => (
              <li
                key={idx}
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/75 px-2.5 py-1.5 text-xs"
              >
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                    EXPLORE_RANK_STYLES[idx] ?? 'border-slate-700 bg-slate-800 text-slate-200'
                  }`}
                >
                  #{idx + 1} · {candidate.evalText}
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {candidate.steps.map((step, sIdx) => (
                    <button
                      key={`${sIdx}:${step.move.uci}`}
                      type="button"
                      onClick={() => onPlayLine(candidate.steps.slice(0, sIdx + 1))}
                      className={`rounded px-1.5 py-0.5 font-mono transition-colors ${
                        sIdx === 0
                          ? 'bg-slate-800 font-bold text-white hover:bg-emerald-600'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {step.move.san}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-slate-500">{t('viewer.explore.hint')}</p>
      </div>
    </div>
  )
}

function PvPreviewPanel({
  preview,
  step,
  autoPlaying,
  userColor,
  onStep,
  onToggleAuto,
  onClose,
}: {
  preview: PvPreviewState
  step: number
  autoPlaying: boolean
  userColor: Color
  onStep: (next: number) => void
  onToggleAuto: () => void
  onClose: () => void
}) {
  const activeStep = step > 0 ? (preview.steps[step - 1] ?? null) : null
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-emerald-500/50 bg-slate-900/95 p-3 text-sm shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold tracking-wider text-emerald-300 uppercase">
            ▶ {t('viewer.pv.title')}
          </span>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {step}/{preview.steps.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
        >
          ↩ {t('viewer.pv.backToGame')}
        </button>
      </div>

      {activeStep ? (
        <p className="text-xs text-slate-200">
          <span className="font-bold">{formatMoveBadge(activeStep.move)}</span>{' '}
          <span className="text-slate-400">({formatMoveAction(activeStep.move)})</span>
        </p>
      ) : (
        <p className="text-xs text-slate-400">{t('viewer.pv.startHint')}</p>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => onStep(step - 1)}
          aria-label={t('viewer.prev')}
          className="min-h-8 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-40"
        >
          ◀
        </button>
        <button
          type="button"
          disabled={step >= preview.steps.length}
          onClick={() => onStep(step + 1)}
          aria-label={t('viewer.next')}
          className="min-h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          ▶
        </button>
        <button
          type="button"
          onClick={onToggleAuto}
          className={`min-h-8 rounded-lg border px-3 text-xs font-semibold transition-colors ${
            autoPlaying
              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
              : 'border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
          }`}
        >
          {autoPlaying ? `⏸ ${t('viewer.pv.pause')}` : `▶ ${t('viewer.pv.autoPlay')}`}
        </button>
        <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block size-2 rounded-full bg-emerald-400" />
            {t('viewer.pv.legendYou')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block size-2 rounded-full bg-sky-400" />
            {t('viewer.pv.legendOpp')}
          </span>
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {preview.steps.map((s, idx) => {
          const isUser = sideToMove(s.fenBefore) === userColor
          const active = step === idx + 1
          return (
            <button
              key={`${idx}:${s.move.uci}`}
              type="button"
              onClick={() => onStep(idx + 1)}
              className={`rounded-lg border px-2 py-1 font-mono text-xs font-semibold transition-colors ${
                active
                  ? isUser
                    ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                    : 'border-sky-300 bg-sky-500 text-slate-950'
                  : isUser
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400'
                    : 'border-sky-500/40 bg-sky-500/10 text-sky-200 hover:border-sky-400'
              }`}
            >
              {idx + 1}. {s.move.san}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const MoveInsight = memo(function MoveInsight({
  game,
  timeline,
  analysis,
  ply,
  motifs,
  accuracy,
  pvActive,
  onSeeLine,
  onExitLine,
}: {
  game: Game
  timeline: readonly { fen: string }[]
  analysis: AnalysisRecord
  ply: number
  motifs: Motif[][]
  accuracy: Record<Color, number | null>
  pvActive: boolean
  onSeeLine: (steps: LineStep[]) => void
  onExitLine: () => void
}) {
  const position = analysis.positions[ply]
  const fen = timeline[ply]?.fen ?? timeline[0]!.fen
  const prevFen = ply > 0 ? (timeline[ply - 1]?.fen ?? timeline[0]!.fen) : fen
  const move = ply > 0 ? analysis.moves[ply - 1] : undefined
  const before = ply > 0 ? analysis.positions[ply - 1] : undefined
  const isError =
    move?.moveClass === 'inaccuracy' ||
    move?.moveClass === 'mistake' ||
    move?.moveClass === 'blunder'
  const moveNumber = Math.ceil(ply / 2)
  const moveMotifs = useMemo(() => (ply > 0 ? (motifs[ply - 1] ?? []) : []), [motifs, ply])

  const insightData = useMemo(() => {
    const betterMove = isError && before?.bestMove ? describeMove(prevFen, before.bestMove) : null
    const nextBestMove = position?.bestMove ? describeMove(fen, position.bestMove) : null
    const pvSteps = position
      ? buildLineSteps(
          fen,
          position.pv.length > 0 ? position.pv : position.bestMove ? [position.bestMove] : [],
          6,
        )
      : []
    const coaching =
      isError && move && before?.bestMove && position
        ? explainMistake({
            fen: prevFen,
            color: move.color,
            playedUci: move.uci,
            bestUci: before.bestMove,
            bestPv: before.pv,
            afterPlayedPv: position.pv,
            motifs: moveMotifs,
          })
        : null
    return {
      better: betterMove?.san ?? null,
      nextBestMove,
      nextBest: nextBestMove?.san ?? null,
      pvSteps,
      coaching,
    }
  }, [before, fen, isError, move, moveMotifs, position, prevFen])

  const { better, nextBestMove, nextBest, pvSteps, coaching } = insightData

  // One-line comment, computed only for the selected move (nothing is stored or precomputed).
  const comment = useMemo(() => {
    const after = analysis.positions[ply]
    if (!move || !before || !after) return null
    try {
      return commentMove({
        move,
        before,
        after,
        fenBefore: prevFen,
        fenAfter: fen,
        motifs: moveMotifs,
        prevOwnUci: analysis.moves[ply - 3]?.uci ?? null,
      })
    } catch {
      return null
    }
  }, [analysis, before, fen, move, moveMotifs, ply, prevFen])

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-sm">
      {comment && (
        <p
          className={`text-sm font-medium ${comment.tone === 'good' ? 'text-emerald-300' : 'text-amber-200'}`}
        >
          {formatMoveComment(comment)}
        </p>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        {move ? (
          <p className="font-medium">
            <span className="font-mono">
              {moveNumber}
              {move.color === 'white' ? '.' : '…'} {move.san}
            </span>{' '}
            <span className={MOVE_CLASS_TEXT[move.moveClass]}>
              {t(`moveClass.${move.moveClass}`)}
            </span>
            <span className="text-slate-500"> · {t(`phase.${move.phase}`)}</span>
          </p>
        ) : (
          <p className="font-medium">{t('viewer.analysis.startPosition')}</p>
        )}
        {position && (
          <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono tabular-nums">
            {t('viewer.analysis.eval', { score: formatScore(position.score, sideToMove(fen)) })}
          </span>
        )}
      </div>
      {move && (
        <p className="text-xs text-slate-400">
          {t('viewer.analysis.winChance', {
            color: t(`color.${move.color}`),
            before: Math.round(move.winBefore),
            after: Math.round(move.winAfter),
          })}
        </p>
      )}
      {coaching ? (
        <div className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
          {moveMotifs.length > 0 && <MotifChips motifs={moveMotifs} />}
          <p className="text-slate-200">{formatPlayedReason(coaching)}</p>
          <p className="text-emerald-300">
            ✓{' '}
            {formatBestReason(
              coaching.best.move,
              coaching.best.reason,
              undefined,
              coaching.best.pvOutcome,
            )}
          </p>
          {move?.color === game.userColor && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
              {coaching.tip !== 'general' && (
                <p className="text-xs text-amber-200/90">💡 {formatCoachTip(coaching)}</p>
              )}
              <a
                href={routeHref({
                  name: 'rivals',
                  username: game.username,
                  tab: 'nemesis',
                  fen: prevFen,
                  color: game.userColor,
                })}
                className="ml-auto shrink-0 rounded-md border border-slate-700/80 bg-transparent px-2 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-800/60 hover:text-slate-100"
              >
                {t('viewer.review.sparFromHere')}
              </a>
            </div>
          )}
        </div>
      ) : (
        <>
          {better && (
            <p className="text-emerald-300">{t('viewer.analysis.better', { move: better })}</p>
          )}
          {moveMotifs.length > 0 && (
            <div className="flex flex-col gap-1">
              <MotifChips motifs={moveMotifs} />
              <p className="text-xs text-slate-400">{t(`motif.desc.${moveMotifs[0] as Motif}`)}</p>
            </div>
          )}
        </>
      )}
      {nextBest && (
        <div className="flex flex-col gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 p-2.5 text-xs">
          <span className="text-slate-300">
            {t('viewer.review.nextBest', {
              move: nextBestMove ? formatMoveAction(nextBestMove) : nextBest,
            })}
          </span>
          {pvSteps.length > 0 &&
            (pvActive ? (
              <button
                type="button"
                onClick={onExitLine}
                className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/70 bg-emerald-500/20 px-4 py-1.5 font-bold text-emerald-100 transition-colors hover:bg-emerald-500/30 sm:w-auto sm:self-start"
              >
                ↩ {t('viewer.pv.backToGame')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSeeLine(pvSteps)}
                className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 font-bold text-white shadow-sm transition-colors hover:bg-emerald-500 sm:w-auto sm:self-start"
              >
                ▶ {t('viewer.pv.seeLine')}
              </button>
            ))}
        </div>
      )}
      <div className="flex flex-col gap-1 border-t border-slate-800 pt-2 text-xs">
        {(['white', 'black'] as const).map((color) => (
          <p key={color} className="flex items-center justify-between gap-2">
            <span className={color === game.userColor ? 'text-slate-200' : 'text-slate-400'}>
              {game[color].username}
            </span>
            <span className="flex items-center gap-3">
              {accuracy[color] !== null && (
                <span className="text-slate-300 tabular-nums">
                  {t('viewer.review.accuracy', { value: formatNumber(accuracy[color] ?? 0, 1) })}
                </span>
              )}
              <ErrorChips counts={analysis.summary[color]} />
            </span>
          </p>
        ))}
        <p className="text-slate-500">{t('viewer.analysis.engine', { depth: analysis.depth })}</p>
      </div>
    </div>
  )
})

/** The user's biggest mistakes of the game, each a button that jumps to the move plus a quiet sparring link. */
const KeyMoments = memo(function KeyMoments({
  game,
  timeline,
  analysis,
  motifs,
  ply,
  go,
}: {
  game: Game
  timeline: readonly { fen: string }[]
  analysis: AnalysisRecord
  motifs: Motif[][]
  ply: number
  go: (ply: number) => void
}) {
  const moments = useMemo(
    () => keyMoments(analysis.moves, game.userColor),
    [analysis.moves, game.userColor],
  )
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 text-sm">
      <h2 className="font-semibold">{t('viewer.review.keyMoments')}</h2>
      {moments.length === 0 ? (
        <p className="text-slate-400">{t('viewer.review.noKeyMoments')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {moments.map((m) => {
            const motif = motifs[m.ply - 1]?.[0]
            const beforeFen = timeline[m.ply - 1]?.fen ?? timeline[0]!.fen
            return (
              <li
                key={m.ply}
                className={`flex flex-col gap-1 rounded-xl border p-2 ${
                  ply === m.ply
                    ? 'border-slate-600 bg-slate-800/80'
                    : 'border-slate-800/80 bg-slate-950/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => go(m.ply)}
                  aria-pressed={ply === m.ply}
                  className="flex w-full flex-wrap items-baseline gap-x-2 text-left hover:text-white"
                >
                  <span className="font-mono font-semibold">
                    {Math.ceil(m.ply / 2)}
                    {m.color === 'white' ? '.' : '…'} {m.san}
                    <span className={MOVE_CLASS_TEXT[m.moveClass]}>
                      {MOVE_SYMBOLS[m.moveClass]}
                    </span>
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {formatPercent(m.winBefore / 100)} → {formatPercent(m.winAfter / 100)}
                  </span>
                  {motif && <span className="text-xs text-amber-200">{t(`motif.${motif}`)}</span>}
                </button>
                <a
                  href={routeHref({
                    name: 'rivals',
                    username: game.username,
                    tab: 'nemesis',
                    fen: beforeFen,
                    color: m.color,
                  })}
                  className="self-start rounded-md border border-slate-700/80 bg-transparent px-2 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-800/60 hover:text-slate-100"
                >
                  {t('viewer.review.sparFromHere')}
                </a>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
})

function AnalyzePrompt({ game, autoAnalyze }: { game: Game; autoAnalyze: boolean }) {
  const runner = useAnalysisRunner()
  const [filter, setFilter] = useState<GameFilter | null>(null)
  const [now] = useState(() => Date.now())
  const isSparring = isSparringGameId(game.id)
  const isImported = isImportedGameId(game.id)

  useEffect(() => {
    void getGameFilter().then(setFilter)
    if (isSparring || autoAnalyze) {
      analysisRunner.start(game.username, game.id, { force: autoAnalyze })
    }
  }, [game.id, game.username, isSparring, autoAnalyze])

  const current = runner.status === 'running' ? runner.current : null
  const isRunning = current?.gameId === game.id
  // Analysis only covers games matching the shared filter (sparring and extension-imported games can bypass).
  const bypassFilter = isSparring || isImported || autoAnalyze
  const tempoOk = bypassFilter || (filter?.timeClasses.includes(game.timeClass) ?? false)
  const rangeOk =
    bypassFilter || (filter ? filterByDateRange([game], filter.dateRange, now).length > 0 : false)

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 text-sm">
      {isRunning && current ? (
        <div className="flex flex-col gap-1.5" role="status">
          <p className="text-slate-300">
            {t('viewer.analysis.running', { done: current.done, total: current.total })}
          </p>
          <ProgressBar value={current.done / current.total} />
        </div>
      ) : (
        <>
          <p className="text-slate-300">{t('viewer.analysis.none')}</p>
          {filter &&
            (tempoOk && rangeOk ? (
              <button
                type="button"
                onClick={() =>
                  analysisRunner.start(game.username, game.id, { force: bypassFilter })
                }
                className="min-h-10 self-start rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
              >
                {t('viewer.analysis.analyze')}
              </button>
            ) : (
              <p className="text-slate-400">
                {tempoOk
                  ? t('viewer.analysis.outOfRange', { range: t(`games.range.${filter.dateRange}`) })
                  : t('viewer.analysis.filteredOut', { tempo: timeClassLabel(game.timeClass) })}
              </p>
            ))}
        </>
      )}
      {runner.status === 'error' && (
        <p className="text-rose-400" role="alert">
          {t('analysis.error', { message: runner.error ?? '' })}
        </p>
      )}
    </div>
  )
}
