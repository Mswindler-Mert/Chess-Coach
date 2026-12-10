import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChessComError } from '../../core/api/chesscom'
import type { SyncProgress } from '../../core/api/sync'
import { accountName, sourceOf } from '../../core/api/source'
import { normalizeUsername } from '../../core/api/username'
import {
  ALL_TIME_CLASSES,
  applyGameFilter,
  countByTimeClass,
  DATE_RANGES,
  filterByDateRange,
  FEW_GAMES_THRESHOLD,
  toggleTimeClass,
  type DateRange,
} from '../../core/games/filter'
import { opponentOf, type Game, type TimeClass } from '../../core/games/model'
import { isAbortError } from '../../core/util/chunked'
import {
  getDateRange,
  getTimeClasses,
  lastSyncedAt,
  listGames,
  setDateRange,
  setLastUsername,
  setTimeClasses,
  syncUserGames,
} from '../../db/games'
import {
  DEPTH_OPTIONS,
  getAnalysisDepth,
  getAutoAnalyze,
  listAnalysisSummaries,
  setAnalysisDepth,
  setAutoAnalyze,
  type AnalysisSummary,
} from '../../db/analyses'
import { analysisRunner } from '../../engine/runner'
import { formatNumber, t, type MessageKey } from '../../i18n'
import { ErrorChips, ProgressBar } from '../analysis'
import { useAnalysisRunner } from '../analysisStyles'
import {
  accountLabel,
  formatDate,
  formatDateTime,
  outcomeStyles,
  timeClassLabel,
  timeControlLabel,
} from '../format'
import { autoAnalyzeAfterSync } from '../background'
import { BackupPanel } from '../BackupPanel'
import { DailyCard } from '../DailyCard'
import { routeHref } from '../router'

const PAGE_SIZE = 50

type SyncState =
  | { status: 'running'; progress: SyncProgress | null }
  | { status: 'done' }
  | { status: 'error'; message: MessageKey }

function errorMessage(error: unknown, username: string): MessageKey {
  if (error instanceof ChessComError) {
    if (error.kind === 'not-found') return `sync.error.notFound.${sourceOf(username)}`
    if (error.kind === 'rate-limited') return 'sync.error.rateLimited'
    if (error.kind === 'network') return 'sync.error.network'
  }
  return 'sync.error.other'
}

export function GamesPage({ username: rawUsername }: { username: string }) {
  const username = normalizeUsername(rawUsername)
  if (!username) {
    return <p className="text-rose-400">{t('home.username.invalid')}</p>
  }
  return <GamesView username={username} />
}

