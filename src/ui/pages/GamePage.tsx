import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { sideToMove } from '../../core/analysis/analyzeGame'
import { explainMistake } from '../../core/analysis/coachExplain'
import { formatScore, uciToSan } from '../../core/analysis/display'
import { buildLineSteps, describeMove, type LineStep } from '../../core/analysis/explainMove'
import { gameAccuracy, whiteWinPercents } from '../../core/analysis/accuracy'
import { tagGame, type Motif } from '../../core/analysis/motifs'
import { hangingPieces } from '../../core/analysis/hanging'
import { keyMoments, nextCriticalPly, prevCriticalPly } from '../../core/analysis/review'
import type { Color, Game, PlayerInfo } from '../../core/games/model'
import { buildReplay, clocksAt, fenAt, formatClock, type Replay } from '../../core/games/replay'
import { gameSource } from '../../core/api/source'
import { isImportedGameId } from '../../core/games/importPgn'
import { isSparringGameId } from '../../core/rivals/saveSparring'
import { getAnalysis } from '../../db/analyses'
import { filterByDateRange, type GameFilter } from '../../core/games/filter'
import { getGame, getGameFilter } from '../../db/games'
import type { AnalysisRecord } from '../../db/schema'
import { analysisRunner } from '../../engine/runner'
import { formatNumber, formatPercent, t } from '../../i18n'
import { ErrorChips, MotifChips, ProgressBar } from '../analysis'
import { EvalBar } from '../EvalBar'
import { EvalGraph } from '../EvalGraph'
import { MoveHistory, type MoveHistoryItem } from '../MoveHistory'
import { MOVE_CLASS_TEXT, MOVE_SYMBOLS, useAnalysisRunner } from '../analysisStyles'
import { playMoveSan, playSound } from '../sound'
import {
  endReasonLabel,
  formatDateTime,
  outcomeStyles,
  timeClassLabel,
  timeControlLabel,
} from '../format'
import {
  formatBestReason,
  formatCoachTip,
  formatMoveAction,
  formatMoveBadge,
  formatPlayedReason,
} from '../moveText'
import { routeHref } from '../router'
import { useBoardColors } from '../theme'

