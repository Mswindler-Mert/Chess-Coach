import { Chess, type Square } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { terminalEval } from '../core/analysis/analyzeGame'
import { describeMove } from '../core/analysis/explainMove'
import type { PositionEval, Score } from '../core/analysis/types'
import type { Color, Outcome } from '../core/games/model'
import { formatClock } from '../core/games/replay'
import {
  buildSparringGameRecord,
  SPARRING_GAME_PREFIX,
  STANDARD_START_FEN,
} from '../core/rivals/saveSparring'
import type { ScoutProfile } from '../core/rivals/scout'
import {
  inspectUserSparringMove,
  pickCloneMove,
  pickWeaknessHunterMove,
  TEMPO_CONFIGS,
  TIME_TROUBLE_SECONDS,
  type BotMoveDecision,
  type SparringSlip,
  type SparringTempo,
} from '../core/rivals/sparring'
import type { PlayerDiagnosis } from '../core/stats/diagnosis'
import { recordCategoryActivity } from '../db/daily'
import { saveSparringGame } from '../db/games'
import { getSharedEngine } from '../engine/shared'
import { t } from '../i18n'
import { EvalBar } from './EvalBar'
import { LiveReviewBanner, MoveHistory, type MoveHistoryItem } from './MoveHistory'
import { formatMoveBadge, formatThreatSentence } from './moveText'
import { routeHref } from './router'
import { playMoveSan, playSound } from './sound'
import { useBoardColors } from './theme'

const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.55)' }
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.35)' }
const DANGER_STYLE: CSSProperties = {
  backgroundColor: 'rgba(244, 63, 94, 0.45)',
  boxShadow: 'inset 0 0 0 3px rgba(244, 63, 94, 0.95)',
}
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
}
const BEST_ARROW_COLOR = 'rgba(16, 185, 129, 0.92)'
const THREAT_ARROW_COLOR = 'rgba(244, 63, 94, 0.92)'
const TEMPOS: readonly SparringTempo[] = ['unlimited', '5+0', '3+2']

interface MoveStep {
  uci: string
  san: string
  from: string
  to: string
  fenBefore: string
  fenAfter: string
  mover: Color
  clockSeconds?: number | null
  userEvalBefore?: PositionEval | null
}

type SparringMode = 'train' | 'match'

function safeStartFen(raw?: string): string {
  if (!raw) return STANDARD_START_FEN
  try {
    return new Chess(raw).fen()
  } catch {
    return STANDARD_START_FEN
  }
}

