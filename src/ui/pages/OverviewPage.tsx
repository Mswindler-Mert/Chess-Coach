import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { normalizeUsername } from '../../core/api/username'
import { applyGameFilter } from '../../core/games/filter'
import { opponentOf, type Game } from '../../core/games/model'
import { summarize, type DashboardSummary } from '../../core/stats/dashboard'
import type { PlayerDiagnosis } from '../../core/stats/diagnosis'
import type { FourteenDayComparison, SkillRadarReport } from '../../core/stats/skills'
import {
  DAILY_GOAL,
  dayKey,
  needsWarmup,
  type ActivityLog,
  type PlanItem,
} from '../../core/training/daily'
import { buildHeatmap, type HeatLevel } from '../../core/training/heatmap'
import { isAbortError } from '../../core/util/chunked'
import { listAnalysisSummaries, type AnalysisSummary } from '../../db/analyses'
import {
  getActivityLog,
  loadDailyPlan,
  loadDailyProgress,
  type DailyProgress,
} from '../../db/daily'
import { loadDashboard } from '../../db/dashboard'
import { getGameFilter, listGames, setLastUsername, syncUserGames } from '../../db/games'
import { analysisRunner } from '../../engine/runner'
import { formatNumber, formatPercent, t } from '../../i18n'
import { ErrorChips } from '../analysis'
import { useAnalysisRunner } from '../analysisStyles'
import { autoAnalyzeAfterSync } from '../background'
import { DiagnosisCard } from '../DiagnosisCard'
import { formatDate, outcomeStyles, timeClassLabel } from '../format'
import { filterCacheKey, overviewPageCache } from '../pageCache'
import { routeHref, type Route } from '../router'
import { SkillRadarSection } from '../SkillRadarSection'
import { formatErrorPattern } from '../moveText'
import { LessonSuggestionCard } from '../LessonSuggestionCard'
import { LevelsCard } from '../Levels'
import type { ErrorPattern } from '../../core/training/errorPatterns'

export interface OverviewBundle {
  progress: DailyProgress
  /** `null` while the daily plan (puzzles, drills) is still loading. */
  plan: PlanItem[] | null
  log: ActivityLog
  dashboard: DashboardSummary
  diagnosis: PlayerDiagnosis
  skills: SkillRadarReport
  fourteenDays: FourteenDayComparison
  recentGames: Game[]
  summaries: Map<string, AnalysisSummary>
  pendingPuzzles: number | null
  /** Repeating mistakes; `null` while the daily plan is loading. */
  patterns: ErrorPattern[] | null
}

const HEAT_CLASSES: Record<HeatLevel, string> = {
  0: 'bg-slate-800/80',
  1: 'bg-emerald-900',
  2: 'bg-emerald-700',
  3: 'bg-emerald-500',
  4: 'bg-emerald-400',
}

export function OverviewPage({ username: rawUsername }: { username: string }) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return <OverviewCockpit key={username} username={username} />
}

