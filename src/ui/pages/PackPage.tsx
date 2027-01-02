import { Chess, type Square } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Board } from '../Board'
import { normalizeUsername } from '../../core/api/username'
import { levelOf, targetPuzzleRating, type PuzzleTrack } from '../../core/levels/levels'
import { judgeStep, NEW_STATS, type PackStats } from '../../core/pack/session'
import { PACK_THEMES, type PackPuzzle, type PackTheme } from '../../core/pack/types'
import { loadPackStats, nextPackPuzzle, savePackResult } from '../../db/pack'
import { t, type MessageKey } from '../../i18n'
import { LevelBadge } from '../Levels'
import { redirect } from '../router'
import { playMoveSan, playSound } from '../sound'
import { useBoardColors } from '../theme'

const INTRO_DELAY_MS = 350
const REPLY_DELAY_MS = 320
const SOLUTION_STEP_MS = 550

const HINT_STYLE: CSSProperties = { boxShadow: 'inset 0 0 0 5px rgba(56, 189, 248, 0.95)' }
const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.55)' }
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.4)' }
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
  cursor: 'pointer',
}
const CAPTURE_TARGET_STYLE: CSSProperties = {
  background:
    'radial-gradient(circle, transparent 72%, rgba(15, 23, 42, 0.38) 74%, rgba(15, 23, 42, 0.38) 90%, transparent 92%)',
  cursor: 'pointer',
}

type PromoPiece = 'q' | 'r' | 'b' | 'n'
const PROMO_CHOICES: readonly PromoPiece[] = ['q', 'r', 'b', 'n']
const PROMO_GLYPHS: Record<'white' | 'black', Record<PromoPiece, string>> = {
  white: { q: '♕', r: '♖', b: '♗', n: '♘' },
  black: { q: '♛', r: '♜', b: '♝', n: '♞' },
}

const THEME_KEYS: Record<PackTheme, MessageKey> = {
  mateIn1: 'pack.theme.mateIn1',
  mateIn2: 'pack.theme.mateIn2',
  mateIn3: 'pack.theme.mateIn3',
  fork: 'pack.theme.fork',
  pin: 'pack.theme.pin',
  skewer: 'pack.theme.skewer',
  discoveredAttack: 'pack.theme.discoveredAttack',
  hangingPiece: 'pack.theme.hangingPiece',
  deflection: 'pack.theme.deflection',
  attraction: 'pack.theme.attraction',
  backRankMate: 'pack.theme.backRankMate',
  sacrifice: 'pack.theme.sacrifice',
  trappedPiece: 'pack.theme.trappedPiece',
  promotion: 'pack.theme.promotion',
  endgame: 'pack.theme.endgame',
  opening: 'pack.theme.opening',
}

function parsePackTheme(raw: string | undefined): PackTheme | null {
  if (!raw) return null
  return (PACK_THEMES as readonly string[]).includes(raw) ? (raw as PackTheme) : null
}

function applyUci(
  fen: string,
  uci: string,
): { fen: string; san: string; from: string; to: string } | null {
  const from = uci.slice(0, 2)
  const to = uci.slice(2, 4)
  const promotion = uci.length > 4 ? uci[4] : undefined
  try {
    const chess = new Chess(fen)
    const move = chess.move(promotion ? { from, to, promotion } : { from, to })
    return { fen: chess.fen(), san: move.san, from: move.from, to: move.to }
  } catch {
    return null
  }
}

function isPromotionMove(fen: string, from: string, to: string): boolean {
  try {
    const moves = new Chess(fen).moves({ square: from as Square, verbose: true })
    return moves.some((m) => m.to === to && m.isPromotion())
  } catch {
    return false
  }
}

function needsUnderpromotionPicker(expectedUci: string | undefined): boolean {
  if (!expectedUci || expectedUci.length < 5) return false
  const promo = expectedUci[4]
  return promo === 'r' || promo === 'b' || promo === 'n'
}

export function PackPage({ username: rawUsername, theme }: { username: string; theme?: string }) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return <PackTrainer key={username} username={username} theme={parsePackTheme(theme)} />
}

/** Endgame puzzles have their own level and rating; every other theme belongs to the puzzles. */
const trackOf = (theme: PackTheme | null): PuzzleTrack =>
  theme === 'endgame' ? 'endgame' : 'puzzles'

interface PackAttempt {
  correct: boolean
  /** A hint was used: solving it does not count. */
  hinted: boolean
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; theme: PackTheme | null }
  | { kind: 'empty'; theme: PackTheme | null }
  | {
      kind: 'ready'
      puzzle: PackPuzzle
      review: boolean
      instanceId: number
      theme: PackTheme | null
    }