const LAST_MOVE_STYLE = { backgroundColor: 'rgba(250, 204, 21, 0.45)' }
const BEST_ARROW = 'rgba(16, 185, 129, 0.85)'
const PV_OPP_ARROW = 'rgba(56, 189, 248, 0.9)'
const THREAT_STYLE = { boxShadow: 'inset 0 0 0 4px rgba(244, 63, 94, 0.9)' }
const AUTO_SEEK_INTERVAL_MS = 270
const PV_AUTO_INTERVAL_MS = 950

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
    <div className="flex flex-col gap-4">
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
  const boardColors = useBoardColors()
  const [ply, setPly] = useState(() => Math.max(0, Math.min(total, initialPly)))
  const [showArrow, setShowArrow] = useState(true)
  const [showThreats, setShowThreats] = useState(false)
  const [autoSeekTarget, setAutoSeekTarget] = useState<number | null>(null)
  const [pvPreview, setPvPreview] = useState<PvPreviewState | null>(null)
  const [pvStep, setPvStep] = useState(0)
  const [pvAuto, setPvAuto] = useState(false)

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

  const exitPv = useCallback(() => {
    setPvPreview(null)
    setPvStep(0)
    setPvAuto(false)
  }, [])

  const go = useCallback(
    (next: number) => {
      setAutoSeekTarget(null)
      exitPv()
      const clamped = Math.max(0, Math.min(total, next))
      if (clamped !== ply && clamped > 0) {
        const moved = replay.moves[clamped - 1]
        if (moved) playMoveSan(moved.san)
      }
      setPly(clamped)
    },
    [exitPv, ply, replay.moves, total],
  )

  const stepPvTo = useCallback(
    (next: number) => {
      if (!pvPreview) return
      const clamped = Math.max(0, Math.min(pvPreview.steps.length, next))
      setPvAuto(false)
      if (clamped > pvStep && pvPreview.steps[clamped - 1]) {
        playMoveSan(pvPreview.steps[clamped - 1]!.move.san)
      } else if (clamped < pvStep) {
        playSound('move')
      }
      setPvStep(clamped)
    },
    [pvPreview, pvStep],
  )

  const startPvPreview = useCallback((anchorPly: number, startFen: string, steps: LineStep[]) => {
    if (steps.length === 0) return
    setAutoSeekTarget(null)
    setPvPreview({ anchorPly, startFen, steps })
    setPvStep(1)
    setPvAuto(false)
    playMoveSan(steps[0]!.move.san)
  }, [])

  const startAutoSeek = useCallback(
    (target: number | null) => {
      if (autoSeekTarget !== null) {
        setAutoSeekTarget(null)
        return
      }
      if (target === null || target === ply) return
      exitPv()
      setAutoSeekTarget(target)
    },
    [autoSeekTarget, exitPv, ply],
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.altKey || e.ctrlKey || e.metaKey) return
      if (autoSeekTarget !== null) {
        setAutoSeekTarget(null)
        if (e.key === ' ' || e.key === 'Escape') {
          e.preventDefault()
          return
        }
      }
      if (pvPreview) {
        if (e.key === 'Escape') {
          e.preventDefault()
          exitPv()
          return
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          stepPvTo(pvStep - 1)
          return
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          stepPvTo(pvStep + 1)
          return
        }
      }
      const actions: Record<string, (p: number) => number> = {
        ArrowLeft: (p) => p - 1,
        ArrowRight: (p) => p + 1,
        Home: () => 0,
        End: () => total,
      }
      const action = actions[e.key]
      if (!action) return
      e.preventDefault()
      setPly((p) => {
        const clamped = Math.max(0, Math.min(total, action(p)))
        if (clamped !== p && clamped > 0) {
          const moved = replay.moves[clamped - 1]
          if (moved) playMoveSan(moved.san)
        }
        return clamped
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [autoSeekTarget, exitPv, pvPreview, pvStep, replay.moves, stepPvTo, total])

  const lastMove = ply > 0 ? replay.moves[ply - 1] : undefined
  const activePvStepObj = pvPreview && pvStep > 0 ? (pvPreview.steps[pvStep - 1] ?? null) : null
  const nextPvStepObj = pvPreview ? (pvPreview.steps[pvStep] ?? null) : null
  const gameFen = fenAt(replay, ply)
  const boardFen = pvPreview
    ? activePvStepObj
      ? activePvStepObj.fenAfter
      : pvPreview.startFen
    : gameFen

  const threats = useMemo(
    () =>
      showThreats ? [...hangingPieces(boardFen, 'white'), ...hangingPieces(boardFen, 'black')] : [],
    [boardFen, showThreats],
  )
  const squareStyles: Record<string, React.CSSProperties> = {}
  if (pvPreview) {
    if (activePvStepObj) {
      squareStyles[activePvStepObj.move.from] = LAST_MOVE_STYLE
      squareStyles[activePvStepObj.move.to] = LAST_MOVE_STYLE
    }
  } else if (lastMove) {
    squareStyles[lastMove.from] = LAST_MOVE_STYLE
    squareStyles[lastMove.to] = LAST_MOVE_STYLE
  }
  for (const square of threats) {
    squareStyles[square] = { ...squareStyles[square], ...THREAT_STYLE }
  }
  const clocks = clocksAt(replay, ply)
  const showClocks = game.timeClass !== 'daily'
  const topColor: Color = game.userColor === 'white' ? 'black' : 'white'
  const reason = endReasonLabel(game.endReason)
  // The engine's best move in the position on the board, as an arrow.
  const positionEval = analysis?.positions[ply]
  const bestMove = positionEval && showArrow ? positionEval.bestMove : null
  const arrows = pvPreview
    ? nextPvStepObj
      ? [
          {
            startSquare: nextPvStepObj.move.from,
            endSquare: nextPvStepObj.move.to,
            color:
              sideToMove(nextPvStepObj.fenBefore) === game.userColor ? BEST_ARROW : PV_OPP_ARROW,
          },
        ]
      : []
    : bestMove
      ? [{ startSquare: bestMove.slice(0, 2), endSquare: bestMove.slice(2, 4), color: BEST_ARROW }]
      : []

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

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-[592px] flex-col gap-2 self-center lg:self-start">
        {pvPreview && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-100"
          >
            <span>🔍 {t('viewer.pv.banner', { step: pvStep, total: pvPreview.steps.length })}</span>
            <button
              type="button"
              onClick={exitPv}
              className="rounded-lg bg-emerald-400 px-3 py-1 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-300"
            >
              ↩ {t('viewer.pv.backToGame')}
            </button>
          </div>
        )}
        <PlayerBar
          player={game[topColor]}
          color={topColor}
          clock={showClocks ? clocks[topColor] : null}
        />
        <div className="flex items-stretch gap-2">
          {positionEval && (
            <EvalBar
              score={positionEval.score}
              sideToMove={sideToMove(gameFen)}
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
                  allowDragging: false,
                  allowDrawingArrows: true,
                  arrows,
                  squareStyles,
                  animationDurationInMs: 150,
                  ...boardColors,
                }}
              />
            </div>
          </div>
        </div>
        <PlayerBar
          player={game[game.userColor]}
          color={game.userColor}
          clock={showClocks ? clocks[game.userColor] : null}
        />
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
        <Controls ply={ply} total={total} go={go} />
        {moments.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={prevCritical === null && autoSeekTarget === null}
              onClick={() => startAutoSeek(prevCritical)}
              className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors disabled:opacity-40 ${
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
              className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors disabled:opacity-40 ${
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
        <label className="flex items-center gap-2 self-start text-sm text-slate-300">
          <input
            type="checkbox"
            checked={showThreats}
            onChange={(e) => setShowThreats(e.target.checked)}
            className="size-4 accent-rose-500"
          />
          {t('viewer.review.threats')}
        </label>
        {showThreats && (
          <p className="text-xs text-slate-500">{t('viewer.review.threatsLegend')}</p>
        )}
        {analysis && review && (
          <>
            <EvalGraph wins={review.wins} moves={analysis.moves} ply={ply} onSelect={go} />
            <label className="flex items-center gap-2 self-start text-sm text-slate-300">
              <input
                type="checkbox"
                checked={showArrow}
                onChange={(e) => setShowArrow(e.target.checked)}
                className="size-4 accent-emerald-500"
              />
              {t('viewer.review.bestArrow')}
            </label>
          </>
        )}
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-900 p-3 text-sm">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-bold ${outcomeStyles[game.outcome]}`}
            >
              {t(`outcome.${game.outcome}`)}
            </span>
            {reason && <span className="text-slate-300">{reason}</span>}
          </div>
          <p className="text-slate-400">
            {timeClassLabel(game.timeClass)} · {timeControlLabel(game.timeControl)} ·{' '}
            {formatDateTime(game.endTime)}
          </p>
          {game.opening && <p className="text-slate-300">{game.opening.name}</p>}
          {isSparringGameId(game.id) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="rounded-md bg-fuchsia-500/20 px-2 py-0.5 text-xs font-semibold text-fuchsia-200">
                {t('viewer.sparringBadge')}
              </span>
              <a
                href={routeHref({ name: 'rivals', username: game.username })}
                className="text-xs font-medium text-fuchsia-300 hover:underline"
              >
                {t('viewer.backToRivals')} →
              </a>
            </div>
          ) : (
            game.url && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <a
                  href={game.url}
                  target="_blank"
                  rel="noreferrer"
                  className="self-start text-emerald-400 hover:underline"
                >
                  {t(`viewer.open.${gameSource(game.id)}`)} ↗
                </a>
                {isImportedGameId(game.id) && (
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
                    {t('viewer.importedBadge')}
                  </span>
                )}
              </div>
            )
          )}
        </div>
        {analysis && review ? (
          <>
            <MoveInsight
              game={game}
              replay={replay}
              analysis={analysis}
              ply={ply}
              motifs={review.motifs}
              accuracy={review.accuracy}
              pvActive={pvPreview !== null && pvPreview.anchorPly === ply}
              onSeeLine={(steps) => startPvPreview(ply, gameFen, steps)}
              onExitLine={exitPv}
            />
            <KeyMoments
              game={game}
              replay={replay}
              analysis={analysis}
              motifs={review.motifs}
              go={go}
              ply={ply}
            />
          </>
        ) : (
          <AnalyzePrompt game={game} autoAnalyze={autoAnalyze} />
        )}
        <MoveHistory
          moves={moveHistoryItems}
          activePly={ply}
          onSelectPly={go}
          blackStarts={blackStarts}
          startMoveNumber={startMoveNumber}
          showControls
          maxHeightClass="max-h-72 lg:max-h-[440px]"
        />
        <p className="hidden text-xs text-slate-500 sm:block">{t('viewer.keyboardHint')}</p>
      </aside>
    </div>
  )
}