function GamesView({ username }: { username: string }) {
  const [games, setGames] = useState<Game[] | null>(null)
  const [timeClasses, setSelected] = useState<TimeClass[] | null>(null)
  const [dateRange, setRange] = useState<DateRange | null>(null)
  // One reference time per visit, so the list does not shift while it is open.
  const [now] = useState(() => Date.now())
  const [sync, setSync] = useState<SyncState>({ status: 'running', progress: null })
  const [syncedAt, setSyncedAt] = useState<number | null>(null)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [summaries, setSummaries] = useState<Map<string, AnalysisSummary>>(new Map())
  const mountedRef = useRef(true)

  useEffect(() => {
    const controller = new AbortController()
    let inFlight = false
    let pending = false

    const scheduleLoad = async () => {
      if (inFlight) {
        pending = true
        return
      }
      inFlight = true
      try {
        do {
          pending = false
          const next = await listAnalysisSummaries(username, { signal: controller.signal })
          if (!controller.signal.aborted) setSummaries(next)
        } while (pending && !controller.signal.aborted)
      } catch (error) {
        if (!isAbortError(error)) throw error
      } finally {
        inFlight = false
      }
    }

    void scheduleLoad()
    const unsubscribe = analysisRunner.onSavedThrottled(() => void scheduleLoad())
    return () => {
      controller.abort()
      unsubscribe()
    }
  }, [username])

  const reload = useCallback(
    () =>
      Promise.all([listGames(username), lastSyncedAt(username)]).then(([list, at]) => {
        if (!mountedRef.current) return
        setGames(list)
        setSyncedAt(at)
      }),
    [username],
  )

  // State starts as "running", so the first sync on mount needs no synchronous setState.
  const runSync = useCallback(() => {
    syncUserGames(username, (progress) => {
      if (!mountedRef.current) return
      setSync({ status: 'running', progress })
      void reload()
    })
      .then(async () => {
        await setLastUsername(username)
        await reload()
        if (mountedRef.current) setSync({ status: 'done' })
      })
      .catch((error: unknown) => {
        if (mountedRef.current) {
          setSync({ status: 'error', message: errorMessage(error, username) })
        }
      })
      // New (or, offline, already stored) games get analysed if automatic analysis is on.
      .finally(() => void autoAnalyzeAfterSync(username))
  }, [username, reload])

  useEffect(() => {
    mountedRef.current = true
    void getTimeClasses().then((v) => {
      if (mountedRef.current) setSelected(v)
    })
    void getDateRange().then((v) => {
      if (mountedRef.current) setRange(v)
    })
    void reload()
    runSync()
    return () => {
      mountedRef.current = false
    }
  }, [reload, runSync])

  function onRefresh() {
    setSync({ status: 'running', progress: null })
    runSync()
  }

  // Tempo counts follow the date range, so each button says what it would add.
  const counts = useMemo(
    () => countByTimeClass(games && dateRange ? filterByDateRange(games, dateRange, now) : []),
    [games, dateRange, now],
  )
  const visible = useMemo(
    () =>
      games && timeClasses && dateRange
        ? applyGameFilter(games, { timeClasses, dateRange }, now)
        : [],
    [games, timeClasses, dateRange, now],
  )
  const fewGames =
    dateRange !== null &&
    dateRange !== 'all' &&
    visible.length > 0 &&
    visible.length < FEW_GAMES_THRESHOLD

  function onRange(range: DateRange) {
    setRange(range)
    setLimit(PAGE_SIZE)
    // Games that just entered the filter get analysed too (if automatic analysis is on).
    void setDateRange(range).then(() => autoAnalyzeAfterSync(username))
  }

  function onToggle(tc: TimeClass) {
    if (!timeClasses) return
    const next = toggleTimeClass(timeClasses, tc)
    setSelected(next)
    setLimit(PAGE_SIZE)
    void setTimeClasses(next).then(() => autoAnalyzeAfterSync(username))
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">
          {t('games.title', { username: accountLabel(username) })}
        </h1>
        <SyncStatus sync={sync} syncedAt={syncedAt} username={username} onRefresh={onRefresh} />
      </header>

      {games && games.length > 0 && timeClasses && dateRange && (
        <DailyCard username={username} filter={{ timeClasses, dateRange }} />
      )}

      <section className="flex flex-col gap-4 rounded-xl border border-slate-800/90 bg-slate-900/70 p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-xs font-medium tracking-wide text-slate-400 uppercase">
              {t('games.filter.label')}
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {ALL_TIME_CLASSES.map((tc) => {
                const active = timeClasses?.includes(tc) ?? false
                return (
                  <button
                    key={tc}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggle(tc)}
                    className={`min-h-9 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                      active
                        ? 'border-emerald-500/80 bg-emerald-600/20 text-emerald-200'
                        : 'border-slate-700/80 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {timeClassLabel(tc)} <span className="opacity-70">{counts[tc]}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-xs font-medium tracking-wide text-slate-400 uppercase">
              {t('games.range.label')}
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {DATE_RANGES.map((range) => {
                const active = dateRange === range
                return (
                  <button
                    key={range}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onRange(range)}
                    className={`min-h-9 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                      active
                        ? 'border-emerald-500/80 bg-emerald-600/20 text-emerald-200'
                        : 'border-slate-700/80 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {t(`games.range.${range}`)}
                  </button>
                )
              })}
            </div>
          </fieldset>
        </div>

        {fewGames && (
          <p className="text-sm text-amber-300" role="note">
            {t('games.range.fewGames')}
          </p>
        )}

        {games && timeClasses && dateRange && (
          <div className="border-t border-slate-800/80 pt-3">
            <AnalysisPanel
              username={username}
              games={games}
              eligible={visible}
              summaries={summaries}
            />
          </div>
        )}
      </section>

      {games && (
        <p className="text-sm text-slate-400">
          {t('games.count', { shown: visible.length, total: games.length })}
        </p>
      )}

      {games && visible.length === 0 && sync.status !== 'running' && (
        <p className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-300">
          {games.length === 0 ? t('games.empty') : t('games.emptyFiltered')}
        </p>
      )}

      {visible.length > 0 && (
        <ul className="divide-y divide-slate-800/70 overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/45">
          {visible.slice(0, limit).map((game) => (
            <li key={game.id}>
              <GameRow game={game} username={username} summary={summaries.get(game.id)} />
            </li>
          ))}
        </ul>
      )}

      {visible.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE_SIZE)}
          className="min-h-11 rounded-lg border border-slate-700 text-slate-200 hover:border-slate-500"
        >
          {t('games.showMore')}
        </button>
      )}

      <BackupPanel onImported={() => window.location.reload()} />
    </div>
  )
}