function OverviewCockpit({ username }: { username: string }) {
  const [now, setNow] = useState(() => Date.now())
  const [bundle, setBundle] = useState<OverviewBundle | null>(null)
  const [syncing, setSyncing] = useState(true)
  const runner = useAnalysisRunner()
  const analyzing = runner.status === 'running' && runner.username === username

  const reloadRef = useRef<() => Promise<void>>(() => Promise.resolve())
  const mountedRef = useRef(true)

  const refreshDayIfChanged = useCallback(() => {
    const current = Date.now()
    setNow((prev) => (dayKey(new Date(prev)) === dayKey(new Date(current)) ? prev : current))
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let inFlight = false
    let pending = false
    let didPrimeFromCache = false

    const loadOnce = async () => {
      const filter = await getGameFilter()
      if (signal.aborted) return
      const cacheKey = filterCacheKey(username, filter)
      if (!didPrimeFromCache) {
        didPrimeFromCache = true
        const cached = overviewPageCache.get(cacheKey)
        if (cached) setBundle((prev) => prev ?? cached)
      }
      // Phase 1: everything but the daily plan, so the page draws as soon as the dashboard is in.
      const [allGames, log, dashData, summaries, progress] = await Promise.all([
        listGames(username),
        getActivityLog(),
        loadDashboard(username, now, { signal }),
        listAnalysisSummaries(username, { signal }),
        loadDailyProgress(now),
      ])
      if (signal.aborted) return
      const visible = applyGameFilter(allGames, filter, now)
      const base = {
        progress,
        log,
        dashboard: summarize(dashData.errors),
        diagnosis: dashData.diagnosis,
        skills: dashData.skills,
        fourteenDays: dashData.fourteenDays,
        recentGames: visible.slice(0, 5),
        summaries,
      }
      // Keep the plan already on screen (from the page cache or a previous load) until the new one is in.
      setBundle((prev) => ({
        ...base,
        plan: prev?.plan ?? null,
        pendingPuzzles: prev?.pendingPuzzles ?? null,
        patterns: prev?.patterns ?? null,
      }))

      // Phase 2: the daily plan (puzzles and hanging drills; the slow part on a first fill).
      const daily = await loadDailyPlan(username, now, filter, { signal })
      if (signal.aborted) return
      const puzzleItem = daily.plan.find((i) => i.kind === 'puzzles')
      const nextBundle: OverviewBundle = {
        ...base,
        plan: daily.plan,
        pendingPuzzles: puzzleItem?.kind === 'puzzles' ? puzzleItem.count : 0,
        patterns: daily.patterns,
      }
      overviewPageCache.set(filterCacheKey(username, dashData.filter), nextBundle)
      setBundle(nextBundle)
    }

    const scheduleLoad = async () => {
      if (inFlight) {
        pending = true
        return
      }
      inFlight = true
      try {
        do {
          pending = false
          await loadOnce()
        } while (pending && !signal.aborted)
      } catch (error) {
        if (!isAbortError(error)) throw error
      } finally {
        inFlight = false
      }
    }

    reloadRef.current = scheduleLoad
    void scheduleLoad()

    const unsubscribe = analysisRunner.onSavedThrottled(() => void scheduleLoad())
    return () => {
      controller.abort()
      unsubscribe()
      reloadRef.current = () => Promise.resolve()
    }
  }, [username, now])

  useEffect(() => {
    mountedRef.current = true
    syncUserGames(username)
      .then(async () => {
        await setLastUsername(username)
        if (mountedRef.current) await reloadRef.current()
      })
      .catch(() => {
        // Offline or API error: still display cached data.
      })
      .finally(() => {
        if (mountedRef.current) setSyncing(false)
        void autoAnalyzeAfterSync(username)
      })
    return () => {
      mountedRef.current = false
    }
  }, [username])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshDayIfChanged()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [refreshDayIfChanged])

  const heatmap = useMemo(
    () => (bundle ? buildHeatmap(bundle.log, new Date(now), 16, DAILY_GOAL) : null),
    [bundle, now],
  )

  if (!bundle || !heatmap) {
    return <p className="text-slate-400">{t('app.loading')}</p>
  }

  const {
    progress,
    plan,
    dashboard,
    diagnosis,
    skills,
    fourteenDays,
    recentGames,
    summaries,
    pendingPuzzles,
    patterns,
  } = bundle
  const topPattern = patterns?.[0] ?? null
  const { streak } = progress
  const doneToday = streak.today
  const goalPct = Math.min(1, doneToday / DAILY_GOAL)
  const leftToday = Math.max(0, DAILY_GOAL - doneToday)
  const firstItem = plan?.[0]
  const topMotifs = dashboard.byMotif.filter((m) => m.errors > 0).slice(0, 5)
  const maxMotif = topMotifs[0]?.errors ?? 1
  const tierKey =
    streak.current >= 7
      ? 'overview.heatmap.tierMaster'
      : streak.current >= 3
        ? 'overview.heatmap.tierSteady'
        : 'overview.heatmap.tierStart'
  const weakness = pickBiggestWeakness(diagnosis, topMotifs, username)
  const compactWeeks = heatmap.weeks.slice(-12)

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="font-mono text-[11px] font-semibold tracking-[0.16em] text-emerald-400 uppercase">
            {t('overview.kicker')}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
            {t('overview.title')}
          </h1>
        </div>
        <button
          type="button"
          disabled={syncing}
          onClick={() => {
            setSyncing(true)
            refreshDayIfChanged()
            void syncUserGames(username)
              .then(() => reloadRef.current())
              .catch(() => undefined)
              .finally(() => {
                if (mountedRef.current) setSyncing(false)
              })
          }}
          className="min-h-9 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white disabled:opacity-50"
        >
          {syncing ? '↻ …' : `↻ ${t('sync.refresh')}`}
        </button>
      </header>

      {/* Block 1: What to do today — goal ring + coach's single recommendation + big Start CTA */}
      <section className="grid items-center gap-5 rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/25 sm:p-6 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {t('overview.todayLabel')}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase ${
                analyzing
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                  : 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/40'
              }`}
            >
              {analyzing ? t('overview.statusAnalyzing') : t('overview.statusReady')}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-4xl font-bold tracking-tight text-slate-100 tabular-nums sm:text-5xl">
                {String(doneToday).padStart(2, '0')}
                <span className="text-2xl text-slate-500 sm:text-3xl">/{DAILY_GOAL}</span>
              </span>
            </div>
            <p className="text-sm font-medium text-lime-400">
              {leftToday === 0
                ? t('overview.goalReachedShort')
                : t('overview.remaining', { left: leftToday })}
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-slate-800/90 bg-slate-950/75 p-4">
            <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              {t('overview.coachBox')}
            </span>
            {needsWarmup(plan ?? [], syncing || analyzing) && summaries.size < 2 ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-0.5">
                  <p className="text-base font-semibold text-slate-100">{t('warmup.title')}</p>
                  <p role="status" className="text-sm text-slate-400">
                    {t('warmup.text')}
                  </p>
                </div>
                <a
                  href={routeHref({ name: 'pack', username })}
                  className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-500 sm:text-base"
                >
                  {t('warmup.cta')} →
                </a>
              </div>
            ) : plan === null ? (
              <p className="text-sm text-slate-500">{t('app.loading')}</p>
            ) : firstItem ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-base font-semibold text-slate-100">{labelFor(firstItem)}</p>
                <a
                  href={routeHref(routeFor(firstItem, username))}
                  className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-500 sm:text-base"
                >
                  {t('overview.startNow')} →
                </a>
              </div>
            ) : (
              <p className="text-sm text-slate-400">{t('daily.empty')}</p>
            )}
          </div>
        </div>

        <div
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border px-6 py-5"
          style={{
            backgroundColor: 'var(--goal-bg)',
            borderColor: 'var(--goal-border)',
          }}
        >
          <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-200/80 uppercase">
            {t('overview.goalHeader')}
          </span>
          <GoalRing share={goalPct} />
          <span className="text-xs text-slate-200/80">
            {t('overview.goalTarget', { goal: DAILY_GOAL })}
          </span>
        </div>
      </section>

      <LevelsCard username={username} />

      <LessonSuggestionCard username={username} now={now} />

      {/* Block 2: Biggest weakness — one clear sentence + targeted drill CTA */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 border-l-[3px] border-l-rose-400 bg-slate-900/95 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[11px] font-semibold tracking-[0.14em] text-rose-300 uppercase">
            {t('overview.weakness.kicker')}
          </span>
          <p className="text-sm leading-relaxed font-medium text-slate-100 sm:text-base">
            {weakness.sentence}
          </p>
          {topPattern && (
            <a
              href={routeHref({
                name: 'puzzles',
                username,
                focus: topPattern.signature.motif ?? undefined,
              })}
              className="mt-1 flex flex-col gap-0.5 rounded-xl border border-violet-500/40 bg-violet-950/30 px-3 py-2 transition-colors hover:border-violet-400"
            >
              <span className="text-sm font-bold text-violet-200">
                🔁 {t('overview.pattern.title', { count: topPattern.count })}
              </span>
              <span className="text-sm text-slate-200">
                {formatErrorPattern(topPattern).detail}
              </span>
            </a>
          )}
        </div>
        <a
          href={routeHref(weakness.route)}
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 text-sm font-semibold text-rose-100 transition-colors hover:border-rose-400 hover:bg-rose-500/25"
        >
          {weakness.ctaLabel}
        </a>
      </section>

      {/* Block 3: Compact streak & recent heatmap */}
      <section className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/95 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-100">{t('overview.heatmap.title')}</h2>
            <span className="rounded-md bg-lime-500/20 px-2 py-0.5 text-xs font-semibold text-lime-300">
              {t(tierKey)}
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-mono text-2xl font-bold text-white tabular-nums">
              {t('overview.streakDays', { days: streak.current })}
            </span>
            <span className="text-xs text-slate-400">
              {t('overview.bestStreak', { days: streak.best })}
            </span>
            <span className="font-mono text-xs text-slate-400">
              · {t('overview.heatmap.last7', { count: heatmap.last7Days })}
            </span>
          </div>
          {streak.rested && <p className="text-sm text-lime-300">{t('daily.rested')}</p>}
        </div>

        <div className="overflow-x-auto pb-0.5">
          <div className="inline-grid grid-flow-col gap-1">
            {compactWeeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1">
                {week.map((cell) => (
                  <div
                    key={cell.date}
                    title={t('overview.heatmap.cell', { date: cell.date, count: cell.count })}
                    className={`size-3 rounded-[3px] sm:size-3.5 ${
                      cell.isFuture ? 'bg-slate-900/40 opacity-40' : HEAT_CLASSES[cell.level]
                    } ${cell.isToday ? 'ring-1 ring-slate-100' : ''}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Collapsible details: all deeper widgets stay accessible without cluttering first glance */}
      <details className="group rounded-2xl border border-slate-800 bg-slate-900/60">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-slate-900/90">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-slate-100">
              {t('overview.moreDetails')}
            </span>
            <span className="text-xs text-slate-400">{t('overview.moreDetailsHint')}</span>
          </div>
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-lg border border-slate-800 bg-slate-950/70 text-slate-300 transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </summary>

        <div className="flex flex-col gap-5 border-t border-slate-800/80 p-4 sm:p-5">
          {/* Daily 3-part loop + extra plan suggestions */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono font-bold tracking-wider text-slate-300 uppercase">
                {t('overview.dailyProgress.title')}
              </span>
              <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                {progress.breakdown.allDone
                  ? `✓ ${t('overview.dailyProgress.complete')}`
                  : formatPercent(progress.breakdown.share)}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-teal-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${Math.max(4, Math.round(progress.breakdown.share * 100))}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-0.5 text-xs">
              <a
                href={routeHref({ name: 'puzzles', username })}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 transition-colors hover:border-orange-400/60"
              >
                <span className="text-slate-300">{t('overview.dailyProgress.puzzles')}</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    progress.breakdown.counts.puzzles >= progress.breakdown.goals.puzzles
                      ? 'text-emerald-300'
                      : 'text-orange-300'
                  }`}
                >
                  {Math.min(progress.breakdown.counts.puzzles, progress.breakdown.goals.puzzles)}/
                  {progress.breakdown.goals.puzzles}
                </span>
              </a>
              <a
                href={routeHref({ name: 'openings', username })}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 transition-colors hover:border-teal-400/60"
              >
                <span className="text-slate-300">{t('overview.dailyProgress.openings')}</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    progress.breakdown.counts.openings >= progress.breakdown.goals.openings
                      ? 'text-emerald-300'
                      : 'text-teal-300'
                  }`}
                >
                  {Math.min(progress.breakdown.counts.openings, progress.breakdown.goals.openings)}/
                  {progress.breakdown.goals.openings}
                </span>
              </a>
              <a
                href={routeHref({ name: 'rivals', username, tab: 'nemesis' })}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 transition-colors hover:border-fuchsia-400/60"
              >
                <span className="text-slate-300">{t('overview.dailyProgress.sparring')}</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    progress.breakdown.counts.sparring >= progress.breakdown.goals.sparring
                      ? 'text-emerald-300'
                      : 'text-fuchsia-300'
                  }`}
                >
                  {Math.min(progress.breakdown.counts.sparring, progress.breakdown.goals.sparring)}/
                  {progress.breakdown.goals.sparring}
                </span>
              </a>
            </div>
            {plan && plan.length > 1 && (
              <div className="flex flex-wrap gap-1.5 border-t border-slate-800/80 pt-2.5">
                {plan.slice(1).map((item) => (
                  <a
                    key={item.kind}
                    href={routeHref(routeFor(item, username))}
                    className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-emerald-500/60 hover:text-white"
                  >
                    {labelFor(item)} →
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* 3 KPI Cards */}
          <section className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 rounded-2xl border border-slate-800 border-t-[3px] border-t-sky-400 bg-slate-900/95 p-4">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                {t('overview.kpi.accuracy')}
              </span>
              <span className="font-mono text-3xl font-bold text-slate-100 tabular-nums">
                {dashboard.accuracy !== null ? formatNumber(dashboard.accuracy, 1) : '—'}
              </span>
              <span className="text-xs text-slate-400">
                {t('overview.kpi.accuracySub', { analyzed: dashboard.games })}
              </span>
            </div>

            <div className="flex flex-col gap-1.5 rounded-2xl border border-slate-800 border-t-[3px] border-t-lime-400 bg-slate-900/95 p-4">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                {t('overview.kpi.goalDays')}
              </span>
              <span className="font-mono text-3xl font-bold text-slate-100 tabular-nums">
                {heatmap.goalDays}
              </span>
              <span className="text-xs text-slate-400">
                {t('overview.kpi.activeDays', { active: heatmap.activeDays })}
              </span>
            </div>

            <a
              href={routeHref({ name: 'puzzles', username })}
              className="group/kpi flex flex-col gap-1.5 rounded-2xl border border-emerald-800/80 border-t-[3px] border-t-emerald-500 bg-emerald-950/55 p-4 transition-colors hover:border-emerald-500 hover:bg-emerald-950/75"
            >
              <span className="font-mono text-[10px] font-semibold tracking-wider text-emerald-200/80 uppercase">
                {t('overview.kpi.pending')}
              </span>
              <span className="font-mono text-3xl font-bold text-white tabular-nums">
                {pendingPuzzles ?? '…'}
              </span>
              <span className="text-xs font-medium text-emerald-300 group-hover/kpi:text-emerald-200">
                {t('overview.kpi.pendingAction')}
              </span>
            </a>
          </section>

          {/* 6-Axis Skill Radar + 14-Day Comparison */}
          <SkillRadarSection skills={skills} fourteenDays={fourteenDays} />

          {/* Personal Diagnosis Report */}
          <DiagnosisCard username={username} diagnosis={diagnosis} />

          {/* Where Mistakes Come From + Recent Games */}
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-100">{t('overview.motifs.title')}</h2>
                <a
                  href={routeHref({ name: 'dashboard', username })}
                  className="text-xs font-medium text-emerald-400 hover:underline"
                >
                  {t('nav.dashboard')} →
                </a>
              </div>
              {topMotifs.length === 0 ? (
                <p className="text-sm text-slate-400">{t('overview.motifs.empty')}</p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {topMotifs.map((m) => (
                    <li key={m.motif}>
                      <a
                        href={routeHref({ name: 'puzzles', username, focus: m.motif })}
                        className="group/motif flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200 group-hover/motif:text-emerald-300">
                            {t(`motif.${m.motif}`)}
                          </span>
                          <span className="font-mono text-slate-400 tabular-nums">{m.errors}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all group-hover/motif:bg-emerald-400"
                            style={{ width: `${Math.max(8, (m.errors / maxMotif) * 100)}%` }}
                          />
                        </div>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-100">{t('overview.recent.title')}</h2>
                <a
                  href={routeHref({ name: 'games', username })}
                  className="text-xs font-medium text-emerald-400 hover:underline"
                >
                  {t('overview.recent.all')}
                </a>
              </div>
              {recentGames.length === 0 ? (
                <p className="text-sm text-slate-400">{t('games.empty')}</p>
              ) : (
                <ul className="divide-y divide-slate-800/80">
                  {recentGames.map((game) => {
                    const opp = opponentOf(game)
                    const summary = summaries.get(game.id)
                    return (
                      <li key={game.id}>
                        <a
                          href={routeHref({ name: 'game', username, id: game.id })}
                          className="flex items-center gap-3 py-2.5 transition-colors hover:bg-slate-800/30"
                        >
                          <span
                            className={`grid size-7 shrink-0 place-items-center rounded-md text-xs font-bold ${outcomeStyles[game.outcome]}`}
                          >
                            {t(`outcome.short.${game.outcome}`)}
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm font-medium text-slate-100">
                              {opp.username}{' '}
                              <span className="text-xs text-slate-400">({opp.rating})</span>
                            </span>
                            <span className="text-xs text-slate-400">
                              {timeClassLabel(game.timeClass)} · {formatDate(game.endTime)}
                            </span>
                          </div>
                          {summary && (
                            <div className="flex shrink-0 flex-col items-end gap-0.5">
                              {summary.accuracy[game.userColor] !== null && (
                                <span className="font-mono text-xs font-semibold text-slate-200 tabular-nums">
                                  {formatNumber(summary.accuracy[game.userColor] ?? 0, 0)}%
                                </span>
                              )}
                              <ErrorChips counts={summary.counts[game.userColor]} />
                            </div>
                          )}
                        </a>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      </details>
    </div>
  )
}

function GoalRing({ share }: { share: number }) {
  const clamped = Math.max(0, Math.min(1, share))
  const r = 52
  const circumference = 2 * Math.PI * r
  const offset = circumference * (1 - clamped)
  return (
    <div className="relative grid size-36 place-items-center">
      <svg viewBox="0 0 132 132" className="size-full -rotate-90">
        <circle
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke="rgba(255, 255, 255, 0.16)"
          strokeWidth="12"
        />
        <circle
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke="var(--goal-ring)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-2xl font-bold text-white tabular-nums">
          {formatPercent(clamped)}
        </span>
        <span className="text-[11px] text-slate-200/80">{t('overview.completed')}</span>
      </div>
    </div>
  )
}

function routeFor(item: PlanItem, username: string): Route {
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
      return item.ply
        ? { name: 'game', username, id: item.gameId, ply: item.ply }
        : { name: 'game', username, id: item.gameId }
  }
}

function labelFor(item: PlanItem): string {
  switch (item.kind) {
    case 'puzzles':
      return item.due > 0
        ? t('daily.item.puzzlesDue', { count: item.count, due: item.due })
        : t('daily.item.puzzles', { count: item.count })
    case 'hanging':
      return t('daily.item.hanging', { count: item.count })
    case 'mates':
      return t('daily.item.mates', { count: item.count })
    case 'endgame':
      return t('daily.item.endgame', {
        lesson: t(`endgame.lesson.${item.lessonId}` as Parameters<typeof t>[0]),
      })
    case 'review':
      return t('daily.item.review')
  }
}

interface WeaknessCallout {
  sentence: string
  ctaLabel: string
  route: Route
}

function pickBiggestWeakness(
  diagnosis: PlayerDiagnosis,
  topMotifs: DashboardSummary['byMotif'],
  username: string,
): WeaknessCallout {
  const worstHung = diagnosis.hungPieces[0]
  if (diagnosis.worstPiece && worstHung && worstHung.count > 0) {
    return {
      sentence: t('overview.weakness.hungPiece', {
        piece: t(`diagnosis.piece.${diagnosis.worstPiece}`),
        count: worstHung.count,
      }),
      ctaLabel: t('overview.weakness.ctaHanging'),
      route: { name: 'hanging', username },
    }
  }

  const topMotif = topMotifs[0]
  if (topMotif && topMotif.errors > 0) {
    const isHangingMotif =
      topMotif.motif === 'hanging-piece' || topMotif.motif === 'missed-free-piece'
    return {
      sentence: t('overview.weakness.motif', {
        motif: t(`motif.${topMotif.motif}`),
        count: topMotif.errors,
      }),
      ctaLabel: isHangingMotif
        ? t('overview.weakness.ctaHanging')
        : t('overview.weakness.ctaPuzzles'),
      route: isHangingMotif
        ? { name: 'hanging', username }
        : { name: 'puzzles', username, focus: topMotif.motif },
    }
  }

  if (diagnosis.worstBucket && diagnosis.totalErrors > 0) {
    const bucketObj = diagnosis.collapseBuckets.find((b) => b.range === diagnosis.worstBucket)
    if (bucketObj) {
      return {
        sentence: t(`diagnosis.collapse.verdict.${diagnosis.worstBucket}`, {
          share: formatPercent(bucketObj.share),
        }),
        ctaLabel: t('overview.weakness.ctaPuzzles'),
        route: { name: 'puzzles', username },
      }
    }
  }

  return {
    sentence: t('overview.weakness.empty'),
    ctaLabel: t('overview.weakness.ctaGames'),
    route: { name: 'games', username },
  }
}
