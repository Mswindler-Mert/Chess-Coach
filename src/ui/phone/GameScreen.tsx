import { useEffect, useMemo, useState } from 'react'
import { opponentOf, type Game } from '../../core/games/model'
import type { Puzzle } from '../../core/training/puzzles'
import { isAbortError } from '../../core/util/chunked'
import { loadGameView, markGameReviewed, type GameView } from '../../db/phone'
import { analysisRunner } from '../../engine/runner'
import { t } from '../../i18n'
import { useAnalysisRunner } from '../analysisStyles'
import { MiniBoard } from '../MiniBoard'
import { routeHref } from '../router'
import { GRAPH_HEIGHT, GRAPH_WIDTH, graphPoints, touchZones } from './gameGraph'
import { Notice, ScreenHeader } from './parts'
import { focusOfPuzzle } from './solveText'
import type { GameSync } from './useGameSync'

/** The mistake last looked at in each game, so coming back from solving it keeps the place. */
const lastPicked = new Map<string, string>()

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

function worstOf(mistakes: readonly Puzzle[]): Puzzle | undefined {
  return mistakes.toSorted((a, b) => b.winBefore - b.winAfter - (a.winBefore - a.winAfter))[0]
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
  const { mistakes, wins, finalFen } = review
  const [pickedId, setPickedId] = useState(() => lastPicked.get(game.id))
  const picked = mistakes.find((m) => m.id === pickedId) ?? worstOf(mistakes)

  function onPick(mistake: Puzzle) {
    lastPicked.set(game.id, mistake.id)
    setPickedId(mistake.id)
  }

  const motif = picked?.motifs[0]
  const fullGame = routeHref({
    name: 'game',
    username,
    id: game.id,
    ...(picked ? { ply: picked.ply } : {}),
  })
  return (
    <section className="ph-card mx-auto flex w-full max-w-[max(300px,calc(100dvh-420px))] flex-col gap-3 px-[clamp(16px,7vw,27px)] pt-3.5 pb-5">
      <WinGraph wins={wins} mistakes={mistakes} picked={picked} onPick={onPick} />
      <a href={fullGame} aria-label={t('phone.game.open')} className="block">
        <div className="relative overflow-hidden rounded-[14px]">
          <MiniBoard fen={picked?.fen ?? finalFen ?? ''} orientation={game.userColor} />
          {picked && (
            <Arrows
              flipped={game.userColor === 'black'}
              arrows={[
                { uci: picked.played.uci, color: '#ff4d6a' },
                { uci: picked.solution.uci, color: '#1fae62' },
              ]}
            />
          )}
        </div>
      </a>
      {picked ? (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="min-w-0 text-[24px] leading-[30px] font-extrabold">
              {motif ? t(`motif.${motif}`) : t(`moveClass.${picked.moveClass}`)}
            </h2>
            <span className="shrink-0 text-lg font-bold text-(--ph-muted)">
              {t('phone.game.move', { move: Math.ceil(picked.ply / 2) })}
            </span>
          </div>
          <a
            href={routeHref({ name: 'puzzles', username, focus: focusOfPuzzle(picked.id) })}
            className="ph-btn ph-btn-main"
          >
            {t('phone.game.solve')}
          </a>
        </>
      ) : (
        <p className="text-center text-[24px] leading-[30px] font-extrabold">
          {t('phone.game.cleanText')}
        </p>
      )}
    </section>
  )
}

function WinGraph({
  wins,
  mistakes,
  picked,
  onPick,
}: {
  wins: readonly number[]
  mistakes: readonly Puzzle[]
  picked: Puzzle | undefined
  onPick: (mistake: Puzzle) => void
}) {
  const { line, area, dots, zones } = useMemo(() => {
    const points = graphPoints(wins)
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')
    // A dot sits on the position after the mistake, where the chances have dropped.
    const found = mistakes.flatMap((mistake) => {
      const point = points[mistake.ply]
      return point ? [{ mistake, ...point }] : []
    })
    return {
      line: path,
      area: `${path}L${points.at(-1)?.x ?? 0} ${GRAPH_HEIGHT}L${points[0]?.x ?? 0} ${GRAPH_HEIGHT}Z`,
      dots: found,
      zones: touchZones(found.map((dot) => dot.x)),
    }
  }, [wins, mistakes])
  // The picked dot is drawn last, on top of its neighbours.
  const drawn = dots.toSorted(
    (a, b) => Number(a.mistake.id === picked?.id) - Number(b.mistake.id === picked?.id),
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
          {drawn.map(({ mistake, x, y }) => {
            const on = mistake.id === picked?.id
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
              aria-pressed={mistake.id === picked?.id}
              aria-label={t('phone.game.mistakeAt', { move: Math.ceil(mistake.ply / 2) })}
              onClick={() => onPick(mistake)}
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
  arrows: { uci: string; color: string }[]
  flipped: boolean
}) {
  const centre = (square: string) => {
    const file = square.charCodeAt(0) - 97
    const rank = Number(square[1]) - 1
    return flipped ? { x: 7.5 - file, y: rank + 0.5 } : { x: file + 0.5, y: 7.5 - rank }
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 8 8" className="absolute inset-0 size-full">
      {arrows.map(({ uci, color }) => {
        const from = centre(uci.slice(0, 2))
        const to = centre(uci.slice(2, 4))
        const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
        const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
        const neck = length - 0.42
        return (
          <path
            key={color}
            transform={`translate(${from.x} ${from.y}) rotate(${angle})`}
            d={`M0.1 -0.09H${neck}V-0.27L${length} 0L${neck} 0.27V0.09H0.1Z`}
            fill={color}
            opacity={0.92}
          />
        )
      })}
    </svg>
  )
}
