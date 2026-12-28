import { useEffect, useMemo, useState } from 'react'
import { explainMistake } from '../../core/analysis/coachExplain'
import { opponentOf, type Game } from '../../core/games/model'
import { clampPly, initialReviewPly, nextMistakePly } from '../../core/games/review'
import type { Puzzle } from '../../core/training/puzzles'
import { isAbortError } from '../../core/util/chunked'
import { loadGameView, markGameReviewed, type GameView } from '../../db/phone'
import { analysisRunner } from '../../engine/runner'
import { t } from '../../i18n'
import { useAnalysisRunner } from '../analysisStyles'
import { MiniBoard } from '../MiniBoard'
import { formatPlayedReason } from '../moveText'
import { routeHref } from '../router'
import { cursorX, GRAPH_HEIGHT, GRAPH_WIDTH, graphPoints, touchZones } from './gameGraph'
import { Notice, ScreenHeader } from './parts'
import { focusOfPuzzle } from './solveText'
import type { GameSync } from './useGameSync'

/** The ply last looked at in each game, so returning from puzzles or analysis keeps the place. */
const lastPicked = new Map<string, number>()

/** One game: the winning chances with a dot per mistake, and the picked mistake on a board. */
export function GameScreen({
  username,
  gameId,
  sync,
}: {
  username: string
  /** Without it, the latest game. */
  gameId?: string
  sync: GameSync
}) {
  const [view, setView] = useState<GameView | null | undefined>(undefined)

  const { subscribe } = sync
  useEffect(() => {
    const controller = new AbortController()
    const load = () => {
      loadGameView(username, gameId ?? null, Date.now(), { signal: controller.signal })
        .then((next) => {
          if (!controller.signal.aborted) setView(next)
        })
        .catch((error: unknown) => {
          if (!isAbortError(error)) throw error
        })
    }
    load()
    const unsubscribeSync = subscribe(load)
    const unsubscribe = analysisRunner.onSaved(load)
    return () => {
      controller.abort()
      unsubscribeSync()
      unsubscribe()
    }
  }, [username, gameId, subscribe])

  const reviewedId = view?.review ? view.game.id : null
  useEffect(() => {
    if (reviewedId) void markGameReviewed(reviewedId)
  }, [reviewedId])

  const title = gameId ? (view ? opponentOf(view.game).username : '') : t('phone.game.last')
  const backHref = gameId ? routeHref({ name: 'history', username }) : undefined
  const count = view?.review?.mistakes.length

  return (
    <>
      <ScreenHeader title={title} backHref={backHref}>
        {count !== undefined && (
          <span
            className={`shrink-0 text-xl font-extrabold ${count ? 'text-(--ph-main)' : 'text-(--ph-win)'}`}
          >
            {count ? t('phone.game.mistakes', { count }) : t('phone.game.clean')}
          </span>
        )}
      </ScreenHeader>
      {view === undefined ? (
        <Notice title={t('phone.loading')} />
      ) : view === null ? (
        <NoGame username={username} sync={sync} />
      ) : (
        <main className="flex flex-1 flex-col justify-between gap-5 px-5 pt-1 pb-5">
          {view.review ? (
            <Review key={view.game.id} username={username} game={view.game} review={view.review} />
          ) : (
            <Waiting username={username} game={view.game} />
          )}
          {!gameId && (
            <a href={routeHref({ name: 'history', username })} className="ph-btn min-h-14!">
              {t('phone.history')}
            </a>
          )}
        </main>
      )}
    </>
  )
}

function NoGame({ username, sync }: { username: string; sync: GameSync }) {
  if (sync.status === 'running') return <Notice title={t('phone.today.syncing')} />
  return (
    <Notice
      title={t('phone.game.none')}
      text={sync.error ? t(sync.error, { username }) : t('phone.game.noneText')}
      action={
        <button type="button" onClick={sync.refresh} className="ph-btn ph-btn-main">
          {t('phone.game.retry')}
        </button>
      }
    />
  )
}

/** The game has no analysis yet: progress, or a button to start it. */
function Waiting({ username, game }: { username: string; game: Game }) {
  const runner = useAnalysisRunner()
  const running = runner.status === 'running' && runner.username === username
  const current = running && runner.current?.gameId === game.id ? runner.current : null
  return (
    <section className="ph-card flex flex-1 flex-col justify-center gap-6 px-6 py-8 text-center">
      <div role="status">
        <p className="text-[26px] leading-8 font-extrabold">
          {running ? t('phone.game.analyzing') : t('phone.game.notAnalyzed')}
        </p>
        {runner.status === 'error' && (
          <p className="mt-2 text-lg font-semibold text-(--ph-loss)">
            {t('analysis.error', { message: runner.error ?? '' })}
          </p>
        )}
      </div>
      {running ? (
        <div className="h-[18px] overflow-hidden rounded-full bg-(--ph-bar)">
          <div
            className="h-full rounded-full bg-(--ph-main) transition-[width]"
            style={{ width: `${current ? (current.done / Math.max(1, current.total)) * 100 : 0}%` }}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => analysisRunner.start(username, game.id, { force: true })}
          className="ph-btn ph-btn-main"
        >
          {t('phone.game.analyze')}
        </button>
      )}
    </section>
  )
}

