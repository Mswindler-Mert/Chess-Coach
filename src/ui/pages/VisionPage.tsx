import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { normalizeUsername } from '../../core/api/username'
import type { Color } from '../../core/games/model'
import {
  checkColorAnswer,
  checkFindAnswer,
  checkMovesAnswer,
  initialVisionScore,
  nextColorQuestion,
  nextFindQuestion,
  nextMovesQuestion,
  recordVisionAnswer,
  resolveVisionBest,
  VISION_MODES,
  VISION_ROUND_SECONDS,
  type ColorQuestion,
  type FindQuestion,
  type MovesQuestion,
  type SquareShade,
  type VisionMode,
  type VisionMovesCheck,
  type VisionScoreState,
} from '../../core/training/vision'
import { recordActivity } from '../../db/daily'
import { getAllVisionBests, saveVisionBest } from '../../db/vision'
import { formatNumber, formatPercent, getLanguage, t } from '../../i18n'
import { trAtSquare } from '../moveText'
import { routeHref } from '../router'
import { playSound } from '../sound'
import { useBoardColors } from '../theme'

const ROUND_MS = VISION_ROUND_SECONDS * 1000
const ring = (color: string): CSSProperties => ({ boxShadow: `inset 0 0 0 4px ${color}` })
const SELECTED_STYLE: CSSProperties = {
  ...ring('rgba(250, 204, 21, 0.95)'),
  backgroundColor: 'rgba(250, 204, 21, 0.28)',
}
const FOUND_STYLE: CSSProperties = {
  ...ring('rgba(16, 185, 129, 0.95)'),
  backgroundColor: 'rgba(16, 185, 129, 0.32)',
}
const MISSED_STYLE: CSSProperties = {
  ...ring('rgba(244, 63, 94, 0.95)'),
  backgroundColor: 'rgba(244, 63, 94, 0.32)',
}
const WRONG_STYLE: CSSProperties = {
  ...ring('rgba(251, 146, 60, 0.95)'),
  backgroundColor: 'rgba(251, 146, 60, 0.32)',
}
const PIECE_ORIGIN_STYLE: CSSProperties = {
  backgroundColor: 'rgba(56, 189, 248, 0.28)',
}

type RoundPhase = 'idle' | 'playing' | 'finished'

interface ColorFeedback {
  square: string
  answer: SquareShade
  correct: boolean
}

interface FindFlash {
  target: string
  picked: string
  correct: boolean
}

export function VisionPage({ username: rawUsername }: { username: string }) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return <VisionWorkspace key={username} username={username} />
}

