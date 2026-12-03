import { Chess, type Square } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { terminalEval } from '../core/analysis/analyzeGame'
import { describeMove } from '../core/analysis/explainMove'
import type { PositionEval, Score } from '../core/analysis/types'
import type { Color } from '../core/games/model'
import type { ScoutProfile } from '../core/rivals/scout'
import {
  inspectUserSparringMove,
  pickCloneMove,
  pickWeaknessHunterMove,
  type BotMoveDecision,
  type SparringSlip,
} from '../core/rivals/sparring'
import type { PlayerDiagnosis } from '../core/stats/diagnosis'
import { recordActivity } from '../db/daily'
import { getSharedEngine } from '../engine/shared'
import { t } from '../i18n'
import { EvalBar } from './EvalBar'
import { formatMoveBadge, formatThreatSentence } from './moveText'
import { playMoveSan, playSound } from './sound'
import { useBoardColors } from './theme'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.55)' }
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.35)' }
const DANGER_STYLE: CSSProperties = {
  backgroundColor: 'rgba(244, 63, 94, 0.45)',
  boxShadow: 'inset 0 0 0 3px rgba(244, 63, 94, 0.95)',
}
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
}

interface MoveStep {
  uci: string
  san: string
  from: string
  to: string
  fenBefore: string
  fenAfter: string
  mover: Color
}

export function SparringArena({
  mode,
  scout,
  diagnosis,
  onGoToScout,
}: {
  mode: 'nemesis' | 'clone'
  scout: ScoutProfile | null
  diagnosis: PlayerDiagnosis
  onGoToScout: () => void
}) {
  const [userColor, setUserColor] = useState<Color>('white')
  const [coachMode, setCoachMode] = useState(true)
  const [nonce, setNonce] = useState(0)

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
      {/* Top Arena Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 p-4">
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
          {/* Color picker */}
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

          {/* Coach Mode toggle */}
          <button
            type="button"
            aria-pressed={coachMode}
            onClick={() => setCoachMode((v) => !v)}
            className={`min-h-9 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              coachMode
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                : 'border-amber-500/60 bg-amber-500/15 text-amber-200'
            }`}
          >
            {coachMode ? `🛡 ${t('sparring.coachOn')}` : `⚔️ ${t('sparring.coachOff')}`}
          </button>

          {/* Restart button */}
          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            className="min-h-9 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-xs font-semibold text-slate-200 hover:border-fuchsia-400 hover:text-white"
          >
            ↻ {t('sparring.newGame')}
          </button>
        </div>
      </div>

      <SparringSession
        key={`${mode}:${scout?.username ?? 'nemesis'}:${userColor}:${nonce}`}
        mode={mode}
        scout={scout}
        diagnosis={diagnosis}
        userColor={userColor}
        coachMode={coachMode}
        onNewGame={() => setNonce((n) => n + 1)}
      />
    </div>
  )
}