function Review({
  username,
  game,
  review,
}: {
  username: string
  game: Game
  review: NonNullable<GameView['review']>
}) {
  const { mistakes, wins, startFen, moves } = review
  const [ply, setPly] = useState(() =>
    initialReviewPly(lastPicked.get(game.id), mistakes, moves.length),
  )
  const safePly = clampPly(ply, moves.length)

  function goTo(nextPly: number) {
    const clamped = clampPly(nextPly, moves.length)
    lastPicked.set(game.id, clamped)
    setPly(clamped)
  }

  const mistake = safePly > 0 ? mistakes.find((m) => m.ply === safePly) : undefined
  const move = safePly > 0 ? moves[safePly - 1] : undefined
  const nextMistake = nextMistakePly(safePly, mistakes, moves.length)

  const coaching = useMemo(
    () =>
      mistake
        ? explainMistake({
            fen: mistake.fen,
            color: mistake.color,
            playedUci: mistake.played.uci,
            bestUci: mistake.solution.uci,
            bestPv: mistake.solutionPvUci,
            afterPlayedPv: mistake.refutationUci,
            motifs: mistake.motifs,
          })
        : null,
    [mistake],
  )
  const reason = coaching ? formatPlayedReason(coaching) : null

  const fen = mistake?.fen ?? move?.fen ?? startFen
  const arrows = mistake
    ? [
        { uci: mistake.played.uci, color: '#ff4d6a' },
        { uci: mistake.solution.uci, color: '#1fae62' },
      ]
    : move
      ? [{ uci: move.uci, color: '#0f172a', opacity: 0.42 }]
      : []

  const motif = mistake?.motifs[0]
  const heading = mistake
    ? motif
      ? t(`motif.${motif}`)
      : t(`phone.game.class.${mistake.moveClass}`)
    : move
      ? `${move.san} · ${t(`phone.game.class.${move.moveClass}`)}`
      : t('viewer.analysis.startPosition')

  const fullGame = routeHref({
    name: 'game',
    username,
    id: game.id,
    ...(safePly > 0 ? { ply: safePly } : {}),
  })

  return (
    <section className="ph-card mx-auto flex w-full flex-col gap-2.5 px-4 pt-3 pb-4">
      <WinGraph wins={wins} mistakes={mistakes} ply={safePly} onPick={goTo} />
      <div className="relative mx-auto w-full max-w-[min(100%,max(200px,calc(100dvh-520px)))] overflow-hidden rounded-[14px]">
        <MiniBoard fen={fen} orientation={game.userColor} />
        {arrows.length > 0 && <Arrows flipped={game.userColor === 'black'} arrows={arrows} />}
      </div>
      <div role="status" className="min-h-[96px]">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="min-w-0 truncate text-[21px] leading-[26px] font-extrabold">{heading}</h2>
          {safePly > 0 && (
            <span className="shrink-0 text-base font-bold text-(--ph-muted)">
              {t('phone.game.move', { move: Math.ceil(safePly / 2) })}
            </span>
          )}
        </div>
        {reason && (
          <p className="mt-1 line-clamp-3 text-base leading-[22px] font-semibold text-(--ph-muted)">
            {reason}
          </p>
        )}
      </div>
      <div className="grid grid-cols-[56px_minmax(0,1fr)_56px] items-center gap-2.5">
        <button
          type="button"
          disabled={safePly <= 0}
          aria-label={t('viewer.prev')}
          onClick={() => goTo(safePly - 1)}
          className="ph-btn min-h-14! px-0!"
        >
          <StepArrow dir="prev" />
        </button>
        {mistakes.length > 0 ? (
          <button
            type="button"
            disabled={nextMistake === null}
            onClick={() => {
              if (nextMistake !== null) goTo(nextMistake)
            }}
            className="ph-btn ph-btn-main min-h-14! px-2.5! text-xl!"
          >
            {t('phone.game.nextMistake')}
          </button>
        ) : (
          <p className="text-center text-base leading-5 font-extrabold">
            {t('phone.game.cleanText')}
          </p>
        )}
        <button
          type="button"
          disabled={safePly >= moves.length}
          aria-label={t('viewer.next')}
          onClick={() => goTo(safePly + 1)}
          className="ph-btn min-h-14! px-0!"
        >
          <StepArrow dir="next" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {mistake ? (
          <a
            href={routeHref({ name: 'puzzles', username, focus: focusOfPuzzle(mistake.id) })}
            className="ph-btn min-h-12! px-2.5! py-1.5! text-base! leading-5!"
          >
            {t('phone.game.solveAsPuzzle')}
          </a>
        ) : (
          <span
            aria-hidden="true"
            className="ph-btn invisible min-h-12! px-2.5! py-1.5! text-base! leading-5!"
          >
            {t('phone.game.solveAsPuzzle')}
          </span>
        )}
        <a href={fullGame} className="ph-btn min-h-12! px-2.5! py-1.5! text-base! leading-5!">
          {t('phone.game.details')}
        </a>
      </div>
    </section>
  )
}

