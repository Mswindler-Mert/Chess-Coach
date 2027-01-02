import { levelOf, SOLVES_PER_LEVEL } from '../core/levels/levels'
import { OPENING_LINES_TOTAL } from '../core/openings/counts'
import type { PackStats } from '../core/pack/session'
import { t } from '../i18n'
import { ProgressBar } from './analysis'
import { routeHref, type Route } from './router'
import { useLevels } from './useLevels'

/** Level and rating side by side: the level only goes up, the rating follows the results. */
export function LevelBadge({ stats }: { stats: PackStats }) {
  const { level, into } = levelOf(stats.solved)
  return (
    <div className="flex items-center gap-3">
      <div className="flex min-w-24 flex-col gap-1.5">
        <p className="text-lg leading-none font-bold whitespace-nowrap text-slate-100 tabular-nums">
          {t('levels.level', { level })}
        </p>
        <div title={t('levels.toNext', { left: SOLVES_PER_LEVEL - into })}>
          <ProgressBar value={into / SOLVES_PER_LEVEL} />
        </div>
      </div>
      <p className="text-sm whitespace-nowrap text-slate-400 tabular-nums">
        {t('levels.rating', { rating: stats.rating })}
      </p>
    </div>
  )
}

/** Today page: where the user stands in puzzles, endgames and openings. Each tile opens its section. */
export function LevelsCard({ username }: { username: string }) {
  const levels = useLevels(username)
  const tile = (
    route: Route,
    name: string,
    value: string | null,
    share: number,
    detail: string | null,
  ) => (
    <li>
      <a
        href={routeHref(route)}
        className="flex h-full flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900/95 p-4 transition-colors hover:border-emerald-500/50"
      >
        <span className="text-sm font-medium text-slate-300">{name}</span>
        <span className="text-2xl leading-none font-bold text-slate-100 tabular-nums">
          {value ?? '…'}
        </span>
        <ProgressBar value={share} />
        <span className="min-h-4 text-xs text-slate-400 tabular-nums">{detail}</span>
      </a>
    </li>
  )
  const section = (route: Route, name: string, stats: PackStats | undefined) => {
    const level = stats && levelOf(stats.solved)
    return tile(
      route,
      name,
      level ? t('levels.level', { level: level.level }) : null,
      level ? level.into / SOLVES_PER_LEVEL : 0,
      stats ? t('levels.rating', { rating: stats.rating }) : null,
    )
  }
  return (
    <section aria-label={t('levels.title')}>
      <ul className="grid gap-3 sm:grid-cols-3">
        {section({ name: 'pack', username }, t('levels.puzzles'), levels?.puzzles)}
        {section({ name: 'endgames', username }, t('levels.endgame'), levels?.endgame)}
        {tile(
          { name: 'openings', username },
          t('levels.opening'),
          levels && `${levels.openingLines}/${OPENING_LINES_TOTAL}`,
          levels ? levels.openingLines / OPENING_LINES_TOTAL : 0,
          t('levels.linesKnown'),
        )}
      </ul>
    </section>
  )
}