function SparringSession({
  mode,
  scout,
  diagnosis,
  userColor,
  coachMode,
  onNewGame,
}: {
  mode: 'nemesis' | 'clone'
  scout: ScoutProfile | null
  diagnosis: PlayerDiagnosis
  userColor: Color
  coachMode: boolean
  onNewGame: () => void
}) {
  const boardColors = useBoardColors()
  const botColor: Color = userColor === 'white' ? 'black' : 'white'
  const myPrefix = userColor === 'white' ? 'w' : 'b'

  const [moves, setMoves] = useState<MoveStep[]>([])
  const [selected, setSelected] = useState<Square | null>(null)
  const [status, setStatus] = useState<'playing' | 'thinking' | 'paused-slip' | 'ended'>(
    userColor === 'black' ? 'thinking' : 'playing',
  )
  const [barEval, setBarEval] = useState<{ score: Score; sideToMove: Color }>({
    score: { type: 'cp', value: 20 },
    sideToMove: 'white',
  })
  const [lastBotDecision, setLastBotDecision] = useState<BotMoveDecision | null>(null)
  const [pendingSlip, setPendingSlip] = useState<SparringSlip | null>(null)
  const [slipsLog, setSlipsLog] = useState<SparringSlip[]>([])
  const [outcome, setOutcome] = useState<'win' | 'loss' | 'draw' | 'ended' | null>(null)

  const prevUserEvalRef = useRef<PositionEval | null>(null)
  const pendingBotReplyRef = useRef<{
    fen: string
    uciHistory: string[]
    candidates: PositionEval[]
  } | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const currentFen = moves.length > 0 ? moves[moves.length - 1]!.fenAfter : START_FEN
  const lastStep = moves.length > 0 ? moves[moves.length - 1]! : null
  const isUserTurn = status === 'playing'

  const executeBotTurn = useCallback(
    async (fen: string, uciHistory: string[], precomputed?: PositionEval[]) => {
      try {
        const engine = await getSharedEngine()
        const candidates =
          precomputed ??
          (await engine.evaluateMultiPv(
            { startFen: START_FEN, moves: uciHistory, fen },
            { depth: 9, multiPv: 5 },
          ))

        if (!mountedRef.current) return

        const decision =
          mode === 'clone' && scout
            ? pickCloneMove({ fen, candidates, scout, ply: uciHistory.length })
            : pickWeaknessHunterMove({ fen, candidates, diagnosis, ply: uciHistory.length })

        if (!decision) {
          setStatus('ended')
          setOutcome('draw')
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

        playMoveSan(move.san)
        setLastBotDecision(decision)
        setMoves((prev) => [
          ...prev,
          {
            uci: move.lan,
            san: move.san,
            from: move.from,
            to: move.to,
            fenBefore: fen,
            fenAfter: nextFen,
            mover: botColor,
          },
        ])

        if (chess.isGameOver()) {
          const endOutcome = chess.isCheckmate() ? 'loss' : 'draw'
          playSound(endOutcome === 'loss' ? 'wrong' : 'move')
          setOutcome(endOutcome)
          setStatus('ended')
          void recordActivity()
          return
        }

        setStatus('playing')

        // Evaluate the new position for the user's upcoming turn (for EvalBar + slip baseline)
        const term = terminalEval(nextFen)
        if (term) {
          prevUserEvalRef.current = term
          setBarEval({ score: term.score, sideToMove: userColor })
        } else {
          const userEval = await engine.evaluate(
            { startFen: START_FEN, moves: nextHistory, fen: nextFen },
            { depth: 8 },
          )
          if (!mountedRef.current) return
          prevUserEvalRef.current = userEval
          setBarEval({ score: userEval.score, sideToMove: userColor })
        }
      } catch {
        if (mountedRef.current) setStatus('playing')
      }
    },
    [botColor, diagnosis, mode, scout, userColor],
  )

  // If the user chose Black, trigger the bot's very first move on mount.
  const startedRef = useRef(false)
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    if (userColor === 'black') {
      queueMicrotask(() => void executeBotTurn(START_FEN, []))
    } else {
      // Seed initial eval baseline asynchronously
      void getSharedEngine().then(async (engine) => {
        const ev = await engine.evaluate(
          { startFen: START_FEN, moves: [], fen: START_FEN },
          { depth: 8 },
        )
        if (mountedRef.current) prevUserEvalRef.current = ev
      })
    }
  }, [executeBotTurn, userColor])

  function tryUserMove(from: string, to: string): boolean {
    if (!isUserTurn) return false
    const chess = new Chess(currentFen)
    let move
    try {
      move = chess.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }

    const fenBefore = currentFen
    const fenAfter = chess.fen()
    const nextHistory = [...moves.map((m) => m.uci), move.lan]

    setSelected(null)
    playMoveSan(move.san)
    setMoves((prev) => [
      ...prev,
      {
        uci: move.lan,
        san: move.san,
        from: move.from,
        to: move.to,
        fenBefore,
        fenAfter,
        mover: userColor,
      },
    ])

    if (chess.isGameOver()) {
      const endOutcome = chess.isCheckmate() ? 'win' : 'draw'
      playSound('correct')
      setOutcome(endOutcome)
      setStatus('ended')
      void recordActivity()
      return true
    }

    setStatus('thinking')

    void (async () => {
      try {
        const engine = await getSharedEngine()
        const candidates = await engine.evaluateMultiPv(
          { startFen: START_FEN, moves: nextHistory, fen: fenAfter },
          { depth: 9, multiPv: 5 },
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
          evalBefore: prevUserEvalRef.current,
          evalAfter: topBotEval,
          diagnosis,
        })

        if (slip) {
          if (coachMode) {
            playSound('wrong')
            pendingBotReplyRef.current = { fen: fenAfter, uciHistory: nextHistory, candidates }
            setPendingSlip(slip)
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
    setMoves((prev) => prev.slice(0, -1))
    setPendingSlip(null)
    pendingBotReplyRef.current = null
    if (prevUserEvalRef.current) {
      setBarEval({ score: prevUserEvalRef.current.score, sideToMove: userColor })
    }
    setStatus('playing')
  }

  function handleIgnoreSlip() {
    if (pendingSlip) setSlipsLog((prev) => [...prev, pendingSlip])
    setPendingSlip(null)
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
    return new Chess(currentFen).moves({ square: selected, verbose: true }).map((m) => m.to)
  }, [currentFen, selected, isUserTurn])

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
  if (pendingSlip?.threat) {
    squareStyles[pendingSlip.threat.to] = DANGER_STYLE
  }
  if (selected && isUserTurn) {
    squareStyles[selected] = SELECTED_STYLE
    for (const sq of targets) squareStyles[sq] = TARGET_STYLE
  }

  const arrows = pendingSlip?.threat
    ? [
        {
          startSquare: pendingSlip.threat.from,
          endSquare: pendingSlip.threat.to,
          color: 'rgba(244, 63, 94, 0.92)',
        },
      ]
    : []

  const betterHintDetails = useMemo(() => {
    if (!pendingSlip?.bestUci || moves.length === 0) return null
    const fenBefore = moves[moves.length - 1]!.fenBefore
    return describeMove(fenBefore, pendingSlip.bestUci)
  }, [pendingSlip, moves])

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* Left: EvalBar + Board */}
      <div className="flex w-full max-w-[600px] items-stretch gap-2.5 self-center lg:self-start">
        <EvalBar score={barEval.score} sideToMove={barEval.sideToMove} orientation={userColor} />
        <div className="club-board-frame flex-1">
          <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
            <Chessboard
              options={{
                id: 'sparring-arena-board',
                position: currentFen,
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

      {/* Right: Live Coach & Bot Telemetry Feed */}
      <aside className="flex min-w-0 flex-1 flex-col gap-3.5 text-sm">
        {/* Turn status banner */}
        {status !== 'ended' && status !== 'paused-slip' && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/95 px-4 py-3">
            <span className="font-semibold text-slate-100">
              {status === 'thinking'
                ? `⏳ ${t('sparring.thinking')}`
                : `⚡ ${t('sparring.yourTurn')}`}
            </span>
            {moves.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  setOutcome('ended')
                  setStatus('ended')
                  void recordActivity()
                }}
                className="text-xs font-medium text-slate-400 hover:text-rose-300"
              >
                {t('sparring.resign')}
              </button>
            )}
          </div>
        )}

        {/* COACH INTERVENTION CARD (When Coach Mode catches a classic slip!) */}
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
            {betterHintDetails && (
              <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-200">
                💡{' '}
                {t('sparring.coachAlert.betterHint', { move: formatMoveBadge(betterHintDetails) })}
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleTakebackSlip}
                className="min-h-10 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
              >
                {t('sparring.coachAlert.takeback')}
              </button>
              <button
                type="button"
                onClick={handleIgnoreSlip}
                className="min-h-10 rounded-xl border border-rose-500/50 bg-rose-950/50 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/50"
              >
                {t('sparring.coachAlert.ignore')}
              </button>
            </div>
          </div>
        )}

        {/* POST-GAME AUTOPSY CARD */}
        {status === 'ended' && outcome && (
          <div className="flex flex-col gap-3.5 rounded-2xl border border-fuchsia-500/50 bg-slate-900/95 p-5 shadow-lg shadow-black/30">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-white">{t(`sparring.over.${outcome}`)}</h3>
              <button
                type="button"
                onClick={onNewGame}
                className="min-h-9 rounded-xl bg-fuchsia-600 px-4 text-xs font-semibold text-white hover:bg-fuchsia-500"
              >
                ↻ {t('sparring.newGame')}
              </button>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
              <p className="font-mono text-xs font-bold tracking-wider text-fuchsia-300 uppercase">
                🩺 {t('sparring.autopsy.title')}
              </p>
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

        {/* Move list */}
        {moves.length > 0 && (
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 font-mono text-xs text-slate-300">
            {moves.map((m, idx) => (
              <span
                key={idx}
                className={`rounded px-1.5 py-0.5 ${
                  m.mover === userColor
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : 'bg-fuchsia-500/15 text-fuchsia-200'
                }`}
              >
                {idx % 2 === 0 ? `${idx / 2 + 1}. ` : ''}
                {m.san}
              </span>
            ))}
          </div>
        )}
      </aside>
    </div>
  )
}
