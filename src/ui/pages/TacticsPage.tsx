import { normalizeUsername } from '../../core/api/username'
import { TACTIC_LESSONS } from '../../core/openings/tacticLessons'
import { TACTIC_PROGRESS_KEY } from '../../db/openings'
import { t } from '../../i18n'
import { OpeningTrainer } from '../OpeningTrainer'
import { routeHref } from '../router'

export function TacticsPage({
  username: rawUsername,
  initialGuideId = null,
  initialLineId = null,
}: {
  username: string
  initialGuideId?: string | null
  initialLineId?: string | null
}) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a
          href={routeHref({ name: 'puzzles', username })}
          className="text-sm text-emerald-400 hover:underline"
        >
          ← {t('nav.puzzles')}
        </a>
        <a
          href={routeHref({ name: 'hanging', username, mode: 'reflex' })}
          className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
        >
          ⚡ {t('hanging.tab.reflex')}
        </a>
      </div>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('tactics.title')}</h1>
      </header>
      <OpeningTrainer
        key={`tactics:${initialGuideId ?? 'list'}:${initialLineId ?? ''}`}
        initialGuideId={initialGuideId}
        initialLineId={initialLineId}
        guides={TACTIC_LESSONS}
        progressKey={TACTIC_PROGRESS_KEY}
        introText={t('tactics.guide.intro')}
        backText={t('tactics.guide.back')}
        variationsText={t('tactics.guide.variations')}
        offbookText={t('tactics.guide.offbook')}
        activityCategory="puzzles"
      />
    </div>
  )
}