function SyncStatus({
  sync,
  syncedAt,
  username,
  onRefresh,
}: {
  sync: SyncState
  syncedAt: number | null
  username: string
  onRefresh: () => void
}) {
  if (sync.status === 'running') {
    const { progress } = sync
    const pct = progress && progress.total > 0 ? (progress.done / progress.total) * 100 : 0
    return (
      <div className="flex flex-col gap-2" role="status">
        <p className="text-sm text-slate-300">
          {t(`sync.running.${sourceOf(username)}`)}{' '}
          {progress && progress.total > 0 && (
            <span className="text-slate-400">{t('sync.progress', { ...progress })}</span>
          )}
          {progress && progress.total === 0 && progress.done > 0 && (
            <span className="text-slate-400">
              {t('sync.progressGames', { done: progress.done })}
            </span>
          )}
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {sync.status === 'error' ? (
        <p className="text-rose-400" role="alert">
          {t(sync.message, { username: accountName(username) })}
        </p>
      ) : (
        <p className="text-slate-400">
          {t('sync.upToDate')}{' '}
          {syncedAt !== null && t('sync.lastSynced', { time: formatDateTime(syncedAt) })}
        </p>
      )}
      <button
        type="button"
        onClick={onRefresh}
        className="text-emerald-400 underline-offset-2 hover:underline"
      >
        {t('sync.refresh')}
      </button>
    </div>
  )
}

function AnalysisPanel({
  username,
  games,
  eligible,
  summaries,
}: {
  username: string
  games: Game[]
  /** Games in the selected tempos: the ones analysis covers. */
  eligible: Game[]
  summaries: Map<string, AnalysisSummary>
}) {
  const runner = useAnalysisRunner()
  const [depth, setDepth] = useState<number | null>(null)
  const [auto, setAuto] = useState<boolean | null>(null)
  useEffect(() => {
    void getAutoAnalyze().then(setAuto)
  }, [])
  useEffect(() => {
    void getAnalysisDepth().then(setDepth)
  }, [])

  const analyzed = eligible.filter((g) => summaries.has(g.id)).length
  const running = runner.status === 'running' && runner.username === username
  const current = running ? runner.current : null
  const currentGame = current ? games.find((g) => g.id === current.gameId) : undefined
  const allDone = analyzed === eligible.length

  function onDepth(value: number) {
    setDepth(value)
    void setAnalysisDepth(value)
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold text-slate-200">{t('analysis.title')}</h2>
          <p className="text-xs text-slate-400">
            {allDone && eligible.length > 0
              ? t('analysis.allDone')
              : t('analysis.progress', { analyzed, total: eligible.length })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {running ? (
            <button
              type="button"
              onClick={() => analysisRunner.pause()}
              className="min-h-9 rounded-lg border border-slate-600 px-3.5 text-sm font-medium transition-colors hover:border-slate-400"
            >
              {t('analysis.pause')}
            </button>
          ) : (
            <button
              type="button"
              disabled={allDone}
              onClick={() => analysisRunner.start(username)}
              className="min-h-9 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
            >
              {t('analysis.start')}
            </button>
          )}
        </div>
      </div>

      <ProgressBar value={eligible.length ? analyzed / eligible.length : 0} />

      {running && (
        <div className="flex flex-col gap-1.5" role="status">
          <p className="text-xs text-slate-400">
            {current && currentGame
              ? t('analysis.running', {
                  opponent: opponentOf(currentGame).username,
                  done: current.done,
                  total: current.total,
                })
              : t('analysis.starting')}
          </p>
          {current && <ProgressBar value={current.done / current.total} />}
        </div>
      )}

      {runner.status === 'error' && (
        <p className="text-sm text-rose-400" role="alert">
          {t('analysis.error', { message: runner.error ?? '' })}
        </p>
      )}

      <details className="group">
        <summary className="cursor-pointer list-none text-xs font-medium text-slate-400 select-none hover:text-slate-200">
          <span className="inline-flex items-center gap-1">
            <span>⚙ {t('analysis.settings')}</span>
            <span className="text-slate-500">
              ({t('analysis.depth')} {depth ?? '…'})
            </span>
          </span>
        </summary>
        <div className="mt-3 flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-300">
              {t('analysis.depth')}
              <select
                value={depth ?? ''}
                disabled={depth === null}
                onChange={(e) => onDepth(Number(e.target.value))}
                className="min-h-9 rounded-lg border border-slate-700 bg-slate-900 px-2 text-slate-100"
              >
                {DEPTH_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={auto ?? false}
                disabled={auto === null}
                onChange={(e) => {
                  const on = e.target.checked
                  setAuto(on)
                  void setAutoAnalyze(on)
                  if (on) analysisRunner.start(username)
                }}
                className="size-4 accent-emerald-500"
              />
              {t('analysis.auto')}
            </label>
          </div>
          <p className="text-xs text-slate-500">{t('analysis.hint')}</p>
        </div>
      </details>
    </div>
  )
}

function GameRow({
  game,
  username,
  summary,
}: {
  game: Game
  username: string
  summary: AnalysisSummary | undefined
}) {
  const opponent = opponentOf(game)
  return (
    <a
      href={routeHref({ name: 'game', username, id: game.id })}
      className="flex items-center gap-3.5 px-4 py-3 transition-colors hover:bg-slate-800/40"
    >
      <span
        title={t(`outcome.${game.outcome}`)}
        className={`grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold ${outcomeStyles[game.outcome]}`}
      >
        {t(`outcome.short.${game.outcome}`)}
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline gap-2">
          <span
            aria-label={t(`color.${game.userColor}`)}
            title={t(`color.${game.userColor}`)}
            className={`inline-block size-3 shrink-0 rounded-sm border border-slate-500 ${
              game.userColor === 'white' ? 'bg-slate-100' : 'bg-slate-950'
            }`}
          />
          <span className="truncate font-medium">
            {opponent.username} <span className="text-slate-400">({opponent.rating})</span>
          </span>
        </div>
        <p className="truncate text-xs text-slate-400">{game.opening?.name ?? '—'}</p>
        {summary && (
          <span className="flex items-center gap-3">
            {summary.accuracy[game.userColor] !== null && (
              <span className="text-xs text-slate-300 tabular-nums">
                {t('viewer.review.accuracy', {
                  value: formatNumber(summary.accuracy[game.userColor] ?? 0, 0),
                })}
              </span>
            )}
            <ErrorChips counts={summary.counts[game.userColor]} />
          </span>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-end gap-0.5 text-xs text-slate-400">
        <span>
          {timeClassLabel(game.timeClass)} · {timeControlLabel(game.timeControl)}
          {!game.rated && ` · ${t('games.unrated')}`}
        </span>
        <span>
          {formatDate(game.endTime)}
          {game.plies !== null && ` · ${t('games.moves', { count: Math.ceil(game.plies / 2) })}`}
        </span>
      </div>
    </a>
  )
}