function PackTrainer({ username, theme }: { username: string; theme: PackTheme | null }) {
  const [stats, setStats] = useState<PackStats>(NEW_STATS)
  const [loadState, setLoadState] = useState<LoadState>({ kind: 'loading' })

  const mountedRef = useRef(true)
  const statsRef = useRef<PackStats>(NEW_STATS)
  const excludeRef = useRef<Set<string>>(new Set())
  const trackRef = useRef<PuzzleTrack>(trackOf(theme))
  const fetchSeqRef = useRef(0)
  const instanceSeqRef = useRef(0)
  const pendingSaveRef = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const fetchNext = useCallback(
    async (targetTheme: PackTheme | null, loadStats: boolean) => {
      const seq = ++fetchSeqRef.current
      try {
        await pendingSaveRef.current
        if (!mountedRef.current || seq !== fetchSeqRef.current) return
        let rating = statsRef.current.rating
        if (loadStats) {
          const loaded = await loadPackStats(username, trackOf(targetTheme))
          if (!mountedRef.current || seq !== fetchSeqRef.current) return
          statsRef.current = loaded
          setStats(loaded)
          rating = loaded.rating
        }
        const next = await nextPackPuzzle(username, {
          rating: targetPuzzleRating(rating),
          theme: targetTheme,
          exclude: excludeRef.current,
          now: Date.now(),
        })
        if (!mountedRef.current || seq !== fetchSeqRef.current) return
        if (!next) {
          setLoadState({ kind: 'empty', theme: targetTheme })
          return
        }
        excludeRef.current.add(next.puzzle.id)
        const instanceId = ++instanceSeqRef.current
        setLoadState({
          kind: 'ready',
          puzzle: next.puzzle,
          review: next.review,
          instanceId,
          theme: targetTheme,
        })
      } catch {
        if (!mountedRef.current || seq !== fetchSeqRef.current) return
        setLoadState({ kind: 'error', theme: targetTheme })
      }
    },
    [username],
  )

  useEffect(() => {
    trackRef.current = trackOf(theme)
    fetchSeqRef.current++
    const id = window.setTimeout(() => void fetchNext(theme, true), 0)
    return () => window.clearTimeout(id)
  }, [theme, fetchNext])

  const loadNext = useCallback(() => {
    setLoadState({ kind: 'loading' })
    void fetchNext(theme, false)
  }, [fetchNext, theme])

  function onThemeChange(nextTheme: PackTheme | null) {
    if (nextTheme === theme) return
    setLoadState({ kind: 'loading' })
    trackRef.current = trackOf(nextTheme)
    redirect({
      name: 'pack',
      username,
      ...(nextTheme ? { theme: nextTheme } : {}),
    })
  }

  const handleRecordResult = useCallback(
    (puzzle: PackPuzzle, review: boolean, { correct, hinted }: PackAttempt) => {
      const track = trackOf(theme)
      const prev = pendingSaveRef.current
      const save = savePackResult(username, puzzle, correct, statsRef.current, {
        review,
        hinted,
        track,
        now: Date.now(),
      })
        .then((updated) => {
          // A theme picked meanwhile may belong to the other section, which has its own numbers.
          if (!mountedRef.current || track !== trackRef.current) return
          statsRef.current = updated
          setStats(updated)
        })
        .catch(() => undefined)
      pendingSaveRef.current = prev.then(() => save)
    },
    [username, theme],
  )

  const shownState: LoadState =
    loadState.kind !== 'loading' && loadState.theme !== theme ? { kind: 'loading' } : loadState

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {shownState.kind === 'ready' ? (
        <PackBoard
          key={shownState.instanceId}
          puzzle={shownState.puzzle}
          review={shownState.review}
          stats={stats}
          theme={theme}
          onThemeChange={onThemeChange}
          onRecordResult={handleRecordResult}
          onNext={loadNext}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-sm">
            <StatsAndThemeBar stats={stats} theme={theme} onThemeChange={onThemeChange} />
          </div>

          {shownState.kind === 'loading' && (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-300">
              {t('pack.loading')}
            </div>
          )}

          {shownState.kind === 'error' && (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-rose-800/60 bg-rose-950/25 p-5 text-sm text-rose-200">
              <p>{t('pack.error')}</p>
              <button
                type="button"
                onClick={loadNext}
                className="min-h-10 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
              >
                {t('pack.retry')}
              </button>
            </div>
          )}

          {shownState.kind === 'empty' && (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-300">
              <p>{t('pack.empty')}</p>
              <div className="flex flex-wrap gap-2">
                {theme !== null && (
                  <button
                    type="button"
                    onClick={() => onThemeChange(null)}
                    className="min-h-10 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
                  >
                    {t('pack.showAllThemes')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={loadNext}
                  className="min-h-10 rounded-lg border border-slate-700 px-4 font-medium text-slate-200 hover:border-slate-500"
                >
                  {t('pack.retry')}
                </button>
              </div>
            </div>
          )}

          <p className="text-xs text-slate-500">{t('pack.source')}</p>
        </div>
      )}
    </div>
  )
}

function StatsAndThemeBar({
  stats,
  theme,
  onThemeChange,
}: {
  stats: PackStats
  theme: PackTheme | null
  onThemeChange: (next: PackTheme | null) => void
}) {
  return (
    <div className="flex min-w-0 w-full flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-4">
        <LevelBadge stats={stats} />
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-950/70 px-2.5 py-1 text-xs">
          <span className="text-slate-400">{t('pack.streak')}</span>
          <span className="font-mono font-bold text-emerald-400 tabular-nums">{stats.streak}</span>
        </span>
      </div>
      <label className="flex min-w-0 items-center gap-2 text-xs text-slate-400">
        <span className="shrink-0">{t('pack.theme.label')}</span>
        <select
          value={theme ?? 'all'}
          onChange={(e) => {
            const val = e.target.value
            onThemeChange(val === 'all' ? null : parsePackTheme(val))
          }}
          className="min-h-9 min-w-0 max-w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-medium text-slate-100"
        >
          <option value="all">{t('pack.theme.all')}</option>
          {PACK_THEMES.map((item) => (
            <option key={item} value={item}>
              {t(THEME_KEYS[item])}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

type BoardPhase = 'intro' | 'solving' | 'replying' | 'wrong' | 'solved' | 'showing' | 'revealed'

function PackBoard({
  puzzle,
  review,
  stats,
  theme,
  onThemeChange,
  onRecordResult,
  onNext,
}: {
  puzzle: PackPuzzle
  review: boolean
  stats: PackStats
  theme: PackTheme | null
  onThemeChange: (next: PackTheme | null) => void
  onRecordResult: (puzzle: PackPuzzle, review: boolean, attempt: PackAttempt) => void
  onNext: () => void
}) {
  const boardColors = useBoardColors()
  const [fen, setFen] = useState(puzzle.fenBefore)
  const [stepIndex, setStepIndex] = useState(0)
  const [phase, setPhase] = useState<BoardPhase>('intro')
  const [selected, setSelected] = useState<Square | null>(null)
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null)
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(
    null,
  )

  const [startLevel] = useState(() => levelOf(stats.solved).level)
  /** Any hint in this puzzle, and the step whose piece is marked now. */
  const [hinted, setHinted] = useState(false)
  const [hintStep, setHintStep] = useState<number | null>(null)

  const recordedRef = useRef(false)
  const timersRef = useRef<Set<number>>(new Set())
  const mountedRef = useRef(true)

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id)
      if (!mountedRef.current) return
      fn()
    }, ms)
    timersRef.current.add(id)
    return id
  }, [])

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current.clear()
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const id = scheduleTimer(() => {
      const applied = applyUci(puzzle.fenBefore, puzzle.opponentMove)
      if (applied) {
        playMoveSan(applied.san)
        setFen(applied.fen)
        setLastMove({ from: applied.from, to: applied.to })
      } else {
        setFen(puzzle.fen)
      }
      setPhase('solving')
    }, INTRO_DELAY_MS)

    return () => {
      mountedRef.current = false
      window.clearTimeout(id)
      clearAllTimers()
    }
  }, [puzzle.fenBefore, puzzle.fen, puzzle.opponentMove, scheduleTimer, clearAllTimers])

  const finished = phase === 'solved' || phase === 'revealed'
  const interactive = (phase === 'solving' || phase === 'wrong') && pendingPromotion === null
  const myPrefix = puzzle.color === 'white' ? 'w' : 'b'

  useEffect(() => {
    if (!finished) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT' || tag === 'INPUT') return
      event.preventDefault()
      onNext()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [finished, onNext])

  useEffect(() => {
    if (!pendingPromotion) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingPromotion(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingPromotion])

  const recordOnce = useCallback(
    (correct: boolean) => {
      if (recordedRef.current) return
      recordedRef.current = true
      onRecordResult(puzzle, review, { correct, hinted })
    },
    [onRecordResult, puzzle, review, hinted],
  )

  const legalTargets = useMemo(() => {
    if (!selected || !interactive) return new Map<string, boolean>()
    const map = new Map<string, boolean>()
    try {
      const moves = new Chess(fen).moves({ square: selected, verbose: true })
      for (const m of moves) {
        map.set(m.to, Boolean(m.captured))
      }
    } catch {
      // Ignore invalid FEN.
    }
    return map
  }, [fen, selected, interactive])

  const executeMove = useCallback(
    (from: string, to: string, promotion?: PromoPiece): boolean => {
      if (!interactive) return false
      const uci = `${from}${to}${promotion ?? ''}`
      const applied = applyUci(fen, uci)
      if (!applied) return false

      const step = judgeStep(puzzle, stepIndex, fen, uci)
      setSelected(null)

      if (step.kind === 'wrong') {
        playSound('wrong')
        setPhase('wrong')
        recordOnce(false)
        return false
      }

      playMoveSan(applied.san)
      setFen(applied.fen)
      setLastMove({ from: applied.from, to: applied.to })

      if (step.kind === 'solved') {
        playSound('correct')
        setFen(step.fen)
        setPhase('solved')
        recordOnce(true)
        return true
      }

      setPhase('replying')
      scheduleTimer(() => {
        const replyApplied = applyUci(applied.fen, step.reply)
        if (replyApplied) {
          playMoveSan(replyApplied.san)
          setLastMove({ from: replyApplied.from, to: replyApplied.to })
        }
        setFen(step.fen)
        setStepIndex(step.next)
        setPhase('solving')
      }, REPLY_DELAY_MS)
      return true
    },
    [interactive, fen, puzzle, stepIndex, recordOnce, scheduleTimer],
  )

  const handleMoveAttempt = useCallback(
    (from: string, to: string): boolean => {
      if (!interactive) return false
      if (isPromotionMove(fen, from, to)) {
        const expected = puzzle.solution[stepIndex]
        if (needsUnderpromotionPicker(expected)) {
          setSelected(null)
          setPendingPromotion({ from, to })
          return false
        }
        return executeMove(from, to, 'q')
      }
      return executeMove(from, to)
    },
    [interactive, fen, puzzle.solution, stepIndex, executeMove],
  )

  function onSquareClick(square: string, pieceType: string | undefined) {
    if (!interactive) return
    if (selected && legalTargets.has(square)) {
      handleMoveAttempt(selected, square)
      return
    }
    setSelected(pieceType?.startsWith(myPrefix) ? (square as Square) : null)
  }

  function onHint() {
    if (!interactive) return
    setSelected(null)
    setHinted(true)
    setHintStep(stepIndex)
  }

  function onShowSolution() {
    if (!interactive) return
    setSelected(null)
    setPendingPromotion(null)
    recordOnce(false)
    setPhase('showing')

    const playStep = (index: number, currentFen: string) => {
      const moveUci = puzzle.solution[index]
      if (!moveUci) {
        setPhase('revealed')
        return
      }
      const applied = applyUci(currentFen, moveUci)
      if (!applied) {
        setPhase('revealed')
        return
      }
      playMoveSan(applied.san)
      setFen(applied.fen)
      setLastMove({ from: applied.from, to: applied.to })
      setStepIndex(index + 1)

      if (index + 1 >= puzzle.solution.length) {
        setPhase('revealed')
        return
      }
      scheduleTimer(() => playStep(index + 1, applied.fen), SOLUTION_STEP_MS)
    }

    scheduleTimer(() => playStep(stepIndex, fen), 150)
  }

  const squareStyles: Record<string, CSSProperties> = {}
  if (lastMove) {
    squareStyles[lastMove.from] = LAST_MOVE_STYLE
    squareStyles[lastMove.to] = LAST_MOVE_STYLE
  }
  const hintSquare = hintStep === stepIndex ? puzzle.solution[stepIndex]?.slice(0, 2) : undefined
  if (interactive && hintSquare) {
    squareStyles[hintSquare] = { ...squareStyles[hintSquare], ...HINT_STYLE }
  }
  if (interactive && selected) {
    squareStyles[selected] = SELECTED_STYLE
    for (const [sq, isCapture] of legalTargets) {
      squareStyles[sq] = isCapture ? CAPTURE_TARGET_STYLE : TARGET_STYLE
    }
  }

  const statusText = (() => {
    switch (phase) {
      case 'intro':
        return t('pack.status.intro')
      case 'solving':
        return t('pack.status.yourTurn', { color: t(`color.${puzzle.color}`) })
      case 'replying':
        return t('pack.status.replying')
      case 'wrong':
        return t('pack.status.wrong')
      case 'solved': {
        const { level } = levelOf(stats.solved)
        if (level > startLevel) return t('pack.status.levelUp', { level })
        return hinted ? t('pack.status.solvedHinted') : t('pack.status.solved')
      }
      case 'showing':
        return t('pack.status.showing')
      case 'revealed':
        return t('pack.status.revealed')
    }
  })()

  const statusTone =
    phase === 'solved'
      ? 'border-emerald-600/70 bg-emerald-950/35 text-emerald-200'
      : phase === 'wrong' || phase === 'revealed'
        ? 'border-rose-700/70 bg-rose-950/30 text-rose-200'
        : 'border-slate-800 bg-slate-900 text-slate-100'

  return (
    <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:gap-5">
      <div className="w-full max-w-[min(460px,calc(100dvh-295px))] min-w-0 self-center lg:max-w-[min(560px,max(320px,calc(100dvh-220px)))] lg:self-start">
        <div className="club-board-frame relative w-full">
          <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
            <Board
              options={{
                id: 'pack-board',
                position: fen,
                boardOrientation: puzzle.color,
                allowDragging: interactive,
                canDragPiece: ({ piece }) => interactive && piece.pieceType.startsWith(myPrefix),
                onPieceDrop: ({ sourceSquare, targetSquare }) =>
                  targetSquare ? handleMoveAttempt(sourceSquare, targetSquare) : false,
                onSquareClick: ({ piece, square }) => onSquareClick(square, piece?.pieceType),
                allowDrawingArrows: false,
                squareStyles,
                animationDurationInMs: 150,
                ...boardColors,
              }}
            />
          </div>

          {pendingPromotion && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('pack.promoteTitle')}
              onClick={(e) => {
                if (e.target === e.currentTarget) setPendingPromotion(null)
              }}
              className="absolute inset-0 z-20 flex items-center justify-center rounded-[6px] bg-slate-950/70 backdrop-blur-[2px]"
            >
              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
                <p className="text-xs font-semibold text-slate-300">{t('pack.promoteTitle')}</p>
                <div className="flex items-center gap-2">
                  {PROMO_CHOICES.map((piece) => (
                    <button
                      key={piece}
                      type="button"
                      onClick={() => {
                        const pending = pendingPromotion
                        setPendingPromotion(null)
                        executeMove(pending.from, pending.to, piece)
                      }}
                      className="grid size-12 place-items-center rounded-xl border border-slate-700 bg-slate-950 text-3xl text-slate-100 transition-colors hover:border-emerald-500 hover:bg-slate-800"
                    >
                      {PROMO_GLYPHS[puzzle.color][piece]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-2.5 text-sm lg:min-w-64">
        <div
          role="status"
          className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 font-medium ${statusTone}`}
        >
          <span className="min-w-0 break-words">{statusText}</span>
          <span
            aria-hidden="true"
            className={`size-3 shrink-0 rounded-sm border border-slate-400 ${
              puzzle.color === 'white' ? 'bg-slate-100' : 'bg-slate-950'
            }`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {interactive && (
            <button
              type="button"
              onClick={onHint}
              disabled={hintSquare !== undefined}
              className="min-h-10 rounded-lg border border-sky-600/70 bg-sky-950/30 px-3.5 font-medium text-sky-200 transition-colors hover:border-sky-400 disabled:opacity-40"
            >
              💡 {t('pack.hint')}
            </button>
          )}

          {interactive && (
            <button
              type="button"
              onClick={onShowSolution}
              className="min-h-10 rounded-lg border border-slate-600 bg-slate-900 px-3.5 font-medium text-slate-200 transition-colors hover:border-slate-400 hover:text-white"
            >
              {t('pack.showSolution')}
            </button>
          )}

          {finished && (
            <button
              type="button"
              onClick={onNext}
              className="min-h-10 rounded-lg bg-emerald-600 px-4 font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              {t('pack.next')} →
            </button>
          )}

          {finished && (
            <a
              href={`https://lichess.org/training/${puzzle.lichessId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center rounded-lg border border-slate-700 bg-slate-900/70 px-3 text-xs font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
            >
              {t('pack.openLichess')} ↗
            </a>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
          <StatsAndThemeBar stats={stats} theme={theme} onThemeChange={onThemeChange} />
        </div>

        <p className="text-xs text-slate-500">{t('pack.source')}</p>
      </aside>
    </div>
  )
}
