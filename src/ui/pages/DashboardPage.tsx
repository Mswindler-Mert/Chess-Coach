import { useEffect, useMemo, useState } from 'react'
import { normalizeUsername } from '../../core/api/username'
import type { TimeClass } from '../../core/games/model'
import {
  blunderTrend,
  bucketFor,
  mainTimeClass,
  PHASES,
  ratingHistory,
  summarize,
  weeklyFocus,
} from '../../core/stats/dashboard'
import type { PeerComparison } from '../../core/stats/peers'
import { isAbortError } from '../../core/util/chunked'
import { loadDashboard, type DashboardData } from '../../db/dashboard'
import { getGameFilter } from '../../db/games'
import { formatNumber, formatPercent, locale, t } from '../../i18n'
import { BarList, ColumnChart, LineChart, StatTile } from '../charts'
import { DiagnosisCard } from '../DiagnosisCard'
import { timeClassLabel } from '../format'
import { dashboardPageCache, filterCacheKey } from '../pageCache'
import { routeHref } from '../router'
import { SkillRadarSection } from '../SkillRadarSection'

const weekFormat = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' })
const monthFormat = new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit' })
const dayFormat = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' })

const fmt1 = (v: number) => formatNumber(v, 1)
const pct = formatPercent

export function DashboardPage({ username: rawUsername }: { username: string }) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return <Dashboard key={username} username={username} />
}