export function SparringArena({
  username,
  mode,
  scout,
  diagnosis,
  initialFen,
  initialColor,
  onClearScenario,
  onGoToScout,
}: {
  username: string
  mode: 'nemesis' | 'clone'
  scout: ScoutProfile | null
  diagnosis: PlayerDiagnosis
  initialFen?: string
  initialColor?: Color
  onClearScenario?: () => void
  onGoToScout: () => void
}) {
  const startFen = useMemo(() => safeStartFen(initialFen), [initialFen])
  const isCustomScenario = startFen !== STANDARD_START_FEN

  const [userColor, setUserColor] = useState<Color>(() => {
    if (initialColor) return initialColor
    if (isCustomScenario) return startFen.split(' ')[1] === 'b' ? 'black' : 'white'
    return 'white'
  })
  const [sparringMode, setSparringMode] = useState<SparringMode>('train')
  const [tempo, setTempo] = useState<SparringTempo>('unlimited')
  const [nonce, setNonce] = useState(0)
  const [undoSignal, setUndoSignal] = useState(0)
  const [canUndo, setCanUndo] = useState(false)

  useEffect(() => {
    void getSharedEngine().catch(() => undefined)
  }, [])

  if (mode === 'clone' && (!scout || scout.games === 0)) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-2xl border border-slate-800 bg-slate-900/95 p-6">
        <p className="text-base text-slate-200">{t('sparring.pickCloneFirst')}</p>
        <button
          type="button"
          onClick={onGoToScout}
          className="min-h-10 rounded-xl bg-fuchsia-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-fuchsia-500"
        >
          {t('sparring.goToScout')}
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {isCustomScenario && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/50 bg-amber-950/35 px-4 py-3 text-sm text-amber-100">
          <span className="font-semibold">{t('sparring.scenarioBanner')}</span>
          {onClearScenario && (
            <button
              type="button"
              onClick={onClearScenario}
              className="rounded-lg border border-amber-400/60 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-100 hover:bg-amber-500/25"
            >
              {t('sparring.scenarioClear')}
            </button>
          )}
        </div>
      )}

      {/* Top Arena Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-lg" aria-hidden="true">
                {mode === 'clone' ? '👤' : '😈'}
              </span>
              <h2 className="text-lg font-bold text-white">
                {mode === 'clone' && scout
                  ? t('sparring.mode.clone', { name: scout.username })
                  : t('sparring.mode.nemesis')}
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              {mode === 'clone' && scout
                ? t('sparring.mode.cloneSub', {
                    name: scout.username,
                    rating: scout.avgRating,
                  })
                : t('sparring.mode.nemesisSub')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Color picker (locked when playing a custom recovery FEN so turn matches the mistake) */}
            {!isCustomScenario && (
              <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
                <span className="px-2 text-slate-400">{t('sparring.playAs')}</span>
                {(['white', 'black'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setUserColor(c)
                      setNonce((n) => n + 1)
                    }}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                      userColor === c
                        ? 'bg-fuchsia-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {t(`color.${c}`)}
                  </button>
                ))}
              </div>
            )}

            {/* Tempo / Clock selector */}
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <span className="px-2 text-slate-400">⏱ {t('sparring.tempo.label')}</span>
              {TEMPOS.map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => {
                    setTempo(tp)
                    setNonce((n) => n + 1)
                  }}
                  className={`rounded-lg px-2.5 py-1 font-mono font-semibold transition-colors ${
                    tempo === tp ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {t(`sparring.tempo.${tp}`)}
                </button>
              ))}
            </div>

            {sparringMode === 'train' && (
              <button
                type="button"
                disabled={!canUndo}
                onClick={() => setUndoSignal((s) => s + 1)}
                className="min-h-10 rounded-xl border border-emerald-500/60 bg-emerald-500/15 px-3.5 text-xs font-bold text-emerald-200 transition-colors hover:border-emerald-400 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ↩ {t('sparring.takebackMove')}
              </button>
            )}

            <button
              type="button"
              onClick={() => setNonce((n) => n + 1)}
              className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-xs font-semibold text-slate-200 hover:border-fuchsia-400 hover:text-white"
            >
              ↻ {t('sparring.newGame')}
            </button>
          </div>
        </div>

        {/* Distinct Training Mode vs Serious Match Mode Selector */}
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={sparringMode === 'train'}
            onClick={() => setSparringMode('train')}
            className={`flex flex-col gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
              sparringMode === 'train'
                ? 'border-emerald-500/80 bg-emerald-950/35 text-white'
                : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <span className="text-sm font-bold">🛡 {t('sparring.modeTrain')}</span>
            <span className="text-xs opacity-80">{t('sparring.modeTrainSub')}</span>
          </button>
          <button
            type="button"
            aria-pressed={sparringMode === 'match'}
            onClick={() => setSparringMode('match')}
            className={`flex flex-col gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
              sparringMode === 'match'
                ? 'border-amber-500/80 bg-amber-950/35 text-white'
                : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <span className="text-sm font-bold">⚔️ {t('sparring.modeMatch')}</span>
            <span className="text-xs opacity-80">{t('sparring.modeMatchSub')}</span>
          </button>
        </div>
      </div>

      <SparringSession
        key={`${username}:${mode}:${sparringMode}:${tempo}:${startFen}:${userColor}:${nonce}`}
        username={username}
        mode={mode}
        scout={scout}
        diagnosis={diagnosis}
        startFen={startFen}
        userColor={userColor}
        coachMode={sparringMode === 'train'}
        tempo={tempo}
        undoSignal={undoSignal}
        onCanUndoChange={setCanUndo}
        onNewGame={() => setNonce((n) => n + 1)}
      />
    </div>
  )
}

function ClockChip({
  label,
  ms,
  active,
  timed,
}: {
  label: string
  ms: number
  active: boolean
  timed: boolean
}) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  const low = timed && sec < TIME_TROUBLE_SECONDS
  return (
    <div className="flex items-center justify-between gap-2 px-1 text-sm">
      <span className="truncate font-semibold text-slate-200">{label}</span>
      {timed && (
        <span
          className={`rounded-lg border px-2.5 py-1 font-mono text-sm font-bold tabular-nums ${
            low
              ? 'border-rose-500 bg-rose-950/70 text-rose-200'
              : active
                ? 'border-emerald-500/70 bg-emerald-950/40 text-emerald-200'
                : 'border-slate-800 bg-slate-900 text-slate-400'
          }`}
        >
          {formatClock(sec)}
        </span>
      )}
    </div>
  )
}

function SparringSession({
  username,
  mode,
  scout,
  diagnosis,
  startFen,
  userColor,
  coachMode,
  tempo,
  undoSignal,
  onCanUndoChange,
  onNewGame,
}: {
  username: string
  mode: 'nemesis' | 'clone'
  scout: ScoutProfile | null
  diagnosis: PlayerDiagnosis
  startFen: string
  userColor: Color
  coachMode: boolean
  tempo: SparringTempo
  undoSignal: number
  onCanUndoChange: (can: boolean) => void
  onNewGame: () => void
}) {
  const boardColors = useBoardColors()
  const botColor: Color = userColor === 'white' ? 'black' : 'white'
  const myPrefix = userColor === 'white' ? 'w' : 'b'
  const tempoCfg = TEMPO_CONFIGS[tempo]
  const isTimed = tempo !== 'unlimited'
  const botStartNeeded = useMemo(() => {
    const turnColor: Color = startFen.split(' ')[1] === 'b' ? 'black' : 'white'
    return turnColor === botColor
  }, [startFen, botColor])

  const [moves, setMoves] = useState<MoveStep[]>([])
  const [viewPly, setViewPly] = useState<number | null>(null)
  const [selected, setSelected] = useState<Square | null>(null)
  const [status, setStatus] = useState<'playing' | 'thinking' | 'paused-slip' | 'ended'>(
    botStartNeeded ? 'thinking' : 'playing',
  )
  const [barEval, setBarEval] = useState<{ score: Score; sideToMove: Color }>({
    score: { type: 'cp', value: 20 },
    sideToMove: startFen.split(' ')[1] === 'b' ? 'black' : 'white',
  })
  const [lastBotDecision, setLastBotDecision] = useState<BotMoveDecision | null>(null)
  const [pendingSlip, setPendingSlip] = useState<SparringSlip | null>(null)
  const [showBestPreview, setShowBestPreview] = useState(false)
  const [slipsLog, setSlipsLog] = useState<SparringSlip[]>([])
  const [outcome, setOutcome] = useState<'win' | 'loss' | 'draw' | 'ended' | null>(null)
  const [endReason, setEndReason] = useState<string>('resigned')
  const [savedGameId, setSavedGameId] = useState<string | null>(null)
  const [clocksMs, setClocksMs] = useState<{ white: number; black: number }>({
    white: tempoCfg.initialMs,
    black: tempoCfg.initialMs,
  })

  const clocksRef = useRef(clocksMs)
  const movesRef = useRef<MoveStep[]>([])
  const prevUserEvalRef = useRef<PositionEval | null>(null)
  const pendingBotReplyRef = useRef<{
    fen: string
    uciHistory: string[]
    candidates: PositionEval[]
  } | null>(null)
  const mountedRef = useRef(true)
  const savedOnceRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const botName =
    mode === 'clone' && scout ? `${scout.username} (Clone)` : t('sparring.mode.nemesis')
  const botRating = mode === 'clone' && scout ? scout.avgRating : 750

  const persistFinishedMatch = useCallback(
    (finalMoves: readonly MoveStep[], finalOutcome: Outcome, reason: string) => {
      if (savedOnceRef.current || finalMoves.length === 0) return
      savedOnceRef.current = true
      const id = `${SPARRING_GAME_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const record = buildSparringGameRecord({
        id,
        ownerUsername: username,
        botName,
        botRating,
        userColor,
        outcome: finalOutcome,
        endReason: reason,
        startFen,
        moves: finalMoves.map((m) => ({ san: m.san, clockSeconds: m.clockSeconds })),
        timeClass: tempoCfg.timeClass,
        timeControl: tempoCfg.timeControl,
        endTime: Date.now(),
      })
      void saveSparringGame(record).then(() => {
        if (mountedRef.current) setSavedGameId(id)
      })
      void recordCategoryActivity('sparring')
    },
    [botName, botRating, startFen, tempoCfg.timeClass, tempoCfg.timeControl, userColor, username],
  )

  const livePly = moves.length
  const displayedPly = viewPly !== null ? Math.max(0, Math.min(livePly, viewPly)) : livePly
  const isReviewingPast = viewPly !== null && displayedPly < livePly

  const showingBestOnBoard = status === 'paused-slip' && showBestPreview && moves.length > 0
  const currentLiveFen = moves.length > 0 ? moves[moves.length - 1]!.fenAfter : startFen
  const activeFen = showingBestOnBoard
    ? moves[moves.length - 1]!.fenBefore
    : isReviewingPast
      ? displayedPly > 0
        ? moves[displayedPly - 1]!.fenAfter
        : startFen
      : currentLiveFen
  const lastStep = showingBestOnBoard
    ? moves.length > 1
      ? moves[moves.length - 2]!
      : null
    : displayedPly > 0
      ? moves[displayedPly - 1]!
      : null

  const isUserTurn =
    !isReviewingPast && (status === 'playing' || (status === 'paused-slip' && showBestPreview))

  // Real-time chess clock countdown when playing with 5+0 or 3+2
  useEffect(() => {
    if (!isTimed || (status !== 'playing' && status !== 'thinking')) return
    const activeSide: Color = status === 'playing' ? userColor : botColor
    let lastTick = Date.now()
    const timer = window.setInterval(() => {
      const now = Date.now()
      const elapsed = now - lastTick
      lastTick = now
      const nextVal = Math.max(0, clocksRef.current[activeSide] - elapsed)
      const updated = { ...clocksRef.current, [activeSide]: nextVal }
      clocksRef.current = updated
      setClocksMs(updated)
      if (nextVal <= 0) {
        window.clearInterval(timer)
        const finalOutcome: Outcome = activeSide === userColor ? 'loss' : 'win'
        playSound(finalOutcome === 'win' ? 'correct' : 'wrong')
        setOutcome(finalOutcome)
        setEndReason('timeout')
        setStatus('ended')
        persistFinishedMatch(movesRef.current, finalOutcome, 'timeout')
      }
    }, 200)
    return () => window.clearInterval(timer)
  }, [botColor, isTimed, persistFinishedMatch, status, userColor])

  const hasUserMove = moves.some((m) => m.mover === userColor)
  const canUndoNow = coachMode && hasUserMove && status !== 'thinking'
  useEffect(() => {
    onCanUndoChange(canUndoNow)
  }, [canUndoNow, onCanUndoChange])

  const executeBotTurn = useCallback(
    async (fen: string, uciHistory: string[], precomputed?: PositionEval[]) => {
      try {
        const engine = await getSharedEngine()
        const candidates =
          precomputed ??
          (await engine.evaluateMultiPv(
            { startFen, moves: uciHistory, fen },
            { depth: 9, multiPv: 5, priority: 'interactive', maxTimeMs: 1500 },
          ))

        if (!mountedRef.current || clocksRef.current[botColor] < 0) return

        const decision =
          mode === 'clone' && scout
            ? pickCloneMove({ fen, candidates, scout, ply: uciHistory.length })
            : pickWeaknessHunterMove({ fen, candidates, diagnosis, ply: uciHistory.length })

        if (!decision) {
          setStatus('ended')
          setOutcome('draw')
          setEndReason('stalemate')
          persistFinishedMatch(movesRef.current, 'draw', 'stalemate')
          return
        }

        const chess = new Chess(fen)
        const move = chess.move({
          from: decision.uci.slice(0, 2),
          to: decision.uci.slice(2, 4),
          promotion: decision.uci.length > 4 ? decision.uci.slice(4, 5) : undefined,
        })
        const nextFen = chess.fen()
        const nextHistory = [...uciHistory, move.lan]

        let botClockSec: number | null = null
        if (isTimed) {
          if (clocksRef.current[botColor] <= 0) return
          const nextBotMs = clocksRef.current[botColor] + tempoCfg.incrementMs
          const updated = { ...clocksRef.current, [botColor]: nextBotMs }
          clocksRef.current = updated
          setClocksMs(updated)
          botClockSec = Math.ceil(nextBotMs / 1000)
        }

        playMoveSan(move.san)
        setLastBotDecision(decision)
        setViewPly(null)
        const nextSteps: MoveStep[] = [
          ...movesRef.current,
          {
            uci: move.lan,
            san: move.san,
            from: move.from,
            to: move.to,
            fenBefore: fen,
            fenAfter: nextFen,
            mover: botColor,
            clockSeconds: botClockSec,
          },
        ]
        movesRef.current = nextSteps
        setMoves(nextSteps)

        if (chess.isGameOver()) {
          const endOutcome: Outcome = chess.isCheckmate() ? 'loss' : 'draw'
          const reason = chess.isCheckmate() ? 'checkmated' : 'stalemate'
          playSound(endOutcome === 'loss' ? 'wrong' : 'move')
          setOutcome(endOutcome)
          setEndReason(reason)
          setStatus('ended')
          persistFinishedMatch(nextSteps, endOutcome, reason)
          return
        }

        const term = terminalEval(nextFen)
        if (term) {
          prevUserEvalRef.current = term
          setBarEval({ score: term.score, sideToMove: userColor })
        } else {
          const userEval = await engine.evaluate(
            { startFen, moves: nextHistory, fen: nextFen },
            { depth: 8, priority: 'interactive', maxTimeMs: 1500 },
          )
          if (!mountedRef.current) return
          prevUserEvalRef.current = userEval
          setBarEval({ score: userEval.score, sideToMove: userColor })
        }

        setStatus('playing')
      } catch {
        if (mountedRef.current) setStatus('playing')
      }
    },
    [
      botColor,
      diagnosis,
      isTimed,
      mode,
      persistFinishedMatch,
      scout,
      startFen,
      tempoCfg.incrementMs,
      userColor,
    ],
  )

  const startedRef = useRef(false)
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    if (botStartNeeded) {
      queueMicrotask(() => void executeBotTurn(startFen, []))
    } else {
      void getSharedEngine().then(async (engine) => {
        const ev = await engine.evaluate(
          { startFen, moves: [], fen: startFen },
          { depth: 8, priority: 'interactive' },
        )
        if (mountedRef.current) {
          prevUserEvalRef.current = ev
          setBarEval({ score: ev.score, sideToMove: userColor })
        }
      })
    }
  }, [botStartNeeded, executeBotTurn, startFen, userColor])

  const performManualUndo = useCallback(() => {
    if (!coachMode || status === 'thinking') return
    const prev = movesRef.current
    if (!prev.some((m) => m.mover === userColor)) return
    const cut =
      status === 'paused-slip' || prev[prev.length - 1]?.mover === userColor
        ? prev.length - 1
        : Math.max(0, prev.length - 2)
    const next = prev.slice(0, cut)
    movesRef.current = next
    setMoves(next)

    const restoredEval = prev[cut]?.userEvalBefore ?? null
    prevUserEvalRef.current = restoredEval
    if (restoredEval) {
      setBarEval({ score: restoredEval.score, sideToMove: userColor })
    } else {
      const restoredFen = next.length > 0 ? next[next.length - 1]!.fenAfter : startFen
      const history = next.map((m) => m.uci)
      void getSharedEngine().then(async (engine) => {
        const ev = await engine.evaluate(
          { startFen, moves: history, fen: restoredFen },
          { depth: 8, priority: 'interactive' },
        )
        if (mountedRef.current) {
          prevUserEvalRef.current = ev
          setBarEval({ score: ev.score, sideToMove: userColor })
        }
      })
    }
    savedOnceRef.current = false
    setSavedGameId(null)
    setPendingSlip(null)
    setShowBestPreview(false)
    pendingBotReplyRef.current = null
    setOutcome(null)
    setSelected(null)
    setViewPly(null)
    setStatus('playing')
  }, [coachMode, startFen, status, userColor])

  const prevUndoRef = useRef(undoSignal)
  useEffect(() => {
    if (undoSignal !== prevUndoRef.current) {
      prevUndoRef.current = undoSignal
      queueMicrotask(() => performManualUndo())
    }
  }, [undoSignal, performManualUndo])

  function tryUserMove(from: string, to: string): boolean {
    if (!isUserTurn) return false

    const baseMoves = showingBestOnBoard ? moves.slice(0, -1) : moves
    const fenBefore = baseMoves.length > 0 ? baseMoves[baseMoves.length - 1]!.fenAfter : startFen
    const chess = new Chess(fenBefore)
    let move
    try {
      move = chess.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }

    let remainingSecBeforeMove: number | null = null
    let userClockAfterSec: number | null = null
    if (isTimed) {
      remainingSecBeforeMove = Math.ceil(clocksRef.current[userColor] / 1000)
      const nextUserMs = clocksRef.current[userColor] + tempoCfg.incrementMs
      const updated = { ...clocksRef.current, [userColor]: nextUserMs }
      clocksRef.current = updated
      setClocksMs(updated)
      userClockAfterSec = Math.ceil(nextUserMs / 1000)
    }

    const evalSnapshot = prevUserEvalRef.current
    const fenAfter = chess.fen()
    const nextHistory = [...baseMoves.map((m) => m.uci), move.lan]

    setSelected(null)
    setViewPly(null)
    setPendingSlip(null)
    setShowBestPreview(false)
    pendingBotReplyRef.current = null
    playMoveSan(move.san)

    const nextSteps: MoveStep[] = [
      ...baseMoves,
      {
        uci: move.lan,
        san: move.san,
        from: move.from,
        to: move.to,
        fenBefore,
        fenAfter,
        mover: userColor,
        clockSeconds: userClockAfterSec,
        userEvalBefore: evalSnapshot,
      },
    ]
    movesRef.current = nextSteps
    setMoves(nextSteps)

    if (chess.isGameOver()) {
      const endOutcome: Outcome = chess.isCheckmate() ? 'win' : 'draw'
      const reason = chess.isCheckmate() ? 'checkmated' : 'stalemate'
      playSound('correct')
      setOutcome(endOutcome)
      setEndReason(reason)
      setStatus('ended')
      persistFinishedMatch(nextSteps, endOutcome, reason)
      return true
    }

    setStatus('thinking')

    void (async () => {
      try {
        const engine = await getSharedEngine()
        const candidates = await engine.evaluateMultiPv(
          { startFen, moves: nextHistory, fen: fenAfter },
          { depth: 9, multiPv: 5, priority: 'interactive', maxTimeMs: 1500 },
        )
        if (!mountedRef.current) return

        const topBotEval = candidates[0] ?? null
        if (topBotEval) {
          setBarEval({ score: topBotEval.score, sideToMove: botColor })
        }

        const slip = inspectUserSparringMove({
          ply: nextHistory.length,
          fenBefore,
          fenAfter,
          playedUci: move.lan,
          playedSan: move.san,
          userColor,
          evalBefore: evalSnapshot,
          evalAfter: topBotEval,
          diagnosis,
          remainingSeconds: remainingSecBeforeMove,
        })

        if (slip) {
          if (coachMode) {
            playSound('wrong')
            pendingBotReplyRef.current = { fen: fenAfter, uciHistory: nextHistory, candidates }
            setPendingSlip(slip)
            setShowBestPreview(false)
            setStatus('paused-slip')
            return
          }
          setSlipsLog((prev) => [...prev, slip])
        }

        await executeBotTurn(fenAfter, nextHistory, candidates)
      } catch {
        if (mountedRef.current) setStatus('playing')
      }
    })()

    return true
  }

  function handleTakebackSlip() {
    const next = movesRef.current.slice(0, -1)
    movesRef.current = next
    setMoves(next)
    setPendingSlip(null)
    setShowBestPreview(false)
    pendingBotReplyRef.current = null
    setViewPly(null)
    if (prevUserEvalRef.current) {
      setBarEval({ score: prevUserEvalRef.current.score, sideToMove: userColor })
    }
    setStatus('playing')
  }

  function handleIgnoreSlip() {
    if (pendingSlip) setSlipsLog((prev) => [...prev, pendingSlip])
    setPendingSlip(null)
    setShowBestPreview(false)
    setViewPly(null)
    const pending = pendingBotReplyRef.current
    pendingBotReplyRef.current = null
    if (pending) {
      setStatus('thinking')
      void executeBotTurn(pending.fen, pending.uciHistory, pending.candidates)
    } else {
      setStatus('playing')
    }
  }

  const targets = useMemo(() => {
    if (!selected || !isUserTurn) return []
    return new Chess(activeFen).moves({ square: selected, verbose: true }).map((m) => m.to)
  }, [activeFen, selected, isUserTurn])

  function onSquareClick(square: string, pieceType: string | undefined) {
    if (!isUserTurn) return
    if (selected && targets.includes(square as Square) && tryUserMove(selected, square)) return
    setSelected(pieceType?.startsWith(myPrefix) ? (square as Square) : null)
  }

  const squareStyles: Record<string, CSSProperties> = {}
  if (lastStep) {
    squareStyles[lastStep.from] = LAST_MOVE_STYLE
    squareStyles[lastStep.to] = LAST_MOVE_STYLE
  }
  if (!isReviewingPast && status === 'paused-slip' && !showBestPreview && pendingSlip?.threat) {
    squareStyles[pendingSlip.threat.to] = DANGER_STYLE
  }
  if (selected && isUserTurn) {
    squareStyles[selected] = SELECTED_STYLE
    for (const sq of targets) squareStyles[sq] = TARGET_STYLE
  }

  const arrows = (() => {
    if (isReviewingPast || status !== 'paused-slip' || !pendingSlip) return []
    if (showBestPreview && pendingSlip.bestUci) {
      return [
        {
          startSquare: pendingSlip.bestUci.slice(0, 2),
          endSquare: pendingSlip.bestUci.slice(2, 4),
          color: BEST_ARROW_COLOR,
        },
      ]
    }
    if (pendingSlip.threat) {
      return [
        {
          startSquare: pendingSlip.threat.from,
          endSquare: pendingSlip.threat.to,
          color: THREAT_ARROW_COLOR,
        },
      ]
    }
    if (pendingSlip.punishUci) {
      return [
        {
          startSquare: pendingSlip.punishUci.slice(0, 2),
          endSquare: pendingSlip.punishUci.slice(2, 4),
          color: THREAT_ARROW_COLOR,
        },
      ]
    }
    return []
  })()

  const betterHintDetails = useMemo(() => {
    if (!pendingSlip?.bestUci || moves.length === 0) return null
    const fenBefore = moves[moves.length - 1]!.fenBefore
    return describeMove(fenBefore, pendingSlip.bestUci)
  }, [pendingSlip, moves])

  const punishMoveDetails = useMemo(() => {
    if (!pendingSlip?.punishUci || moves.length === 0) return null
    const fenAfter = moves[moves.length - 1]!.fenAfter
    return describeMove(fenAfter, pendingSlip.punishUci)
  }, [pendingSlip, moves])

  const moveHistoryItems: MoveHistoryItem[] = useMemo(
    () => moves.map((m, idx) => ({ ply: idx + 1, san: m.san })),
    [moves],
  )
  const blackStarts = startFen.split(' ')[1] === 'b'
  const startMoveNumber = Number(startFen.split(' ')[5] ?? '1') || 1
  const timeTroubleSlips = slipsLog.filter((s) => s.inTimeTrouble).length

  const outcomeTitle =
    endReason === 'timeout'
      ? outcome === 'win'
        ? t('sparring.over.timeoutWin')
        : t('sparring.over.timeoutLoss')
      : outcome
        ? t(`sparring.over.${outcome}`)
        : ''

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* Left: Live Review Banner + Bot Clock + EvalBar + Board + User Clock */}
      <div className="flex w-full max-w-[600px] flex-col gap-2 self-center lg:self-start">
        {isReviewingPast && <LiveReviewBanner onReturnToLive={() => setViewPly(null)} />}
        <ClockChip
          label={botName}
          ms={clocksMs[botColor]}
          active={status === 'thinking'}
          timed={isTimed}
        />
        <div className="flex items-stretch gap-2.5">
          <EvalBar score={barEval.score} sideToMove={barEval.sideToMove} orientation={userColor} />
          <div className="club-board-frame min-w-0 flex-1">
            <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
              <Chessboard
                options={{
                  id: 'sparring-arena-board',
                  position: activeFen,
                  boardOrientation: userColor,
                  allowDragging: isUserTurn,
                  canDragPiece: ({ piece }) => isUserTurn && piece.pieceType.startsWith(myPrefix),
                  onPieceDrop: ({ sourceSquare, targetSquare }) =>
                    targetSquare ? tryUserMove(sourceSquare, targetSquare) : false,
                  onSquareClick: ({ piece, square }) => onSquareClick(square, piece?.pieceType),
                  arrows,
                  allowDrawingArrows: false,
                  squareStyles,
                  animationDurationInMs: 200,
                  ...boardColors,
                }}
              />
            </div>
          </div>
        </div>
        <ClockChip
          label={username}
          ms={clocksMs[userColor]}
          active={status === 'playing'}
          timed={isTimed}
        />
      </div>

      {/* Right: Live Coach & Bot Telemetry Feed */}
      <aside className="flex min-w-0 flex-1 flex-col gap-3.5 text-sm">
        {status !== 'ended' && status !== 'paused-slip' && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/95 px-4 py-3">
            <span className="font-semibold text-slate-100">
              {status === 'thinking'
                ? `⏳ ${t('sparring.thinking')}`
                : isReviewingPast
                  ? `⏮ ${t('moves.reviewingPast')}`
                  : `⚡ ${t('sparring.yourTurn')}`}
            </span>
            {moves.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  setOutcome('ended')
                  setEndReason('resigned')
                  setStatus('ended')
                  persistFinishedMatch(movesRef.current, 'loss', 'resigned')
                }}
                className="text-xs font-medium text-slate-400 hover:text-rose-300"
              >
                {t('sparring.resign')}
              </button>
            )}
          </div>
        )}

        {/* COACH INTERVENTION CARD */}
        {status === 'paused-slip' && pendingSlip && (
          <div className="flex flex-col gap-3 rounded-2xl border-2 border-rose-500/80 bg-rose-950/40 p-4 shadow-lg shadow-black/40">
            <p className="font-mono text-xs font-bold tracking-wider text-rose-300 uppercase">
              🚨 {t('sparring.coachAlert.title')}
            </p>
            <p className="text-[15px] leading-relaxed font-medium text-rose-100">
              {pendingSlip.kind === 'hung-piece' && pendingSlip.threat
                ? t('sparring.coachAlert.hung', {
                    detail: formatThreatSentence(pendingSlip.threat, 'own'),
                  })
                : pendingSlip.kind === 'walked-into-fork'
                  ? t('sparring.coachAlert.fork', { san: pendingSlip.playedSan })
                  : pendingSlip.kind === 'walked-into-mate'
                    ? t('sparring.coachAlert.mate', { san: pendingSlip.playedSan })
                    : t('sparring.coachAlert.loss', {
                        san: pendingSlip.playedSan,
                        loss: Math.round(pendingSlip.loss),
                      })}
            </p>

            {punishMoveDetails && !showBestPreview && (
              <p className="rounded-lg border border-rose-500/35 bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-200">
                ⚡{' '}
                {t('sparring.coachAlert.punish', {
                  move: formatMoveBadge(punishMoveDetails),
                })}
              </p>
            )}

            {showBestPreview && betterHintDetails && (
              <p className="rounded-lg border border-emerald-500/50 bg-emerald-950/50 px-3 py-2 text-sm font-bold text-emerald-200">
                💡{' '}
                {t('sparring.coachAlert.betterHint', {
                  move: formatMoveBadge(betterHintDetails),
                })}
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleTakebackSlip}
                className="min-h-10 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
              >
                {t('sparring.coachAlert.takebackFind')}
              </button>
              {pendingSlip.bestUci && (
                <button
                  type="button"
                  aria-pressed={showBestPreview}
                  onClick={() => {
                    setViewPly(null)
                    setShowBestPreview(true)
                  }}
                  className={`min-h-10 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                    showBestPreview
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                      : 'border-sky-500/60 bg-sky-950/40 text-sky-200 hover:border-sky-400 hover:bg-sky-900/50'
                  }`}
                >
                  {t('sparring.coachAlert.showBest')}
                </button>
              )}
              <button
                type="button"
                onClick={handleIgnoreSlip}
                className="min-h-10 rounded-xl border border-rose-500/50 bg-rose-950/50 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/50"
              >
                {t('sparring.coachAlert.continue')}
              </button>
            </div>
          </div>
        )}

        {/* POST-GAME AUTOPSY CARD + FULL ANALYSIS SHORTCUT */}
        {status === 'ended' && outcome && (
          <div className="flex flex-col gap-3.5 rounded-2xl border border-fuchsia-500/50 bg-slate-900/95 p-5 shadow-lg shadow-black/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-white">{outcomeTitle}</h3>
              <div className="flex flex-wrap gap-2">
                {savedGameId && (
                  <a
                    href={routeHref({ name: 'game', username, id: savedGameId })}
                    className="inline-flex min-h-9 items-center rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
                  >
                    {t('sparring.openAnalysis')}
                  </a>
                )}
                <button
                  type="button"
                  onClick={onNewGame}
                  className="min-h-9 rounded-xl bg-fuchsia-600 px-4 text-xs font-semibold text-white hover:bg-fuchsia-500"
                >
                  ↻ {t('sparring.newGame')}
                </button>
              </div>
            </div>

            {savedGameId && <p className="text-xs text-slate-400">{t('sparring.savedNote')}</p>}

            <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
              <p className="font-mono text-xs font-bold tracking-wider text-fuchsia-300 uppercase">
                🩺 {t('sparring.autopsy.title')}
              </p>
              {isTimed && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-950/25 px-3 py-1.5 text-xs font-semibold text-amber-200">
                  {t('sparring.autopsy.timeTrouble', { count: timeTroubleSlips })}
                </p>
              )}
              {slipsLog.length === 0 ? (
                <p className="text-sm font-medium text-emerald-300">
                  ✓ {t('sparring.autopsy.clean')}
                </p>
              ) : (
                <>
                  <p className="text-xs text-slate-300">
                    {t('sparring.autopsy.summary', { count: slipsLog.length })}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {slipsLog.map((s, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-rose-500/30 bg-rose-950/25 px-3 py-1.5 text-xs text-rose-200"
                      >
                        •{' '}
                        {t(`sparring.autopsy.item.${s.kind}`, {
                          move: s.moveNumber,
                          san: s.playedSan,
                          loss: Math.round(s.loss),
                        })}
                        {s.inTimeTrouble && ' ⏱'}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}

        {/* LIVE BOT TELEMETRY CARD */}
        <div className="flex flex-col gap-2 rounded-2xl border border-slate-800 border-t-[3px] border-t-fuchsia-400 bg-slate-900/95 p-4">
          <p className="font-mono text-xs font-bold tracking-wider text-fuchsia-300 uppercase">
            📡 {t('sparring.feed.title')}
          </p>
          {!lastBotDecision ? (
            <p className="text-sm text-slate-400">{t('sparring.feed.start')}</p>
          ) : (
            <p className="text-[15px] leading-relaxed text-slate-100">
              {lastBotDecision.source === 'book' && scout
                ? t('sparring.feed.book', {
                    name: scout.username,
                    pct: Math.round((lastBotDecision.bookShare ?? 1) * 100),
                    san: lastBotDecision.san,
                  })
                : lastBotDecision.source === 'style' && scout
                  ? t('sparring.feed.style', {
                      name: scout.username,
                      archetype: t(`rivals.archetype.${scout.archetype}`),
                      rating: scout.avgRating,
                      san: lastBotDecision.san,
                    })
                  : lastBotDecision.source === 'nemesis-opening'
                    ? t('sparring.feed.nemesisOpening', { san: lastBotDecision.san })
                    : t(
                        `sparring.feed.provoke.${
                          lastBotDecision.provocation &&
                          lastBotDecision.provocation !== 'nemesis-opening'
                            ? lastBotDecision.provocation
                            : 'keep-tension'
                        }`,
                        {
                          san: lastBotDecision.san,
                        },
                      )}
            </p>
          )}
        </div>

        {/* Interactive Move History */}
        <MoveHistory
          moves={moveHistoryItems}
          activePly={showingBestOnBoard ? Math.max(0, livePly - 1) : displayedPly}
          onSelectPly={(p) => setViewPly(p >= livePly ? null : p)}
          blackStarts={blackStarts}
          startMoveNumber={startMoveNumber}
          showControls
          enableKeyboard
        />
      </aside>
    </div>
  )
}