function PlayerBar({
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
        <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono tabular-nums">
          {formatClock(clock)}
        </span>
      )}
    </div>
  )
}

function Controls({ ply, total, go }: { ply: number; total: number; go: (ply: number) => void }) {
  const buttons = [
    { label: t('viewer.first'), icon: '⏮', target: 0, disabled: ply === 0 },
    { label: t('viewer.prev'), icon: '◀', target: ply - 1, disabled: ply === 0 },
    { label: t('viewer.next'), icon: '▶', target: ply + 1, disabled: ply === total },
    { label: t('viewer.last'), icon: '⏭', target: total, disabled: ply === total },
  ]
  return (
    <div className="grid grid-cols-4 gap-2">
      {buttons.map((b) => (
        <button
          key={b.label}
          type="button"
          aria-label={b.label}
          title={b.label}
          disabled={b.disabled}
          onClick={() => go(b.target)}
          className="min-h-11 rounded-lg bg-slate-800 text-lg hover:bg-slate-700 disabled:opacity-40"
        >
          {b.icon}
        </button>
      ))}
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
    <div className="flex flex-col gap-2.5 rounded-xl border border-emerald-500/45 bg-slate-900/95 p-3 text-sm">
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
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-emerald-400 hover:text-white"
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
          className="min-h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-40"
        >
          ◀
        </button>
        <button
          type="button"
          disabled={step >= preview.steps.length}
          onClick={() => onStep(step + 1)}
          aria-label={t('viewer.next')}
          className="min-h-9 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          ▶
        </button>
        <button
          type="button"
          onClick={onToggleAuto}
          className={`min-h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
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

function MoveInsight({
  game,
  replay,
  analysis,
  ply,
  motifs,
  accuracy,
  pvActive,
  onSeeLine,
  onExitLine,
}: {
  game: Game
  replay: Replay
  analysis: AnalysisRecord
  ply: number
  motifs: Motif[][]
  accuracy: Record<Color, number | null>
  pvActive: boolean
  onSeeLine: (steps: LineStep[]) => void
  onExitLine: () => void
}) {
  const position = analysis.positions[ply]
  const fen = fenAt(replay, ply)
  const move = ply > 0 ? analysis.moves[ply - 1] : undefined
  const before = ply > 0 ? analysis.positions[ply - 1] : undefined
  const isError =
    move?.moveClass === 'inaccuracy' ||
    move?.moveClass === 'mistake' ||
    move?.moveClass === 'blunder'
  const better =
    isError && before?.bestMove ? uciToSan(fenAt(replay, ply - 1), before.bestMove) : null
  const moveNumber = Math.ceil(ply / 2)
  const moveMotifs = ply > 0 ? (motifs[ply - 1] ?? []) : []
  const nextBestMove = position?.bestMove ? describeMove(fen, position.bestMove) : null
  const nextBest = position?.bestMove ? uciToSan(fen, position.bestMove) : null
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
          fen: fenAt(replay, ply - 1),
          color: move.color,
          playedUci: move.uci,
          bestUci: before.bestMove,
          bestPv: before.pv,
          afterPlayedPv: position.pv,
          motifs: moveMotifs,
        })
      : null

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-sm">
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
            ✓ {formatBestReason(coaching.best.move, coaching.best.reason)}
          </p>
          {move?.color === game.userColor && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
              <p className="text-xs text-amber-200/90">💡 {formatCoachTip(coaching)}</p>
              <a
                href={routeHref({
                  name: 'rivals',
                  username: game.username,
                  tab: 'nemesis',
                  fen: fenAt(replay, ply - 1),
                  color: game.userColor,
                })}
                className="shrink-0 rounded-lg border border-fuchsia-500/50 bg-fuchsia-500/15 px-2.5 py-1 text-xs font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            {t('viewer.review.nextBest', {
              move: nextBestMove ? formatMoveAction(nextBestMove) : nextBest,
            })}
          </span>
          {pvSteps.length > 0 &&
            (pvActive ? (
              <button
                type="button"
                onClick={onExitLine}
                className="shrink-0 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-500/30"
              >
                ↩ {t('viewer.pv.backToGame')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSeeLine(pvSteps)}
                className="shrink-0 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-200 transition-colors hover:border-emerald-400 hover:bg-emerald-500/25"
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
}

/** The user's biggest mistakes of the game, each a button that jumps to the move plus a 1-click sparring shortcut. */
function KeyMoments({
  game,
  replay,
  analysis,
  motifs,
  ply,
  go,
}: {
  game: Game
  replay: Replay
  analysis: AnalysisRecord
  motifs: Motif[][]
  ply: number
  go: (ply: number) => void
}) {
  const moments = keyMoments(analysis.moves, game.userColor)
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 text-sm">
      <h2 className="font-semibold">{t('viewer.review.keyMoments')}</h2>
      {moments.length === 0 ? (
        <p className="text-slate-400">{t('viewer.review.noKeyMoments')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {moments.map((m) => {
            const motif = motifs[m.ply - 1]?.[0]
            return (
              <li
                key={m.ply}
                className={`flex flex-col gap-1.5 rounded-xl border p-2 ${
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
                    fen: fenAt(replay, m.ply - 1),
                    color: m.color,
                  })}
                  className="self-start rounded-lg border border-fuchsia-500/45 bg-fuchsia-500/15 px-2.5 py-1 text-xs font-semibold text-fuchsia-200 transition-colors hover:border-fuchsia-400 hover:bg-fuchsia-500/25"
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
}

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