function Dashboard({ username }: { username: string }) {
  const [now] = useState(() => Date.now())
  const [data, setData] = useState<DashboardData | null>(null)
  const [ratingClass, setRatingClass] = useState<TimeClass | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void (async () => {
      const filter = await getGameFilter()
      if (signal.aborted) return
      const cached = dashboardPageCache.get(filterCacheKey(username, filter))
      if (cached) setData(cached)
      const next = await loadDashboard(username, now, { signal })
      if (signal.aborted) return
      dashboardPageCache.set(filterCacheKey(username, next.filter), next)
      setData(next)
    })().catch((error: unknown) => {
      if (!isAbortError(error)) throw error
    })
    return () => controller.abort()
  }, [username, now])

  const stats = useMemo(() => {
    if (!data) return null
    const bucket = bucketFor(data.filter.dateRange)
    return {
      summary: summarize(data.errors),
      bucket,
      trend: blunderTrend(data.errors, bucket),
      focus: weeklyFocus(data.errors, now),
      defaultClass: mainTimeClass(data.games),
    }
  }, [data, now])

  if (!data || !stats) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-slate-400">{t('dashboard.loading')}</p>
      </div>
    )
  }

  const { summary, trend, focus, bucket } = stats
  const ratedClasses = data.filter.timeClasses.filter((tc) =>
    data.games.some((g) => g.rated && g.timeClass === tc),
  )
  const shownClass =
    ratingClass && ratedClasses.includes(ratingClass) ? ratingClass : stats.defaultClass
  const ratings = shownClass ? ratingHistory(data.games, shownClass) : []
  const scope = [
    data.filter.timeClasses.map(timeClassLabel).join(', ') || '—',
    t(`games.range.${data.filter.dateRange}`),
  ].join(' · ')

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t('dashboard.title')}</h1>
        <p className="text-sm text-slate-400">
          {t('dashboard.scope', { scope, analyzed: summary.games, games: data.games.length })}
        </p>
      </header>

      <SkillRadarSection skills={data.skills} fourteenDays={data.fourteenDays} />

      <DiagnosisCard username={username} diagnosis={data.diagnosis} />

      {data.peers.games > 0 && <PeersComparisonCard username={username} peers={data.peers} />}

      {summary.games === 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-300">
          <p>{t('dashboard.empty')}</p>
          <a
            href={routeHref({ name: 'games', username })}
            className="self-start text-emerald-400 hover:underline"
          >
            {t('puzzles.goToGames')}
          </a>
        </div>
      ) : (
        <>
          {focus && (
            <section className="flex flex-col gap-2 rounded-xl border border-emerald-800 bg-emerald-950/30 p-4">
              <h2 className="text-sm text-emerald-300">{t('dashboard.focus.title')}</h2>
              <p className="text-lg font-semibold">
                {focus.kind === 'motif'
                  ? t('dashboard.focus.motif', {
                      motif: t(`motif.${focus.motif}`),
                      errors: focus.errors,
                    })
                  : t('dashboard.focus.phase', {
                      phase: t(`phase.${focus.phase}`),
                      errors: focus.errors,
                    })}
              </p>
              {focus.kind === 'motif' && (
                <p className="text-sm text-slate-300">{t(`motif.desc.${focus.motif}`)}</p>
              )}
              <p className="text-sm text-slate-400">
                {focus.thisWeek ? t('dashboard.focus.week') : t('dashboard.focus.range')}
              </p>
              <a
                href={routeHref({
                  name: 'puzzles',
                  username,
                  focus: focus.kind === 'motif' ? focus.motif : focus.phase,
                })}
                className="grid min-h-10 place-items-center self-start rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                {t('dashboard.focus.practice', {
                  topic:
                    focus.kind === 'motif' ? t(`motif.${focus.motif}`) : t(`phase.${focus.phase}`),
                })}
              </a>
              {focus.kind === 'motif' &&
                (focus.motif === 'hanging-piece' || focus.motif === 'missed-free-piece') && (
                  <a
                    href={routeHref({ name: 'hanging', username })}
                    className="grid min-h-10 place-items-center self-start rounded-lg border border-emerald-600 px-4 text-sm font-semibold text-emerald-200 hover:border-emerald-400"
                  >
                    {t('hanging.practice')}
                  </a>
                )}
            </section>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatTile label={t('dashboard.tile.games')} value={String(summary.games)} />
            <StatTile
              label={t('dashboard.tile.accuracy')}
              value={summary.accuracy === null ? '—' : formatNumber(summary.accuracy, 1)}
            />
            <StatTile label={t('dashboard.tile.blunders')} value={fmt1(summary.blunders)} />
            <StatTile label={t('dashboard.tile.mistakes')} value={fmt1(summary.mistakes)} />
            <StatTile label={t('dashboard.tile.inaccuracies')} value={fmt1(summary.inaccuracies)} />
          </div>

          {trend.length > 0 && (
            <ColumnChart
              title={t('dashboard.trend.title')}
              subtitle={t(bucket === 'week' ? 'dashboard.trend.weekly' : 'dashboard.trend.monthly')}
              valueLabel={t('dashboard.trend.unit')}
              points={trend.map((p) => ({
                label: (bucket === 'week' ? weekFormat : monthFormat).format(p.start),
                value: p.blundersPerGame,
                detail: t('dashboard.games', { count: p.games }),
              }))}
            />
          )}

          {trend.some((p) => p.accuracy !== null) && (
            <ColumnChart
              title={t('dashboard.accuracy.title')}
              subtitle={t(bucket === 'week' ? 'dashboard.trend.weekly' : 'dashboard.trend.monthly')}
              valueLabel={t('dashboard.accuracy.unit')}
              digits={0}
              points={trend
                .filter((p) => p.accuracy !== null)
                .map((p) => ({
                  label: (bucket === 'week' ? weekFormat : monthFormat).format(p.start),
                  value: p.accuracy ?? 0,
                  detail: t('dashboard.games', { count: p.games }),
                }))}
            />
          )}

          {summary.byMotif.length > 0 && (
            <BarList
              title={t('dashboard.motif.title')}
              subtitle={t('dashboard.motif.subtitle')}
              valueHead={t('dashboard.motif.head')}
              format={(v) => String(v)}
              rows={summary.byMotif.map(({ motif, errors }) => ({
                label: t(`motif.${motif}`),
                value: errors,
              }))}
            />
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <BarList
              title={t('dashboard.phase.title')}
              subtitle={t('dashboard.phase.subtitle')}
              valueHead={t('dashboard.phase.head')}
              format={(v) => String(v)}
              rows={PHASES.map((phase) => ({
                label: t(`phase.${phase}`),
                value: summary.byPhase[phase].errors,
                note: pct(summary.byPhase[phase].share),
              }))}
            />
            <BarList
              title={t('dashboard.color.title')}
              subtitle={t('dashboard.color.subtitle')}
              valueHead={t('dashboard.color.head')}
              format={fmt1}
              rows={(['white', 'black'] as const).map((color) => ({
                label: t(`color.${color}`),
                value: summary.byColor[color].errorsPerGame,
                note: t('dashboard.games', { count: summary.byColor[color].games }),
              }))}
            />
          </div>
        </>
      )}

      {ratings.length > 1 && shownClass && (
        <div className="flex flex-col gap-2">
          {ratedClasses.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('games.filter.label')}>
              {ratedClasses.map((tc) => (
                <button
                  key={tc}
                  type="button"
                  aria-pressed={tc === shownClass}
                  onClick={() => setRatingClass(tc)}
                  className={`min-h-9 rounded-full border px-3 text-sm font-medium ${
                    tc === shownClass
                      ? 'border-emerald-500 bg-emerald-600/20 text-emerald-200'
                      : 'border-slate-700 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  {timeClassLabel(tc)}
                </button>
              ))}
            </div>
          )}
          <LineChart
            title={t('dashboard.rating.title', { tempo: timeClassLabel(shownClass) })}
            subtitle={t('dashboard.rating.subtitle', { count: ratings.length })}
            valueLabel={t('dashboard.rating.unit')}
            points={ratings.map((p) => ({ label: dayFormat.format(p.time), value: p.rating }))}
          />
        </div>
      )}

      <p className="text-xs text-slate-500">{t('dashboard.note')}</p>
    </div>
  )
}

function PeersComparisonCard({ username, peers }: { username: string; peers: PeerComparison }) {
  const verdictText = formatPeerVerdict(peers)
  const suggestCheck = peers.verdict === 'hung-worse' || peers.verdict === 'blunders-worse'

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-slate-800 border-t-[3px] border-t-cyan-400 bg-slate-900/95 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-cyan-400 uppercase">
            {t('dashboard.peers.kicker')}
          </p>
          <h2 className="text-base font-bold text-slate-100">{t('dashboard.peers.title')}</h2>
          <p className="text-xs text-slate-400">
            {t('dashboard.peers.subtitle', { count: peers.games })}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <PeerMetricTile
          label={t('dashboard.peers.blunders')}
          youText={fmt1(peers.you.blundersPerGame)}
          oppText={fmt1(peers.opponents.blundersPerGame)}
          delta={peers.blunderDelta}
          higherIsBetter={false}
          formatDelta={(d) => `${d > 0 ? '+' : ''}${fmt1(d)}`}
        />
        <PeerMetricTile
          label={t('dashboard.peers.hung')}
          youText={fmt1(peers.you.hungPerGame)}
          oppText={fmt1(peers.opponents.hungPerGame)}
          delta={peers.hungDelta}
          higherIsBetter={false}
          formatDelta={(d) => `${d > 0 ? '+' : ''}${fmt1(d)}`}
        />
        <PeerMetricTile
          label={t('dashboard.peers.accuracy')}
          youText={peers.you.accuracy !== null ? fmt1(peers.you.accuracy) : '—'}
          oppText={peers.opponents.accuracy !== null ? fmt1(peers.opponents.accuracy) : '—'}
          delta={peers.accuracyDelta}
          higherIsBetter
          formatDelta={(d) => `${d > 0 ? '+' : ''}${fmt1(d)}`}
        />
      </div>

      {verdictText && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/65 px-4 py-3">
          <p className="text-sm text-slate-200">{verdictText}</p>
          {suggestCheck && (
            <a
              href={routeHref({ name: 'hanging', username, mode: 'check' })}
              className="shrink-0 text-xs font-semibold text-cyan-300 hover:underline"
            >
              {t('dashboard.peers.practiceCheck')} →
            </a>
          )}
        </div>
      )}
    </section>
  )
}

function PeerMetricTile({
  label,
  youText,
  oppText,
  delta,
  higherIsBetter,
  formatDelta,
}: {
  label: string
  youText: string
  oppText: string
  delta: number | null
  higherIsBetter: boolean
  formatDelta: (delta: number) => string
}) {
  const isNeutral = delta === null || Math.abs(delta) < 0.05
  const better = delta !== null && !isNeutral && (higherIsBetter ? delta > 0 : delta < 0)
  const badgeClass = isNeutral
    ? 'bg-slate-800 text-slate-300'
    : better
      ? 'bg-emerald-500/20 text-emerald-300'
      : 'bg-rose-500/20 text-rose-300'

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-800/80 bg-slate-950/65 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-300">{label}</span>
        <span
          className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${badgeClass}`}
        >
          {delta === null ? '—' : formatDelta(delta)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <div>
          <p className="text-[11px] text-slate-400">{t('dashboard.peers.you')}</p>
          <p className="font-mono text-xl font-bold text-slate-100 tabular-nums">{youText}</p>
        </div>
        <div>
          <p className="text-[11px] text-slate-400">{t('dashboard.peers.opponents')}</p>
          <p className="font-mono text-xl font-bold text-slate-400 tabular-nums">{oppText}</p>
        </div>
      </div>
    </div>
  )
}

function formatPeerVerdict(peers: PeerComparison): string | null {
  switch (peers.verdict) {
    case 'hung-worse':
      return t('dashboard.peers.verdict.hungWorse', {
        opp: fmt1(peers.opponents.hungPerGame),
        you: fmt1(peers.you.hungPerGame),
      })
    case 'blunders-worse':
      return t('dashboard.peers.verdict.blundersWorse', {
        opp: fmt1(peers.opponents.blundersPerGame),
        you: fmt1(peers.you.blundersPerGame),
      })
    case 'accuracy-worse':
      return t('dashboard.peers.verdict.accuracyWorse', {
        opp: peers.opponents.accuracy !== null ? fmt1(peers.opponents.accuracy) : '—',
        you: peers.you.accuracy !== null ? fmt1(peers.you.accuracy) : '—',
      })
    case 'hung-better':
      return t('dashboard.peers.verdict.hungBetter', {
        opp: fmt1(peers.opponents.hungPerGame),
        you: fmt1(peers.you.hungPerGame),
      })
    case 'ahead':
      return t('dashboard.peers.verdict.ahead')
    case 'even':
      return t('dashboard.peers.verdict.even', {
        you: fmt1(peers.you.hungPerGame),
        opp: fmt1(peers.opponents.hungPerGame),
      })
    case null:
      return null
  }
}
