import { useEffect, useState } from 'react'
import { needsWarmup, type PlanItem } from '../../core/training/daily'
import { isAbortError } from '../../core/util/chunked'
import { loadToday, type TodayData } from '../../db/phone'
import { analysisRunner } from '../../engine/runner'
import { t } from '../../i18n'
import { useAnalysisRunner } from '../analysisStyles'
import { routeHref, type Route } from '../router'
import { LessonCard } from './LessonCard'
import { LevelsRow } from './LevelsRow'
import { Icon, Notice, PieceIcon, ScreenHeader } from './parts'
import { pathLine, pathPoints } from './pathLayout'
import type { GameSync } from './useGameSync'

/** The last loaded data, so switching tabs shows the path at once while it is refreshed. */
const cache = new Map<string, TodayData>()

const PIECES = {
  puzzles: 'wN',
  hanging: 'wP',
  mates: 'wQ',
  endgame: 'wK',
  review: 'wR',
} as const satisfies Record<PlanItem['kind'], string>

function labelOf(item: PlanItem): string {
  return item.kind === 'puzzles'
    ? t('phone.step.puzzles', { count: item.count })
    : t(`phone.step.${item.kind}`)
}

function routeOf(item: PlanItem, username: string): Route {
  switch (item.kind) {
    case 'puzzles':
      return { name: 'puzzles', username }
    case 'hanging':
      return { name: 'hanging', username }
    case 'mates':
      return { name: 'mates', username }
    case 'endgame':
      return { name: 'endgames', username, lesson: item.lessonId }
    case 'review':
      return { name: 'games', username }
  }
}

export function TodayScreen({ username, sync }: { username: string; sync: GameSync }) {
  const [data, setData] = useState<TodayData | null>(() => cache.get(username) ?? null)
  const runner = useAnalysisRunner()

  const { subscribe } = sync
  useEffect(() => {
    const controller = new AbortController()
    const load = () => {
      loadToday(username, Date.now(), { signal: controller.signal })
        .then((next) => {
          if (controller.signal.aborted) return
          cache.set(username, next)
          setData(next)
        })
        .catch((error: unknown) => {
          if (!isAbortError(error)) throw error
        })
    }
    load()
    const unsubscribeSync = subscribe(load)
    const unsubscribe = analysisRunner.onSavedThrottled(load)
    return () => {
      controller.abort()
      unsubscribeSync()
      unsubscribe()
    }
  }, [username, subscribe])

  if (!data) return <Notice title={t('phone.loading')} />

  const { path, streak } = data
  const points = pathPoints(path.length)
  const now = path.findIndex((step) => !step.done)
  const next = path[now]
  const hasPuzzles = path.some((step) => step.item.kind === 'puzzles')
  const analyzing = runner.status === 'running' && runner.username === username
  const warmup = needsWarmup(
    path.map((step) => step.item),
    sync.status === 'running' || analyzing,
  )
  const status = !hasPuzzles
    ? sync.status === 'running'
      ? t('phone.today.syncing')
      : analyzing
        ? t('phone.today.analyzing')
        : sync.error
          ? t(sync.error, { username })
          : null
    : next
      ? null
      : t('phone.today.done')

  return (
    <>
      <ScreenHeader title={t('nav.group.today')}>
        {streak.current > 0 && (
          <span className="flex shrink-0 items-center gap-1.5 text-xl font-extrabold text-(--ph-main)">
            <Icon name="flame" />
            <span className="flex flex-col leading-tight">
              {t('phone.today.streak', { days: streak.current })}
              {streak.rested && (
                <span className="text-sm font-bold text-(--ph-muted)">
                  {t('phone.today.rested')}
                </span>
              )}
            </span>
          </span>
        )}
        <a
          href={routeHref({ name: 'more', username })}
          aria-label={t('phone.more')}
          className="ph-icon-btn"
        >
          <Icon name="more" />
        </a>
      </ScreenHeader>

      <main className="flex flex-1 flex-col gap-4 px-5 pb-6">
        <LevelsRow username={username} />
        <LessonCard username={username} />
        <div
          className="ph-path"
          style={{ minHeight: path.length * 76, maxHeight: path.length * 112 }}
        >
          <div className="ph-path-steps">
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full"
            >
              <path
                d={pathLine(points)}
                fill="none"
                stroke="var(--ph-path)"
                strokeWidth={12}
                strokeLinecap="round"
                strokeDasharray="1 24"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <ol aria-label={t('phone.today.steps')}>
              {path.map(({ item, done }, i) => {
                const point = points[i]
                if (!point) return null
                const isNow = i === now
                const offset = `calc(${isNow ? 'var(--node-now)' : 'var(--node)'} / 2 + 14px)`
                return (
                  <li key={item.kind}>
                    <a
                      href={routeHref(routeOf(item, username))}
                      aria-current={isNow ? 'step' : undefined}
                      aria-label={
                        done ? t('phone.step.done', { step: labelOf(item) }) : labelOf(item)
                      }
                      className={`ph-node ${isNow ? 'ph-node-now' : done ? 'ph-node-done' : ''}`}
                      style={{ left: `${point.x}%`, top: `${point.y}%` }}
                    >
                      {done ? <Icon name="check" /> : <PieceIcon code={PIECES[item.kind]} />}
                    </a>
                    <span
                      aria-hidden="true"
                      className={`absolute -translate-y-1/2 whitespace-nowrap ${
                        isNow ? 'text-[22px] font-extrabold' : 'text-lg font-bold text-(--ph-muted)'
                      }`}
                      style={{
                        top: `${point.y}%`,
                        ...(point.labelSide === 'right'
                          ? { left: `calc(${point.x}% + ${offset})` }
                          : { right: `calc(${100 - point.x}% + ${offset})` }),
                      }}
                    >
                      {labelOf(item)}
                    </span>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>

        <div className="mt-auto flex flex-col gap-3">
          {status && (
            <p
              role="status"
              className="text-center text-lg leading-6 font-semibold text-(--ph-muted)"
            >
              {status}
            </p>
          )}
          <a
            href={routeHref(
              warmup
                ? { name: 'pack', username }
                : next
                  ? routeOf(next.item, username)
                  : { name: 'puzzles', username },
            )}
            className="ph-btn ph-btn-main"
          >
            {warmup ? t('warmup.phoneCta') : next ? t('phone.today.start') : t('phone.today.again')}
          </a>
        </div>
      </main>
    </>
  )
}
