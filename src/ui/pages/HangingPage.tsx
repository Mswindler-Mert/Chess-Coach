import { Chess, type Square } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { describeMove } from '../../core/analysis/explainMove'
import { cheapestCapturer, type ThreatCapture } from '../../core/analysis/hanging'
import type { Motif } from '../../core/analysis/motifs'
import { normalizeUsername } from '../../core/api/username'
import type { Color } from '../../core/games/model'
import {
  checkSafeMove,
  checkThreatAnswer,
  type BlunderCheckDrill,
  type SafeMoveResult,
} from '../../core/training/blunderCheck'
import {
  buildReflexOptions,
  pickReflexDeck,
  REFLEX_SECONDS,
  scoreReflexAnswer,
  type ReflexMoveChoice,
  type ReflexQuestion,
  type ReflexScoreState,
} from '../../core/training/blunderHunter'
import {
  intervalDays,
  planPuzzles,
  recordAttempt,
  type PuzzleProgress,
} from '../../core/training/leitner'
import {
  checkSquares,
  type HangingDrill,
  type SquareCheck,
} from '../../core/training/hangingDrills'
import { isAbortError } from '../../core/util/chunked'
import { recordActivity } from '../../db/daily'
import {
  getReflexBest,
  loadBlunderChecks,
  loadHangingDrills,
  loadReflexQuestions,
  saveReflexBest,
} from '../../db/hanging'
import { listPuzzleProgress, savePuzzleProgress } from '../../db/puzzles'
import { formatNumber, t } from '../../i18n'
import { MotifChips } from '../analysis'
import { formatDate } from '../format'
import {
  formatEnemyReply,
  formatMoveAction,
  formatMoveBadge,
  formatPlayedSentence,
  formatThreatSentence,
} from '../moveText'
import { routeHref } from '../router'
import { playMoveSan, playSound } from '../sound'
import { useBoardColors } from '../theme'

const ring = (color: string): CSSProperties => ({ boxShadow: `inset 0 0 0 4px ${color}` })
const LAST_MOVE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.35)' }
const SELECTED = ring('rgba(250, 204, 21, 0.95)')
const FOUND = ring('rgba(16, 185, 129, 0.95)')
const MISSED = ring('rgba(244, 63, 94, 0.95)')
const WRONG = ring('rgba(251, 146, 60, 0.95)')
const ARROW_THREAT = 'rgba(244, 63, 94, 0.9)'
const ARROW_GOOD = 'rgba(16, 185, 129, 0.9)'
const ARROW_OPT_A = 'rgba(56, 189, 248, 0.9)'
const ARROW_OPT_B = 'rgba(245, 158, 11, 0.9)'
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
}
const REFLEX_DURATION_MS = REFLEX_SECONDS * 1000

type HangingMode = 'drills' | 'reflex' | 'check'

export function HangingPage({
  username: rawUsername,
  initialMode = 'drills',
}: {
  username: string
  initialMode?: HangingMode
}) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return <HangingWorkspace username={username} initialMode={initialMode} />
}