function StepArrow({ dir }: { dir: 'prev' | 'next' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={24} height={24} fill="currentColor">
      <path d={dir === 'prev' ? 'M15.5 5.5 7.5 12l8 6.5Z' : 'M8.5 5.5 16.5 12l-8 6.5Z'} />
    </svg>
  )
}

function WinGraph({
  wins,
  mistakes,
  ply,
  onPick,
}: {
  wins: readonly number[]
  mistakes: readonly Puzzle[]
  ply: number
  onPick: (ply: number) => void
}) {
  const { points, line, area, dots, zones } = useMemo(() => {
    const pts = graphPoints(wins)
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')
    // A dot sits on the position after the mistake, where the chances have dropped.
    const found = mistakes.flatMap((mistake) => {
      const point = pts[mistake.ply]
      return point ? [{ mistake, ...point }] : []
    })
    return {
      points: pts,
      line: path,
      area: path
        ? `${path}L${pts.at(-1)?.x ?? 0} ${GRAPH_HEIGHT}L${pts[0]?.x ?? 0} ${GRAPH_HEIGHT}Z`
        : '',
      dots: found,
      zones: touchZones(found.map((dot) => dot.x)),
    }
  }, [wins, mistakes])
  const markerX = cursorX(points, ply)
  // The picked dot is drawn last, on top of its neighbours.
  const drawn = dots.toSorted(
    (a, b) => Number(a.mistake.ply === ply) - Number(b.mistake.ply === ply),
  )
  return (
    <div>
      <p className="text-base leading-5 font-bold text-(--ph-muted)">{t('phone.game.chance')}</p>
      <div className="relative">
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
          className="block w-full"
        >
          <path d={area} fill="var(--ph-fill)" />
          <path
            d={line}
            fill="none"
            stroke="var(--ph-line)"
            strokeWidth={4}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {markerX !== null && (
            <line
              x1={markerX}
              y1={4}
              x2={markerX}
              y2={GRAPH_HEIGHT - 4}
              stroke="var(--ph-text)"
              strokeOpacity={0.55}
              strokeWidth={2}
              strokeLinecap="round"
            />
          )}
          {drawn.map(({ mistake, x, y }) => {
            const on = mistake.ply === ply
            return (
              <circle
                key={mistake.id}
                cx={x}
                cy={y}
                r={on ? 10 : 7}
                fill={on ? 'var(--ph-main)' : 'var(--ph-error)'}
                stroke="#ffffff"
                strokeWidth={3}
              />
            )
          })}
        </svg>
        {dots.map(({ mistake }, i) => {
          const zone = zones[i]
          if (!zone) return null
          return (
            <button
              key={mistake.id}
              type="button"
              aria-pressed={mistake.ply === ply}
              aria-label={t('phone.game.mistakeAt', { move: Math.ceil(mistake.ply / 2) })}
              onClick={() => onPick(mistake.ply)}
              className="absolute inset-y-0 cursor-pointer rounded-xl"
              style={{
                left: `${(zone.start / GRAPH_WIDTH) * 100}%`,
                width: `${((zone.end - zone.start) / GRAPH_WIDTH) * 100}%`,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}

/** Arrows over a `MiniBoard`, in a box of 8×8 squares. */
function Arrows({
  arrows,
  flipped,
}: {
  arrows: { uci: string; color: string; opacity?: number }[]
  flipped: boolean
}) {
  const centre = (square: string) => {
    const file = square.charCodeAt(0) - 97
    const rank = Number(square[1]) - 1
    return flipped ? { x: 7.5 - file, y: rank + 0.5 } : { x: file + 0.5, y: 7.5 - rank }
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 8 8" className="absolute inset-0 size-full">
      {arrows.map(({ uci, color, opacity = 0.92 }, index) => {
        if (uci.length < 4) return null
        const from = centre(uci.slice(0, 2))
        const to = centre(uci.slice(2, 4))
        const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
        const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
        const neck = length - 0.42
        return (
          <path
            key={`${uci}-${color}-${index}`}
            transform={`translate(${from.x} ${from.y}) rotate(${angle})`}
            d={`M0.1 -0.09H${neck}V-0.27L${length} 0L${neck} 0.27V0.09H0.1Z`}
            fill={color}
            opacity={opacity}
          />
        )
      })}
    </svg>
  )
}