function VisionWorkspace({ username }: { username: string }) {
  const boardColors = useBoardColors()
  const [mode, setMode] = useState<VisionMode>('color')
  const [orientation, setOrientation] = useState<Color>('white')
  const [phase, setPhase] = useState<RoundPhase>('idle')
  const [remainingMs, setRemainingMs] = useState(ROUND_MS)
  const [scoreState, setScoreState] = useState<VisionScoreState>(initialVisionScore)
  const [bests, setBests] = useState<Record<VisionMode, number>>({ color: 0, find: 0, moves: 0 })
  const [isNewBest, setIsNewBest] = useState(false)

  const [colorQ, setColorQ] = useState<ColorQuestion>(() => nextColorQuestion())
  const [colorFeedback, setColorFeedback] = useState<ColorFeedback | null>(null)

  const [findQ, setFindQ] = useState<FindQuestion>(() => nextFindQuestion())
  const [findFlash, setFindFlash] = useState<FindFlash | null>(null)

  const [movesQ, setMovesQ] = useState<MovesQuestion>(() => nextMovesQuestion())
  const [selectedSquares, setSelectedSquares] = useState<string[]>([])
  const [movesCheck, setMovesCheck] = useState<VisionMovesCheck | null>(null)

  const deadlineRef = useRef(0)
  const flashTimerRef = useRef<number | null>(null)
  const scoreRef = useRef(scoreState)
  const bestsRef = useRef(bests)
  const finishedRef = useRef(false)

  useEffect(() => {
    scoreRef.current = scoreState
  }, [scoreState])

  useEffect(() => {
    bestsRef.current = bests
  }, [bests])

  useEffect(() => {
    let cancelled = false
    void getAllVisionBests().then((loaded) => {
      if (!cancelled) setBests(loaded)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current)
    }
  }, [])

  const finishRound = useCallback((activeMode: VisionMode) => {
    if (finishedRef.current) return
    finishedRef.current = true
    setPhase('finished')
    setRemainingMs(0)
    const finalScore = scoreRef.current.score
    const { best, isNewBest: beat } = resolveVisionBest(bestsRef.current[activeMode], finalScore)
    setIsNewBest(beat)
    if (beat) {
      setBests((prev) => ({ ...prev, [activeMode]: best }))
      void saveVisionBest(activeMode, best)
    }
    if (finalScore > 0) playSound('correct')
    void recordActivity()
  }, [])

  useEffect(() => {
    if (phase !== 'playing') return
    deadlineRef.current = Date.now() + ROUND_MS
    const id = window.setInterval(() => {
      const left = Math.max(0, deadlineRef.current - Date.now())
      setRemainingMs(left)
      if (left <= 0) {
        window.clearInterval(id)
        finishRound(mode)
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [phase, mode, finishRound])

  const clearFlash = useCallback(() => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current)
      flashTimerRef.current = null
    }
    setFindFlash(null)
  }, [])

  const selectMode = useCallback(
    (next: VisionMode) => {
      clearFlash()
      finishedRef.current = false
      setMode(next)
      setPhase('idle')
      setRemainingMs(ROUND_MS)
      setScoreState(initialVisionScore())
      setIsNewBest(false)
      setColorFeedback(null)
      setSelectedSquares([])
      setMovesCheck(null)
    },
    [clearFlash],
  )

  const startRound = useCallback(() => {
    clearFlash()
    finishedRef.current = false
    setScoreState(initialVisionScore())
    setIsNewBest(false)
    setRemainingMs(ROUND_MS)
    setColorFeedback(null)
    setSelectedSquares([])
    setMovesCheck(null)
    if (mode === 'color') setColorQ(nextColorQuestion())
    else if (mode === 'find') setFindQ(nextFindQuestion())
    else setMovesQ(nextMovesQuestion())
    setPhase('playing')
  }, [clearFlash, mode])

  const answerColor = useCallback(
    (pick: SquareShade) => {
      if (phase !== 'playing' || mode !== 'color') return
      const correct = checkColorAnswer(colorQ, pick)
      playSound(correct ? 'correct' : 'wrong')
      setScoreState((s) => recordVisionAnswer(s, correct))
      setColorFeedback({ square: colorQ.square, answer: colorQ.answer, correct })
      setColorQ(nextColorQuestion(Math.random, colorQ.square))
    },
    [phase, mode, colorQ],
  )

  const answerFind = useCallback(
    (pickedSquare: string) => {
      if (phase !== 'playing' || mode !== 'find') return
      const correct = checkFindAnswer(findQ, pickedSquare)
      playSound(correct ? 'correct' : 'wrong')
      setScoreState((s) => recordVisionAnswer(s, correct))
      setFindFlash({ target: findQ.square, picked: pickedSquare, correct })
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current)
      flashTimerRef.current = window.setTimeout(
        () => {
          setFindFlash(null)
          flashTimerRef.current = null
        },
        correct ? 320 : 520,
      )
      setFindQ(nextFindQuestion(Math.random, findQ.square))
    },
    [phase, mode, findQ],
  )

  const toggleMoveSquare = useCallback(
    (square: string) => {
      if (phase !== 'playing' || mode !== 'moves' || movesCheck !== null) return
      if (square === movesQ.square) return
      setSelectedSquares((prev) =>
        prev.includes(square) ? prev.filter((s) => s !== square) : [...prev, square],
      )
    },
    [phase, mode, movesCheck, movesQ.square],
  )

  const submitMoves = useCallback(() => {
    if (phase !== 'playing' || mode !== 'moves' || movesCheck !== null) return
    const res = checkMovesAnswer(movesQ, selectedSquares)
    playSound(res.correct ? 'correct' : 'wrong')
    setScoreState((s) => recordVisionAnswer(s, res.correct))
    setMovesCheck(res)
  }, [phase, mode, movesCheck, movesQ, selectedSquares])

  const advanceMoves = useCallback(() => {
    if (phase !== 'playing' || mode !== 'moves') return
    setSelectedSquares([])
    setMovesCheck(null)
    setMovesQ(nextMovesQuestion(Math.random, movesQ.square))
  }, [phase, mode, movesQ.square])

  useEffect(() => {
    if (phase !== 'playing') return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.altKey || e.ctrlKey || e.metaKey) return
      if (mode === 'color') {
        if (e.key === '1') {
          e.preventDefault()
          answerColor('light')
        } else if (e.key === '2') {
          e.preventDefault()
          answerColor('dark')
        }
      } else if (mode === 'moves' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        if (movesCheck) advanceMoves()
        else if (selectedSquares.length > 0) submitMoves()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, mode, movesCheck, selectedSquares.length, answerColor, advanceMoves, submitMoves])

  const findSquareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {}
    if (findFlash) {
      styles[findFlash.target] = FOUND_STYLE
      if (!findFlash.correct) styles[findFlash.picked] = WRONG_STYLE
    }
    return styles
  }, [findFlash])

  const movesSquareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {
      [movesQ.square]: PIECE_ORIGIN_STYLE,
    }
    if (movesCheck) {
      for (const s of movesCheck.found) styles[s] = FOUND_STYLE
      for (const s of movesCheck.missed) styles[s] = MISSED_STYLE
      for (const s of movesCheck.wrong) styles[s] = WRONG_STYLE
    } else {
      for (const s of selectedSquares) styles[s] = SELECTED_STYLE
    }
    return styles
  }, [movesQ.square, movesCheck, selectedSquares])

  const movesPosition = useMemo(() => {
    const colorPrefix = orientation === 'white' ? 'w' : 'b'
    return {
      [movesQ.square]: { pieceType: `${colorPrefix}${movesQ.piece.toUpperCase()}` },
    }
  }, [movesQ.piece, movesQ.square, orientation])

  const secondsLeft = Math.ceil(remainingMs / 1000)
  const timerPct = Math.max(0, Math.min(100, (remainingMs / ROUND_MS) * 100))
  const timerBarColor =
    secondsLeft <= 10 ? 'bg-rose-500' : secondsLeft <= 20 ? 'bg-amber-400' : 'bg-emerald-500'
  const accuracy = scoreState.attempts > 0 ? scoreState.score / scoreState.attempts : null

  const pieceName = t(`piece.${movesQ.piece}` as Parameters<typeof t>[0])
  const movesPrompt = t('vision.moves.prompt', {
    square: getLanguage() === 'tr' ? trAtSquare(movesQ.square) : movesQ.square,
    piece: pieceName,
  })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <a
        href={routeHref({ name: 'games', username })}
        className="self-start text-sm text-emerald-400 hover:underline"
      >
        ← {t('nav.backToGames')}
      </a>

      <header className="flex min-w-0 flex-col gap-1">
        <h1 className="text-2xl font-bold">{t('vision.title')}</h1>
        <p className="text-sm text-slate-400">{t('vision.intro')}</p>
      </header>

      {/* Mode tabs + orientation selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t('vision.title')}
          className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1"
        >
          {VISION_MODES.map((m) => {
            const active = mode === m
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                onClick={() => selectMode(m)}
                className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  active ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <span>{t(`vision.mode.${m}`)}</span>
                {bests[m] > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      active ? 'bg-slate-950/35 text-emerald-100' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {bests[m]}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {mode !== 'color' && (
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
            <span className="px-2 font-medium text-slate-400">{t('vision.orientation')}:</span>
            {(['white', 'black'] as const).map((color) => (
              <button
                key={color}
                type="button"
                aria-pressed={orientation === color}
                onClick={() => setOrientation(color)}
                className={`min-h-8 rounded-lg px-2.5 font-medium transition-colors ${
                  orientation === color
                    ? 'bg-emerald-600/25 text-emerald-200 ring-1 ring-emerald-500/70'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t(`color.${color}`)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Score & timer HUD */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('vision.score')}
          </p>
          <p className="font-mono text-xl font-bold text-emerald-300 tabular-nums">
            {scoreState.score}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('vision.best')}
          </p>
          <p className="font-mono text-xl font-bold text-slate-100 tabular-nums">{bests[mode]}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('vision.streak')}
          </p>
          <p className="font-mono text-xl font-bold text-amber-300 tabular-nums">
            {scoreState.streak > 0 ? `🔥 ${scoreState.streak}` : '0'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('vision.timeLeft')}
          </p>
          <p
            className={`font-mono text-xl font-bold tabular-nums ${
              phase === 'playing' && secondsLeft <= 10
                ? 'animate-pulse text-rose-400'
                : 'text-slate-100'
            }`}
          >
            {secondsLeft}s
          </p>
        </div>
      </div>

      {phase === 'idle' && (
        <section className="flex flex-col items-start gap-3 rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-5">
          <h2 className="text-lg font-bold text-white">{t(`vision.mode.${mode}`)}</h2>
          <p className="text-sm text-slate-300">{t(`vision.desc.${mode}`)}</p>
          <button
            type="button"
            onClick={startRound}
            className="min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-500"
          >
            {t('vision.start', { seconds: VISION_ROUND_SECONDS })}
          </button>
        </section>
      )}

      {phase === 'finished' && (
        <section
          role="status"
          className="flex flex-col items-start gap-3 rounded-2xl border border-emerald-500/45 bg-slate-900/95 p-5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-white">{t('vision.done.title')}</h2>
            {isNewBest && (
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                ★ {t('vision.done.newBest')}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-200">
            {t('vision.done.summary', {
              score: scoreState.score,
              attempts: scoreState.attempts,
              best: bests[mode],
            })}
            {accuracy !== null &&
              ` · ${t('vision.done.accuracy', { pct: formatPercent(accuracy) })}`}
          </p>
          {scoreState.bestStreak > 1 && (
            <p className="text-xs text-slate-400">
              {t('vision.done.bestStreak', { count: scoreState.bestStreak })}
            </p>
          )}
          <button
            type="button"
            onClick={startRound}
            className="min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-500"
          >
            {t('vision.playAgain')}
          </button>
        </section>
      )}

      {phase === 'playing' && (
        <div className="flex flex-col gap-4">
          {/* Countdown progress bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ${timerBarColor}`}
              style={{ width: `${timerPct}%` }}
            />
          </div>

          {mode === 'color' && (
            <section className="mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border border-slate-800 bg-slate-900/95 p-6 text-center">
              <p className="text-sm text-slate-400">
                {t('vision.color.prompt', { square: colorQ.square })}
              </p>
              <div className="grid size-28 place-items-center rounded-2xl border border-slate-700 bg-slate-950 font-mono text-5xl font-extrabold tracking-tight text-white shadow-inner">
                {colorQ.square}
              </div>
              <div className="grid w-full grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => answerColor('light')}
                  className="flex min-h-14 items-center justify-center gap-2.5 rounded-xl border border-amber-200/40 bg-amber-100/90 px-4 text-base font-bold text-slate-950 transition-transform hover:bg-amber-50 active:scale-[0.98]"
                >
                  <span
                    aria-hidden="true"
                    className="inline-block size-4 rounded-sm border border-slate-500 bg-white"
                  />
                  <span>{t('vision.color.light')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => answerColor('dark')}
                  className="flex min-h-14 items-center justify-center gap-2.5 rounded-xl border border-slate-600 bg-slate-800 px-4 text-base font-bold text-slate-100 transition-transform hover:bg-slate-700 active:scale-[0.98]"
                >
                  <span
                    aria-hidden="true"
                    className="inline-block size-4 rounded-sm border border-slate-400 bg-slate-950"
                  />
                  <span>{t('vision.color.dark')}</span>
                </button>
              </div>
              <p className="text-xs text-slate-500">{t('vision.color.shortcut')}</p>
              {colorFeedback && (
                <p
                  role="status"
                  className={`text-sm font-semibold ${
                    colorFeedback.correct ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {colorFeedback.correct ? '✓ ' : '✕ '}
                  {t('vision.color.feedback', {
                    square: colorFeedback.square,
                    shade: t(`vision.color.${colorFeedback.answer}`),
                  })}
                </p>
              )}
            </section>
          )}

          {mode === 'find' && (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              <div className="flex w-full max-w-[520px] flex-col gap-2.5 self-center lg:self-start">
                <div className="club-board-frame w-full">
                  <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
                    <Chessboard
                      options={{
                        id: 'vision-find-board',
                        position: {},
                        boardOrientation: orientation,
                        showNotation: false,
                        allowDragging: false,
                        allowDrawingArrows: false,
                        onSquareClick: ({ square }) => answerFind(square),
                        squareStyles: findSquareStyles,
                        ...boardColors,
                      }}
                    />
                  </div>
                </div>
              </div>

              <aside className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
                  <p className="text-sm text-slate-400">{t('vision.find.prompt')}</p>
                  <div className="grid size-24 place-items-center rounded-2xl border border-emerald-500/40 bg-emerald-950/35 font-mono text-5xl font-extrabold text-emerald-200">
                    {findQ.square}
                  </div>
                  <p className="text-xs text-slate-500">
                    {t('vision.find.orientationNote', { color: t(`color.${orientation}`) })}
                  </p>
                </div>

                {findFlash && (
                  <div
                    role="status"
                    className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${
                      findFlash.correct
                        ? 'border-emerald-700/70 bg-emerald-950/35 text-emerald-300'
                        : 'border-rose-700/70 bg-rose-950/35 text-rose-300'
                    }`}
                  >
                    {findFlash.correct
                      ? `✓ ${t('vision.find.correct', { square: findFlash.target })}`
                      : `✕ ${t('vision.find.wrong', {
                          picked: findFlash.picked,
                          target: findFlash.target,
                        })}`}
                  </div>
                )}
              </aside>
            </div>
          )}

          {mode === 'moves' && (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              <div className="flex w-full max-w-[520px] flex-col gap-2.5 self-center lg:self-start">
                <div className="club-board-frame w-full">
                  <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
                    <Chessboard
                      options={{
                        id: 'vision-moves-board',
                        position: movesPosition,
                        boardOrientation: orientation,
                        showNotation: true,
                        allowDragging: false,
                        allowDrawingArrows: false,
                        onSquareClick: ({ square }) => toggleMoveSquare(square),
                        squareStyles: movesSquareStyles,
                        ...boardColors,
                      }}
                    />
                  </div>
                </div>
              </div>

              <aside className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
                <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <p className="text-base font-bold text-white">{movesPrompt}</p>
                  <p className="text-slate-400">{t('vision.moves.how')}</p>
                  {!movesCheck && (
                    <p className="font-mono text-xs text-slate-300 tabular-nums">
                      {t('vision.moves.selected', {
                        count: selectedSquares.length,
                        total: formatNumber(movesQ.targets.length, 0),
                      })}
                    </p>
                  )}
                </div>

                {movesCheck && (
                  <div
                    role="status"
                    className={`flex flex-col gap-2 rounded-xl border p-3.5 ${
                      movesCheck.correct
                        ? 'border-emerald-700 bg-emerald-950/40'
                        : 'border-rose-800 bg-rose-950/30'
                    }`}
                  >
                    <p
                      className={`text-base font-semibold ${
                        movesCheck.correct ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {movesCheck.correct
                        ? `✓ ${t('vision.moves.correct')}`
                        : `✕ ${t('vision.moves.wrong', {
                            found: movesCheck.found.length,
                            total: movesQ.targets.length,
                            wrong: movesCheck.wrong.length,
                          })}`}
                    </p>
                    <p className="text-xs text-slate-400">{t('vision.moves.legend')}</p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {!movesCheck ? (
                    <>
                      <button
                        type="button"
                        disabled={selectedSquares.length === 0}
                        onClick={submitMoves}
                        className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        {t('hanging.check')}
                      </button>
                      {selectedSquares.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedSquares([])}
                          className="min-h-11 rounded-lg border border-slate-700 px-4 text-slate-300 hover:border-slate-500"
                        >
                          {t('vision.moves.clear')}
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={advanceMoves}
                      className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
                    >
                      {t('vision.moves.next')} →
                    </button>
                  )}
                </div>
              </aside>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