function HangingWorkspace({
  username,
  initialMode,
}: {
  username: string
  initialMode: HangingMode
}) {
  const [mode, setMode] = useState<HangingMode>(initialMode)

  const back = (
    <a
      href={routeHref({ name: 'games', username })}
      className="self-start text-sm text-emerald-400 hover:underline"
    >
      ← {t('nav.backToGames')}
    </a>
  )

  return (
    <div className="flex flex-col gap-4">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {mode === 'reflex'
            ? t('reflex.title')
            : mode === 'check'
              ? t('check.title')
              : t('hanging.title')}
        </h1>
        <div className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
          <button
            type="button"
            aria-pressed={mode === 'drills'}
            onClick={() => setMode('drills')}
            className={`min-h-9 rounded-lg px-3.5 text-sm font-medium transition-colors ${
              mode === 'drills' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            🎯 {t('hanging.tab.drills')}
          </button>
          <button
            type="button"
            aria-pressed={mode === 'reflex'}
            onClick={() => setMode('reflex')}
            className={`min-h-9 rounded-lg px-3.5 text-sm font-medium transition-colors ${
              mode === 'reflex' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            ⚡ {t('hanging.tab.reflex')}
          </button>
          <button
            type="button"
            aria-pressed={mode === 'check'}
            onClick={() => setMode('check')}
            className={`min-h-9 rounded-lg px-3.5 text-sm font-medium transition-colors ${
              mode === 'check' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            🛡️ {t('hanging.tab.check')}
          </button>
        </div>
      </div>

      {mode === 'drills' ? (
        <HangingTrainer username={username} />
      ) : mode === 'reflex' ? (
        <BlunderHunterMode username={username} />
      ) : (
        <BlunderCheckMode username={username} />
      )}
    </div>
  )
}

function HangingTrainer({ username }: { username: string }) {
  const [now] = useState(() => Date.now())
  const [drills, setDrills] = useState<HangingDrill[] | null>(null)
  const [progress, setProgress] = useState<Map<string, PuzzleProgress> | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [session, setSession] = useState({ correct: 0, total: 0 })

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      loadHangingDrills(username, now, { signal: controller.signal }),
      listPuzzleProgress(username),
    ])
      .then(([list, saved]) => {
        if (controller.signal.aborted) return
        setDrills(list)
        setProgress(saved)
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) throw error
      })
    return () => controller.abort()
  }, [username, now])

  const plan = useMemo(
    () => (drills && progress ? planPuzzles(drills, progress, now) : null),
    [drills, progress, now],
  )
  const current = (currentId && drills?.find((d) => d.id === currentId)) || plan?.queue[0] || null

  function onAnswered(drill: HangingDrill, correct: boolean) {
    playSound(correct ? 'correct' : 'wrong')
    void recordActivity()
    setCurrentId(drill.id)
    setSession((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }))
    const next = recordAttempt(
      progress?.get(drill.id),
      { puzzleId: drill.id, username },
      correct,
      Date.now(),
    )
    setProgress((map) => new Map(map).set(drill.id, next))
    void savePuzzleProgress(next)
  }

  if (!drills || !plan) {
    return <p className="text-slate-400">{t('hanging.loading')}</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-slate-400">
          {t('puzzles.queue', { due: plan.due, fresh: plan.fresh })}
          {session.total > 0 && ` · ${t('puzzles.session', session)}`}
        </p>
        <p className="text-sm text-slate-400">{t('hanging.intro')}</p>
      </header>

      {current ? (
        <Drill
          key={current.id}
          drill={current}
          username={username}
          box={currentId === current.id ? progress?.get(current.id)?.box : undefined}
          onAnswered={onAnswered}
          onNext={() => setCurrentId(null)}
        />
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-300">
          <p>
            {drills.length === 0
              ? t('hanging.empty')
              : t('puzzles.empty.done', { waiting: plan.waiting })}
          </p>
          <a
            href={routeHref({ name: 'games', username })}
            className="self-start text-emerald-400 hover:underline"
          >
            {t('puzzles.goToGames')}
          </a>
        </div>
      )}
    </div>
  )
}

function BlunderHunterMode({ username }: { username: string }) {
  const boardColors = useBoardColors()
  const [now] = useState(() => Date.now())
  const [deck, setDeck] = useState<ReflexQuestion[] | null>(null)
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [options, setOptions] = useState<[ReflexMoveChoice, ReflexMoveChoice] | null>(null)
  const [remainingMs, setRemainingMs] = useState(REFLEX_DURATION_MS)
  const [outcome, setOutcome] = useState<{
    pickedIndex: number | null
    correct: boolean
    timedOut: boolean
    pointsEarned: number
  } | null>(null)
  const [stats, setStats] = useState<ReflexScoreState>({
    score: 0,
    streak: 0,
    bestScore: 0,
    bestStreak: 0,
    answered: 0,
    correctCount: 0,
  })
  const deadlineRef = useRef<number>(0)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      loadReflexQuestions(username, now, { signal: controller.signal }),
      getReflexBest(username),
    ])
      .then(([questions, saved]) => {
        if (controller.signal.aborted) return
        const shuffled = pickReflexDeck(questions)
        setDeck(shuffled)
        setStats((s) => ({
          ...s,
          bestScore: saved.bestScore,
          bestStreak: saved.bestStreak,
        }))
        if (shuffled[0]) setOptions(buildReflexOptions(shuffled[0]))
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) throw error
      })
    return () => controller.abort()
  }, [username, now])

  const current = deck && deck.length > 0 ? deck[index % deck.length]! : null

  const submitAnswer = useCallback(
    (pickedIndex: number | null, timedOut: boolean, msLeft: number) => {
      if (!current || !options || outcome) return
      const picked = pickedIndex !== null ? options[pickedIndex] : null
      const correct = !timedOut && Boolean(picked?.isSafe)
      const res = scoreReflexAnswer(stats, correct, msLeft)
      setStats(res.next)
      setOutcome({
        pickedIndex,
        correct,
        timedOut,
        pointsEarned: res.pointsEarned,
      })
      if (correct) {
        playMoveSan(current.safeMove.san)
        playSound('correct')
      } else {
        playSound('wrong')
      }
      void recordActivity()
      if (res.next.bestScore > stats.bestScore || res.next.bestStreak > stats.bestStreak) {
        void saveReflexBest(username, {
          bestScore: res.next.bestScore,
          bestStreak: res.next.bestStreak,
        })
      }
    },
    [current, options, outcome, stats, username],
  )

  useEffect(() => {
    if (!started || !current || outcome) return
    deadlineRef.current = Date.now() + REFLEX_DURATION_MS
    const id = window.setInterval(() => {
      const left = Math.max(0, deadlineRef.current - Date.now())
      setRemainingMs(left)
      if (left <= 0) {
        window.clearInterval(id)
        submitAnswer(null, true, 0)
      }
    }, 50)
    return () => window.clearInterval(id)
  }, [started, current, outcome, submitAnswer])

  const startOrNextRound = useCallback(
    (resetSession = false) => {
      if (!deck || deck.length === 0) return
      const nextList = resetSession ? pickReflexDeck(deck) : deck
      if (resetSession) setDeck(nextList)
      const nextIdx = resetSession ? 0 : index + 1
      const nextQ = nextList[nextIdx % nextList.length]!
      if (resetSession) {
        setStats((s) => ({
          ...s,
          score: 0,
          streak: 0,
          answered: 0,
          correctCount: 0,
        }))
      }
      setIndex(nextIdx)
      setOptions(buildReflexOptions(nextQ))
      setOutcome(null)
      setRemainingMs(REFLEX_DURATION_MS)
      setStarted(true)
    },
    [deck, index],
  )

  useEffect(() => {
    if (!started) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.altKey || e.ctrlKey || e.metaKey) return
      if (!outcome) {
        if (e.key === '1') {
          e.preventDefault()
          submitAnswer(0, false, remainingMs)
        } else if (e.key === '2') {
          e.preventDefault()
          submitAnswer(1, false, remainingMs)
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        startOrNextRound(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [started, outcome, remainingMs, submitAnswer, startOrNextRound])

  const optDetails = useMemo(() => {
    if (!current || !options) return null
    return [
      describeMove(current.fen, options[0].uci),
      describeMove(current.fen, options[1].uci),
    ] as const
  }, [current, options])

  const badAfterReason = useMemo(() => {
    if (!current) return null
    const badMove = describeMove(current.fen, current.badMove.uci)
    if (!badMove) return null
    const enemy: Color = current.color === 'white' ? 'black' : 'white'
    const cap = cheapestCapturer(badMove.fenAfter, badMove.to, enemy)
    return cap ? formatThreatSentence(cap, 'own') : null
  }, [current])

  if (!deck) {
    return <p className="text-slate-400">{t('hanging.loading')}</p>
  }

  if (deck.length === 0 || !current || !options) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-300">
        <p>{t('reflex.empty')}</p>
        <a
          href={routeHref({ name: 'games', username })}
          className="self-start text-emerald-400 hover:underline"
        >
          {t('puzzles.goToGames')}
        </a>
      </div>
    )
  }

  const secondsLeft = remainingMs / 1000
  const timerPct = Math.max(0, Math.min(100, (remainingMs / REFLEX_DURATION_MS) * 100))
  const timerBarColor =
    secondsLeft <= 3 ? 'bg-rose-500' : secondsLeft <= 5.5 ? 'bg-amber-400' : 'bg-emerald-500'

  const arrows = !started
    ? []
    : outcome
      ? [
          {
            startSquare: current.safeMove.uci.slice(0, 2),
            endSquare: current.safeMove.uci.slice(2, 4),
            color: ARROW_GOOD,
          },
          {
            startSquare: current.badMove.uci.slice(0, 2),
            endSquare: current.badMove.uci.slice(2, 4),
            color: ARROW_THREAT,
          },
        ]
      : [
          {
            startSquare: options[0].uci.slice(0, 2),
            endSquare: options[0].uci.slice(2, 4),
            color: ARROW_OPT_A,
          },
          {
            startSquare: options[1].uci.slice(0, 2),
            endSquare: options[1].uci.slice(2, 4),
            color: ARROW_OPT_B,
          },
        ]

  const squareStyles: Record<string, CSSProperties> = {}
  if (outcome && outcome.pickedIndex !== null) {
    const picked = options[outcome.pickedIndex]!
    const color = outcome.correct ? FOUND : MISSED
    squareStyles[picked.uci.slice(0, 2)] = color
    squareStyles[picked.uci.slice(2, 4)] = color
  }

  function handleBoardSquareClick(square: string) {
    if (!started || outcome || !options) return
    const matches = options
      .map((o, idx) => ({ o, idx }))
      .filter(({ o }) => o.uci.slice(2, 4) === square)
    if (matches.length === 1) {
      submitAnswer(matches[0]!.idx, false, remainingMs)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-400">{t('reflex.intro')}</p>

      {/* Score & streak HUD */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('reflex.score')}
          </p>
          <p className="font-mono text-xl font-bold text-emerald-300 tabular-nums">{stats.score}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('reflex.streak')}
          </p>
          <p className="font-mono text-xl font-bold text-amber-300 tabular-nums">
            {stats.streak > 0 ? `🔥 ${stats.streak}` : '0'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('reflex.bestScore')}
          </p>
          <p className="font-mono text-xl font-bold text-slate-100 tabular-nums">
            {stats.bestScore}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('reflex.bestStreak')}
          </p>
          <p className="font-mono text-xl font-bold text-slate-100 tabular-nums">
            {stats.bestStreak}
          </p>
        </div>
      </div>

      {!started ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-rose-500/40 bg-slate-900/95 p-5">
          <p className="text-base font-semibold text-white">{t('reflex.readyTitle')}</p>
          <p className="text-sm text-slate-300">
            {t('reflex.readyBody', { count: deck.length, seconds: REFLEX_SECONDS })}
          </p>
          <button
            type="button"
            onClick={() => startOrNextRound(true)}
            className="min-h-11 rounded-xl bg-rose-600 px-5 text-sm font-bold text-white transition-colors hover:bg-rose-500"
          >
            ⚡ {t('reflex.start')}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="flex w-full max-w-[560px] flex-col gap-2.5 self-center lg:self-start">
            {/* 10s countdown bar */}
            <div className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-3">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-300">{t('reflex.timerLabel')}</span>
                <span
                  className={`font-mono text-base font-bold tabular-nums ${
                    secondsLeft <= 3 ? 'animate-pulse text-rose-400' : 'text-slate-100'
                  }`}
                >
                  {formatNumber(secondsLeft, 1)}s
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ${timerBarColor}`}
                  style={{ width: `${timerPct}%` }}
                />
              </div>
            </div>

            <div className="club-board-frame w-full">
              <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
                <Chessboard
                  options={{
                    id: 'reflex-board',
                    position: current.fen,
                    boardOrientation: current.color,
                    allowDragging: false,
                    allowDrawingArrows: false,
                    onSquareClick: ({ square }) => handleBoardSquareClick(square),
                    arrows,
                    squareStyles,
                    ...boardColors,
                  }}
                />
              </div>
            </div>
          </div>

          <aside className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
            <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs font-semibold text-slate-100">
                  <span
                    aria-hidden="true"
                    className={`inline-block size-2.5 rounded-sm border border-slate-400 ${
                      current.color === 'white' ? 'bg-slate-100' : 'bg-slate-950'
                    }`}
                  />
                  {t('coach.youAre', { color: t(`color.${current.color}`) })}
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {t('reflex.moveNum', { move: Math.ceil(current.ply / 2) })} ·{' '}
                  {formatDate(current.endTime)}
                </span>
              </div>
              <p className="text-base font-bold text-white">{t('reflex.prompt')}</p>
              <p className="text-xs text-slate-400">{t('reflex.shortcutHint')}</p>
            </div>

            {/* 2 candidate move cards */}
            <div className="flex flex-col gap-2.5">
              {options.map((opt, idx) => {
                const details = optDetails?.[idx] ?? null
                const isOptA = idx === 0
                const pickedThis = outcome?.pickedIndex === idx
                let cardClass = isOptA
                  ? 'border-sky-500/50 bg-sky-950/30 hover:border-sky-400 hover:bg-sky-950/50'
                  : 'border-amber-500/50 bg-amber-950/30 hover:border-amber-400 hover:bg-amber-950/50'
                if (outcome) {
                  if (opt.isSafe) {
                    cardClass = 'border-emerald-500 bg-emerald-950/45 text-emerald-100'
                  } else if (pickedThis) {
                    cardClass = 'border-rose-500 bg-rose-950/45 text-rose-100'
                  } else {
                    cardClass = 'border-slate-800 bg-slate-900/50 text-slate-400 opacity-75'
                  }
                }
                return (
                  <button
                    key={`${current.id}:${opt.uci}`}
                    type="button"
                    disabled={outcome !== null}
                    onClick={() => submitAnswer(idx, false, remainingMs)}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors disabled:cursor-default ${cardClass}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-lg font-mono text-sm font-extrabold ${
                          outcome
                            ? opt.isSafe
                              ? 'bg-emerald-500 text-slate-950'
                              : pickedThis
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-800 text-slate-400'
                            : isOptA
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-base font-bold text-white">
                          {details ? formatMoveBadge(details) : opt.san}{' '}
                          <span className="font-mono text-xs font-normal text-slate-400">
                            ({opt.san})
                          </span>
                        </p>
                        {details && (
                          <p className="truncate text-xs text-slate-300">
                            {formatMoveAction(details)}
                          </p>
                        )}
                      </div>
                    </div>
                    {outcome && (
                      <span className="shrink-0 text-xs font-bold">
                        {opt.isSafe ? `✓ ${t('reflex.safeTag')}` : `✕ ${t('reflex.blunderTag')}`}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {outcome && (
              <div
                role="status"
                className={`flex flex-col gap-2 rounded-xl border p-3.5 ${
                  outcome.correct
                    ? 'border-emerald-600/70 bg-emerald-950/35'
                    : 'border-rose-700/70 bg-rose-950/35'
                }`}
              >
                <p
                  className={`text-base font-bold ${
                    outcome.correct ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {outcome.timedOut
                    ? `⏱ ${t('reflex.timeout')}`
                    : outcome.correct
                      ? `✓ ${t('reflex.correct', { points: outcome.pointsEarned })}`
                      : `✕ ${t('reflex.wrong')}`}
                </p>
                {badAfterReason && <p className="text-slate-200">{badAfterReason}</p>}
                {current.motifs.length > 0 && <MotifChips motifs={current.motifs as Motif[]} />}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {outcome && (
                <button
                  type="button"
                  onClick={() => startOrNextRound(false)}
                  className="min-h-11 rounded-xl bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
                >
                  {t('reflex.next')} →
                </button>
              )}
              <a
                href={routeHref({ name: 'game', username, id: current.gameId, ply: current.ply })}
                className="grid min-h-11 place-items-center rounded-xl border border-slate-700 px-4 text-slate-200 hover:border-slate-500"
              >
                {t('puzzles.viewGame')}
              </a>
              <button
                type="button"
                onClick={() => startOrNextRound(true)}
                className="min-h-11 rounded-xl border border-slate-700 px-4 text-slate-300 hover:border-slate-500"
              >
                ↺ {t('reflex.reset')}
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}

function pieceName(fen: string, square: string): string {
  const piece = new Chess(fen).get(square as Square)
  return piece ? t(`piece.${piece.type}` as Parameters<typeof t>[0]) : ''
}

function Drill({
  drill,
  username,
  box,
  onAnswered,
  onNext,
}: {
  drill: HangingDrill
  username: string
  box: number | undefined
  onAnswered: (drill: HangingDrill, correct: boolean) => void
  onNext: () => void
}) {
  const boardColors = useBoardColors()
  const [selected, setSelected] = useState<string[]>([])
  const [result, setResult] = useState<SquareCheck | null>(null)
  const [viewMode, setViewMode] = useState<'threat' | 'better'>('threat')

  const enemy: Color = drill.color === 'white' ? 'black' : 'white'
  const playedMove = useMemo(
    () => describeMove(drill.fenBefore, drill.playedUci),
    [drill.fenBefore, drill.playedUci],
  )
  const bestMove = useMemo(
    () => (drill.bestUci ? describeMove(drill.fenBefore, drill.bestUci) : null),
    [drill.fenBefore, drill.bestUci],
  )
  const threats = useMemo(() => {
    const attacker: Color = drill.kind === 'own' ? enemy : drill.color
    return drill.answer
      .map((sq) => cheapestCapturer(drill.fen, sq, attacker))
      .filter((item): item is ThreatCapture => item !== null)
  }, [drill.answer, drill.color, drill.fen, drill.kind, enemy])

  function toggle(square: string, hasPiece: boolean) {
    if (result || !hasPiece) return
    setSelected((list) =>
      list.includes(square) ? list.filter((s) => s !== square) : [...list, square],
    )
  }

  function check(picks: string[]) {
    const outcome = checkSquares(picks, drill.answer)
    setResult(outcome)
    onAnswered(drill, outcome.correct)
  }

  const showingBetter = result !== null && viewMode === 'better' && bestMove !== null
  const boardFen = showingBetter ? drill.fenBefore : drill.fen

  const squareStyles: Record<string, CSSProperties> = {}
  if (!showingBetter) {
    // Highlight the move the user just played in "own" drills so they immediately see what happened.
    if (drill.kind === 'own' && playedMove) {
      squareStyles[playedMove.from] = LAST_MOVE
      squareStyles[playedMove.to] = LAST_MOVE
    }
    if (result) {
      for (const s of result.found) squareStyles[s] = { ...squareStyles[s], ...FOUND }
      for (const s of result.missed) squareStyles[s] = { ...squareStyles[s], ...MISSED }
      for (const s of result.wrong) squareStyles[s] = { ...squareStyles[s], ...WRONG }
    } else {
      for (const s of selected) squareStyles[s] = { ...squareStyles[s], ...SELECTED }
    }
  }

  const arrows = showingBetter
    ? [
        {
          startSquare: bestMove.from,
          endSquare: bestMove.to,
          color: ARROW_GOOD,
        },
        ...(playedMove
          ? [{ startSquare: playedMove.from, endSquare: playedMove.to, color: ARROW_THREAT }]
          : []),
      ]
    : result
      ? threats.map((th) => ({
          startSquare: th.from,
          endSquare: th.to,
          color: drill.kind === 'own' ? ARROW_THREAT : ARROW_GOOD,
        }))
      : []

  const moveNumber = Math.ceil(drill.ply / 2)
  const answerText = drill.answer
    .map((s) => t('hanging.square', { square: s, piece: pieceName(drill.fen, s) }))
    .join(', ')

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-[560px] flex-col gap-2.5 self-center lg:self-start">
        <div className="club-board-frame w-full">
          <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
            <Chessboard
              options={{
                id: 'hanging-board',
                position: boardFen,
                boardOrientation: drill.color,
                allowDragging: false,
                allowDrawingArrows: false,
                onSquareClick: ({ piece, square }) => toggle(square, piece !== null),
                arrows,
                squareStyles,
                ...boardColors,
              }}
            />
          </div>
        </div>

        {result && bestMove && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-2">
            <button
              type="button"
              aria-pressed={viewMode === 'threat'}
              onClick={() => setViewMode('threat')}
              className={`min-h-9 rounded-lg px-3 text-sm font-medium transition-colors ${
                viewMode === 'threat'
                  ? 'bg-rose-600/25 text-rose-200 ring-1 ring-rose-500/70'
                  : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
              }`}
            >
              🎯 {t('coach.showHanging')}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'better'}
              onClick={() => setViewMode('better')}
              className={`min-h-9 rounded-lg px-3 text-sm font-medium transition-colors ${
                viewMode === 'better'
                  ? 'bg-emerald-600/25 text-emerald-200 ring-1 ring-emerald-500/70'
                  : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
              }`}
            >
              ✓ {t('coach.showBetter')}
            </button>
          </div>
        )}
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
        <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs font-semibold text-slate-100">
              <span
                aria-hidden="true"
                className={`inline-block size-2.5 rounded-sm border border-slate-400 ${
                  drill.color === 'white' ? 'bg-slate-100' : 'bg-slate-950'
                }`}
              />
              {t('coach.youAre', { color: t(`color.${drill.color}`) })}
            </span>
            <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2.5 py-0.5 text-xs text-slate-300">
              {drill.kind === 'own'
                ? t('coach.turnEnemy', { color: t(`color.${enemy}`) })
                : t('coach.turnYours', { color: t(`color.${drill.color}`) })}
            </span>
          </div>

          {drill.kind === 'own' ? (
            <>
              <p className="text-base font-semibold text-white">
                {playedMove
                  ? `${moveNumber}. ${formatPlayedSentence(playedMove)}`
                  : t('hanging.prompt.own', {
                      move: `${moveNumber}${drill.color === 'white' ? '.' : '…'} ${drill.playedSan}`,
                    })}
              </p>
              <p className="text-slate-200">
                {t('hanging.prompt.own', {
                  move: `${moveNumber}${drill.color === 'white' ? '.' : '…'} ${drill.playedSan}`,
                }).split('. ')[1] ?? t('hanging.how')}
              </p>
            </>
          ) : (
            <p className="text-base font-semibold text-white">{t('hanging.prompt.free')}</p>
          )}
          <p className="text-slate-400">{t('hanging.how')}</p>
          <p className="text-xs text-slate-500">{formatDate(drill.endTime)}</p>
        </div>

        {result && (
          <div role="status" className="flex flex-col gap-2.5">
            <div
              className={`flex flex-col gap-2 rounded-xl border p-3.5 ${
                result.correct
                  ? 'border-emerald-700 bg-emerald-950/40'
                  : 'border-rose-800 bg-rose-950/30'
              }`}
            >
              <p
                className={`text-base font-semibold ${result.correct ? 'text-emerald-300' : 'text-rose-300'}`}
              >
                {result.correct ? t('hanging.correct') : t('hanging.wrong')}
              </p>
              {threats.length > 0 ? (
                <ul className="flex flex-col gap-1 text-slate-200">
                  {threats.map((th) => (
                    <li key={th.to}>{formatThreatSentence(th, drill.kind)}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-300">
                  {t(drill.kind === 'own' ? 'hanging.answer.own' : 'hanging.answer.free', {
                    pieces: answerText,
                  })}
                </p>
              )}
              {bestMove && (
                <p className="border-t border-slate-800/80 pt-2 font-medium text-emerald-300">
                  ✓ {t('coach.betterSuggestion', { action: formatMoveAction(bestMove) })}
                </p>
              )}
              {!result.correct && <p className="text-xs text-slate-400">{t('hanging.legend')}</p>}
            </div>

            <div className="flex flex-col gap-1 rounded-xl border border-amber-700/50 bg-amber-950/20 p-3.5">
              <p className="text-xs font-semibold tracking-wide text-amber-300 uppercase">
                💡 {t('coach.howToThink')}
              </p>
              <p className="text-slate-200">
                {t(
                  drill.kind === 'own' ? 'coach.tip.hanging-piece' : 'coach.tip.missed-free-piece',
                )}
              </p>
            </div>

            {box !== undefined && (
              <p className="text-xs text-slate-500">
                {t('puzzles.nextDue', { days: intervalDays(box) })}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {!result && (
            <>
              <button
                type="button"
                disabled={selected.length === 0}
                onClick={() => check(selected)}
                className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                {t('hanging.check')}
              </button>
              <button
                type="button"
                onClick={() => check([])}
                className="min-h-11 rounded-lg border border-slate-600 px-4 font-medium hover:border-slate-400"
              >
                {t('puzzles.reveal')}
              </button>
            </>
          )}
          {result && (
            <>
              <button
                type="button"
                onClick={onNext}
                className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
              >
                {t('puzzles.next')}
              </button>
              <a
                href={routeHref({ name: 'game', username, id: drill.gameId, ply: drill.ply })}
                className="grid min-h-11 place-items-center rounded-lg border border-slate-700 px-4 text-slate-200 hover:border-slate-500"
              >
                {t('puzzles.viewGame')}
              </a>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}

function BlunderCheckMode({ username }: { username: string }) {
  const [now] = useState(() => Date.now())
  const [drills, setDrills] = useState<BlunderCheckDrill[] | null>(null)
  const [progress, setProgress] = useState<Map<string, PuzzleProgress> | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [session, setSession] = useState({ correct: 0, total: 0 })

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      loadBlunderChecks(username, now, { signal: controller.signal }),
      listPuzzleProgress(username),
    ])
      .then(([list, saved]) => {
        if (controller.signal.aborted) return
        setDrills(list)
        setProgress(saved)
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) throw error
      })
    return () => controller.abort()
  }, [username, now])

  const plan = useMemo(
    () => (drills && progress ? planPuzzles(drills, progress, now) : null),
    [drills, progress, now],
  )
  const current = (currentId && drills?.find((d) => d.id === currentId)) || plan?.queue[0] || null

  function onCompleted(drill: BlunderCheckDrill, correct: boolean) {
    playSound(correct ? 'correct' : 'wrong')
    void recordActivity()
    setCurrentId(drill.id)
    setSession((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }))
    const next = recordAttempt(
      progress?.get(drill.id),
      { puzzleId: drill.id, username },
      correct,
      Date.now(),
    )
    setProgress((map) => new Map(map).set(drill.id, next))
    void savePuzzleProgress(next)
  }

  if (!drills || !plan) {
    return <p className="text-slate-400">{t('hanging.loading')}</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-slate-400">
          {t('puzzles.queue', { due: plan.due, fresh: plan.fresh })}
          {session.total > 0 && ` · ${t('puzzles.session', session)}`}
        </p>
        <p className="text-sm text-slate-400">{t('check.intro')}</p>
      </header>

      {current ? (
        <BlunderCheckCard
          key={current.id}
          drill={current}
          username={username}
          box={currentId === current.id ? progress?.get(current.id)?.box : undefined}
          onCompleted={onCompleted}
          onNext={() => setCurrentId(null)}
        />
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-300">
          <p>
            {drills.length === 0
              ? t('check.empty')
              : t('puzzles.empty.done', { waiting: plan.waiting })}
          </p>
          <a
            href={routeHref({ name: 'games', username })}
            className="self-start text-emerald-400 hover:underline"
          >
            {t('puzzles.goToGames')}
          </a>
        </div>
      )}
    </div>
  )
}

function BlunderCheckCard({
  drill,
  username,
  box,
  onCompleted,
  onNext,
}: {
  drill: BlunderCheckDrill
  username: string
  box: number | undefined
  onCompleted: (drill: BlunderCheckDrill, correct: boolean) => void
  onNext: () => void
}) {
  const boardColors = useBoardColors()
  const [step, setStep] = useState<'threat' | 'move' | 'done'>('threat')
  const [selectedThreats, setSelectedThreats] = useState<string[]>([])
  const [threatResult, setThreatResult] = useState<SquareCheck | null>(null)
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null)
  const [moveResult, setMoveResult] = useState<SafeMoveResult | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [showBest, setShowBest] = useState(false)

  const enemy: Color = drill.color === 'white' ? 'black' : 'white'
  const myPrefix = drill.color === 'white' ? 'w' : 'b'

  const oppMove = useMemo(
    () => describeMove(drill.fenBeforeOpp, drill.opponentMove.uci),
    [drill.fenBeforeOpp, drill.opponentMove.uci],
  )
  const bestMove = useMemo(
    () => (drill.bestUci ? describeMove(drill.fen, drill.bestUci) : null),
    [drill.fen, drill.bestUci],
  )
  const threats = useMemo(
    () =>
      drill.threatSquares
        .map((sq) => cheapestCapturer(drill.fen, sq, enemy))
        .filter((item): item is ThreatCapture => item !== null),
    [drill.fen, drill.threatSquares, enemy],
  )
  const afterWrongThreats = useMemo(
    () =>
      moveResult?.status === 'wrong'
        ? moveResult.hangingAfter
            .map((sq) => cheapestCapturer(moveResult.fenAfter, sq, enemy))
            .filter((item): item is ThreatCapture => item !== null)
        : [],
    [moveResult, enemy],
  )
  const legalTargets = useMemo(() => {
    if (!selectedSquare || step !== 'move') return []
    return new Chess(drill.fen).moves({ square: selectedSquare, verbose: true }).map((m) => m.to)
  }, [drill.fen, selectedSquare, step])

  function submitThreats(picks: string[]) {
    if (step !== 'threat') return
    const res = checkThreatAnswer(picks, drill.threatSquares)
    playSound(res.correct ? 'correct' : 'wrong')
    setThreatResult(res)
    setStep('move')
  }

  function trySafeMove(from: string, to: string): boolean {
    if (step !== 'move') return false
    const res = checkSafeMove(drill, `${from}${to}`)
    if (res.status === 'illegal') return false
    playMoveSan(res.san)
    setSelectedSquare(null)
    setMoveResult(res)
    setStep('done')
    onCompleted(drill, Boolean(threatResult?.correct) && res.status === 'correct')
    return true
  }

  function onRevealMove() {
    if (step !== 'move') return
    setSelectedSquare(null)
    setRevealed(true)
    setShowBest(true)
    setStep('done')
    onCompleted(drill, false)
  }

  function onBoardSquareClick(square: string, pieceType: string | undefined) {
    if (step === 'threat') {
      if (!pieceType) return
      setSelectedThreats((list) =>
        list.includes(square) ? list.filter((s) => s !== square) : [...list, square],
      )
      return
    }
    if (step === 'move') {
      if (selectedSquare && legalTargets.includes(square as Square)) {
        trySafeMove(selectedSquare, square)
        return
      }
      setSelectedSquare(pieceType?.startsWith(myPrefix) ? (square as Square) : null)
    }
  }

  const playedResult =
    step === 'done' && !showBest && moveResult && moveResult.status !== 'illegal'
      ? moveResult
      : null
  const boardFen = playedResult ? playedResult.fenAfter : drill.fen

  const squareStyles: Record<string, CSSProperties> = {}
  if (!playedResult) {
    squareStyles[drill.opponentMove.from] = LAST_MOVE
    squareStyles[drill.opponentMove.to] = LAST_MOVE
    if (step === 'threat') {
      for (const s of selectedThreats) squareStyles[s] = { ...squareStyles[s], ...SELECTED }
    } else if (step === 'move') {
      if (threatResult) {
        for (const s of threatResult.found) squareStyles[s] = { ...squareStyles[s], ...FOUND }
        for (const s of threatResult.missed) squareStyles[s] = { ...squareStyles[s], ...MISSED }
        for (const s of threatResult.wrong) squareStyles[s] = { ...squareStyles[s], ...WRONG }
      }
      if (selectedSquare) {
        squareStyles[selectedSquare] = { ...squareStyles[selectedSquare], ...SELECTED }
        for (const sq of legalTargets) squareStyles[sq] = { ...squareStyles[sq], ...TARGET_STYLE }
      }
    }
  } else if (playedResult.status === 'wrong') {
    for (const s of playedResult.hangingAfter) squareStyles[s] = MISSED
  }

  const arrows: { startSquare: string; endSquare: string; color: string }[] = []
  if (step === 'move') {
    for (const th of threats) {
      arrows.push({ startSquare: th.from, endSquare: th.to, color: ARROW_THREAT })
    }
  } else if (step === 'done') {
    if ((showBest || revealed) && bestMove) {
      arrows.push({ startSquare: bestMove.from, endSquare: bestMove.to, color: ARROW_GOOD })
    } else if (moveResult?.status === 'wrong') {
      for (const th of afterWrongThreats) {
        arrows.push({ startSquare: th.from, endSquare: th.to, color: ARROW_THREAT })
      }
    }
  }

  const threatListText = drill.threatSquares
    .map((s) => t('hanging.square', { square: s, piece: pieceName(drill.fen, s) }))
    .join(', ')

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-[560px] flex-col gap-2.5 self-center lg:self-start">
        <div className="club-board-frame w-full">
          <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
            <Chessboard
              options={{
                id: 'blunder-check-board',
                position: boardFen,
                boardOrientation: drill.color,
                allowDragging: step === 'move',
                canDragPiece: ({ piece }) =>
                  step === 'move' && piece.pieceType.startsWith(myPrefix),
                onPieceDrop: ({ sourceSquare, targetSquare }) =>
                  targetSquare ? trySafeMove(sourceSquare, targetSquare) : false,
                onSquareClick: ({ piece, square }) => onBoardSquareClick(square, piece?.pieceType),
                arrows,
                allowDrawingArrows: false,
                squareStyles,
                animationDurationInMs: 150,
                ...boardColors,
              }}
            />
          </div>
        </div>

        {step === 'done' && moveResult?.status === 'wrong' && bestMove && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-2">
            <button
              type="button"
              aria-pressed={!showBest}
              onClick={() => setShowBest(false)}
              className={`min-h-9 rounded-lg px-3 text-sm font-medium transition-colors ${
                !showBest
                  ? 'bg-rose-600/25 text-rose-200 ring-1 ring-rose-500/70'
                  : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
              }`}
            >
              🎯 {t('check.viewYourMove')}
            </button>
            <button
              type="button"
              aria-pressed={showBest}
              onClick={() => setShowBest(true)}
              className={`min-h-9 rounded-lg px-3 text-sm font-medium transition-colors ${
                showBest
                  ? 'bg-emerald-600/25 text-emerald-200 ring-1 ring-emerald-500/70'
                  : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
              }`}
            >
              ✓ {t('coach.showBetter')}
            </button>
          </div>
        )}
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
        <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs font-semibold text-slate-100">
              <span
                aria-hidden="true"
                className={`inline-block size-2.5 rounded-sm border border-slate-400 ${
                  drill.color === 'white' ? 'bg-slate-100' : 'bg-slate-950'
                }`}
              />
              {t('coach.turnYours', { color: t(`color.${drill.color}`) })}
            </span>
            <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-200">
              {t('check.stepBadge', { step: step === 'threat' ? 1 : 2 })}
            </span>
          </div>

          <p className="text-xs text-slate-300">
            {oppMove
              ? formatEnemyReply(oppMove)
              : t('check.oppPlayed', { move: drill.opponentMove.san })}
          </p>

          <p className="text-base font-semibold text-white">
            {step === 'threat' ? t('check.step1.prompt') : t('check.step2.prompt')}
          </p>
          <p className="text-xs text-slate-400">
            {step === 'threat' ? t('check.step1.hint') : t('check.step2.hint')}
          </p>
          <p className="text-xs text-slate-500">{formatDate(drill.endTime)}</p>
        </div>

        {threatResult && (
          <div
            role="status"
            className={`flex flex-col gap-1.5 rounded-xl border p-3.5 ${
              threatResult.correct
                ? 'border-emerald-700 bg-emerald-950/35'
                : 'border-rose-800 bg-rose-950/30'
            }`}
          >
            <p
              className={`font-semibold ${
                threatResult.correct ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {threatResult.correct
                ? `✓ ${t('check.step1.correct')}`
                : `✕ ${t('check.step1.wrong')}`}
            </p>
            <p className="text-slate-200">{t('check.step1.answer', { pieces: threatListText })}</p>
            {!threatResult.correct && (
              <p className="text-xs text-slate-400">{t('hanging.legend')}</p>
            )}
          </div>
        )}

        {step === 'done' && (
          <div
            role="status"
            className={`flex flex-col gap-2 rounded-xl border p-3.5 ${
              moveResult?.status === 'correct'
                ? 'border-emerald-700 bg-emerald-950/40'
                : 'border-rose-800 bg-rose-950/30'
            }`}
          >
            <p
              className={`text-base font-semibold ${
                moveResult?.status === 'correct' ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {revealed
                ? t('puzzles.revealed')
                : moveResult?.status === 'correct'
                  ? moveResult.reason === 'best'
                    ? `✓ ${t('check.step2.correctBest', { move: moveResult.san })}`
                    : `✓ ${t('check.step2.correctSafe', { move: moveResult.san })}`
                  : `✕ ${t('check.step2.wrong', {
                      move: moveResult?.status === 'wrong' ? moveResult.san : '',
                    })}`}
            </p>
            {moveResult?.status === 'wrong' && afterWrongThreats.length > 0 && (
              <ul className="flex flex-col gap-1 text-slate-200">
                {afterWrongThreats.map((th) => (
                  <li key={th.to}>{formatThreatSentence(th, 'own')}</li>
                ))}
              </ul>
            )}
            {bestMove && (
              <p className="border-t border-slate-800/80 pt-2 font-medium text-emerald-300">
                ✓ {t('coach.betterSuggestion', { action: formatMoveAction(bestMove) })}
              </p>
            )}
            {box !== undefined && (
              <p className="text-xs text-slate-400">
                {t('puzzles.nextDue', { days: intervalDays(box) })}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {step === 'threat' && (
            <>
              <button
                type="button"
                disabled={selectedThreats.length === 0}
                onClick={() => submitThreats(selectedThreats)}
                className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                {t('hanging.check')}
              </button>
              <button
                type="button"
                onClick={() => submitThreats([])}
                className="min-h-11 rounded-lg border border-slate-600 px-4 font-medium text-slate-200 hover:border-slate-400"
              >
                {t('check.noThreat')}
              </button>
            </>
          )}
          {step === 'move' && (
            <button
              type="button"
              onClick={onRevealMove}
              className="min-h-11 rounded-lg border border-slate-600 px-4 font-medium hover:border-slate-400"
            >
              {t('puzzles.reveal')}
            </button>
          )}
          {step === 'done' && (
            <>
              <button
                type="button"
                onClick={onNext}
                className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
              >
                {t('puzzles.next')}
              </button>
              <a
                href={routeHref({ name: 'game', username, id: drill.gameId, ply: drill.ply })}
                className="grid min-h-11 place-items-center rounded-lg border border-slate-700 px-4 text-slate-200 hover:border-slate-500"
              >
                {t('puzzles.viewGame')}
              </a>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
