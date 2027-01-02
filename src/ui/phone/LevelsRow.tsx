import { levelOf } from '../../core/levels/levels'
import { OPENING_LINES_TOTAL } from '../../core/openings/counts'
import { t } from '../../i18n'
import { routeHref, type Route } from '../router'
import { useLevels } from '../useLevels'

/** Today screen: the three sections in one row, each opening its own page. */
export function LevelsRow({ username }: { username: string }) {
  const levels = useLevels(username)
  const tiles: { route: Route; name: string; value: string | null }[] = [
    {
      route: { name: 'pack', username },
      name: t('levels.puzzles'),
      value: levels && t('levels.level', { level: levelOf(levels.puzzles.solved).level }),
    },
    {
      route: { name: 'endgames', username },
      name: t('levels.endgame'),
      value: levels && t('levels.level', { level: levelOf(levels.endgame.solved).level }),
    },
    {
      route: { name: 'openings', username },
      name: t('levels.opening'),
      value: levels && `${levels.openingLines}/${OPENING_LINES_TOTAL}`,
    },
  ]
  return (
    <ul aria-label={t('levels.title')} className="grid grid-cols-3 gap-2.5">
      {tiles.map(({ route, name, value }) => (
        <li key={name}>
          <a
            href={routeHref(route)}
            className="flex min-h-[56px] flex-col items-center justify-center rounded-[18px] bg-(--ph-card) px-1 shadow-[0_5px_0_var(--ph-shadow)]"
          >
            <span className="text-lg leading-6 font-extrabold whitespace-nowrap tabular-nums">
              {value ?? '…'}
            </span>
            <span className="text-sm leading-[18px] font-semibold text-(--ph-muted)">{name}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
