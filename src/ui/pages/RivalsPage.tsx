import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { fetchPlayerStats, type PlayerStatsSummary } from '../../core/api/chesscom'
import { fetchScoutGames } from '../../core/api/scoutFetch'
import { accountName, SITE_NAMES, SOURCES, sourceOf, type Source } from '../../core/api/source'
import { normalizeUsername } from '../../core/api/username'
import type { Color, Game } from '../../core/games/model'
import {
  analyzeHeadToHead,
  listFrequentRivals,
  type HeadToHeadReport,
  type RivalSummary,
} from '../../core/rivals/headToHead'
import {
  buildBattlePlan,
  buildScoutProfile,
  invertGamesForRival,
  type ScoutProfile,
} from '../../core/rivals/scout'
import { buildRivalShareText, type RivalShareData } from '../../core/rivals/shareCard'
import { isAbortError } from '../../core/util/chunked'
import { loadRivalsData, type RivalsLocalData } from '../../db/rivals'
import { formatNumber, formatPercent, t } from '../../i18n'
import { rivalsPageCache } from '../pageCache'
import { downloadRivalSharePng } from '../rivalShare'
import { navigate, routeHref } from '../router'
import { SparringArena } from '../SparringArena'

type Tab = 'scout' | 'nemesis' | 'clone'

const PIECE_ICONS: Record<string, string> = { q: '♛', r: '♜', b: '♝', n: '♞' }

export function RivalsPage({
  username: rawUsername,
  initialRival,
  initialTab,
  initialFen,
  initialColor,
}: {
  username: string
  initialRival?: string
  initialTab?: Tab
  initialFen?: string
  initialColor?: Color
}) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return (
    <Rivals
      key={username}
      username={username}
      initialRival={initialRival}
      initialTab={initialTab}
      initialFen={initialFen}
      initialColor={initialColor}
    />
  )
}

function Rivals({
  username,
  initialRival,
  initialTab,
  initialFen,
  initialColor,
}: {
  username: string
  initialRival?: string
  initialTab?: Tab
  initialFen?: string
  initialColor?: Color
}) {
  const [data, setData] = useState<RivalsLocalData | null>(
    () => rivalsPageCache.get(username) ?? null,
  )
  const [tab, setTab] = useState<Tab>(initialTab ?? (initialFen ? 'nemesis' : 'scout'))
  const [site, setSite] = useState<Source>(sourceOf(username))
  const [input, setInput] = useState('')
  const [scout, setScout] = useState<ScoutProfile | null>(null)
  const [rivalName, setRivalName] = useState<string | null>(null)
  const [rivalSite, setRivalSite] = useState<Source>(sourceOf(username))
  const [myStats, setMyStats] = useState<PlayerStatsSummary | null>(null)
  const [rivalStats, setRivalStats] = useState<PlayerStatsSummary | null>(null)
  const [statsLoading, setStatsLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const cached = rivalsPageCache.get(username)
    if (cached) setData((prev) => prev ?? cached)
    void loadRivalsData(username, { signal: controller.signal })
      .then((next) => {
        if (!controller.signal.aborted) {
          rivalsPageCache.set(username, next)
          setData(next)
        }
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) throw error
      })
    if (sourceOf(username) === 'chesscom') {
      void fetchPlayerStats(accountName(username))
        .then((stats) => {
          if (!controller.signal.aborted) setMyStats(stats)
        })
        .catch(() => {
          if (!controller.signal.aborted) setMyStats(null)
        })
    }
    return () => controller.abort()
  }, [username])

  const frequent = useMemo(() => (data ? listFrequentRivals(data.games, 2) : []), [data])

  async function scoutRival(name: string, source: Source, localGames: readonly Game[]) {
    setLoading(true)
    setNotFound(false)
    setRivalName(name)
    setRivalSite(source)
    setRivalStats(null)
    if (source === 'chesscom') {
      setStatsLoading(true)
      void fetchPlayerStats(name)
        .then(setRivalStats)
        .catch(() => setRivalStats(null))
        .finally(() => setStatsLoading(false))
    }

    let profile: ScoutProfile | null = null
    try {
      const games = await fetchScoutGames(source, name)
      if (games.length > 0) profile = buildScoutProfile(name, games)
    } catch {
      // Network or unknown user: fall back to the games we already have against them.
    }
    if (!profile) {
      const inverted = invertGamesForRival(name, localGames)
      if (inverted.length > 0) profile = buildScoutProfile(name, inverted)
    }
    setScout(profile)
    setNotFound(profile === null)
    setLoading(false)
  }

  const scoutedInitialRef = useRef<string | null>(null)
  // Deep link: #/u/me/rivals/ahmet
  useEffect(() => {
    if (!initialRival || !data) return
    const token = `${username}:${initialRival}`
    if (scoutedInitialRef.current === token) return
    scoutedInitialRef.current = token
    void scoutRival(initialRival, sourceOf(username), data.games)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRival, data])

  function onSearch(event: FormEvent) {
    event.preventDefault()
    const name = input.trim().replace(/^@/, '')
    if (!name || !data) return
    void scoutRival(name, site, data.games)
  }

  const h2h: HeadToHeadReport | null = useMemo(() => {
    if (!data || !rivalName) return null
    return analyzeHeadToHead(rivalName, data.games, data.analyses)
  }, [data, rivalName])

  const plan = useMemo(
    () => (scout && data ? buildBattlePlan(scout, data.userDiagnosis, h2h) : []),
    [scout, data, h2h],
  )

  if (!data) return <p className="text-slate-400">{t('app.loading')}</p>

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <p className="font-mono text-[11px] font-semibold tracking-[0.16em] text-fuchsia-400 uppercase">
          {t('rivals.kicker')}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
          {t('rivals.title')}
        </h1>
        <p className="max-w-3xl text-sm text-slate-400">{t('rivals.subtitle')}</p>
      </header>

      <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
        {(['scout', 'nemesis', 'clone'] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-10 rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm ${
              tab === id ? 'bg-fuchsia-600 text-white' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {t(`rivals.tab.${id}`)}
          </button>
        ))}
      </div>

      {tab === 'scout' && (
        <>
          <form
            onSubmit={onSearch}
            className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900/95 p-4"
          >
            <label className="text-xs font-semibold text-slate-300" htmlFor="rival-search">
              {t('rivals.search.label')}
            </label>
            <div className="flex flex-wrap gap-2">
              <select
                value={site}
                onChange={(e) => setSite(e.target.value as Source)}
                className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100"
              >
                {SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {SITE_NAMES[s]}
                  </option>
                ))}
              </select>
              <input
                id="rival-search"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t('rivals.search.placeholder')}
                className="min-h-10 min-w-48 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 outline-none focus:border-fuchsia-400"
              />
              <button
                type="submit"
                disabled={loading}
                className="min-h-10 rounded-xl bg-fuchsia-600 px-4 text-sm font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
              >
                {loading ? t('rivals.search.loading') : t('rivals.search.submit')}
              </button>
            </div>
            {notFound && <p className="text-sm text-rose-300">{t('rivals.search.notFound')}</p>}
          </form>

          <FrequentList
            rivals={frequent}
            onPick={(r) => {
              setInput(r.username)
              void scoutRival(r.username, sourceOf(username), data.games)
            }}
          />

          {scout && (
            <ScoutReport
              username={username}
              scout={scout}
              h2h={h2h}
              plan={plan}
              myStats={myStats}
              rivalStats={rivalStats}
              rivalSite={rivalSite}
              statsLoading={statsLoading}
              onClone={() => setTab('clone')}
            />
          )}
        </>
      )}

      {tab === 'nemesis' && (
        <SparringArena
          username={username}
          mode="nemesis"
          scout={null}
          diagnosis={data.userDiagnosis}
          initialFen={initialFen}
          initialColor={initialColor}
          onClearScenario={() => navigate({ name: 'rivals', username, tab: 'nemesis' })}
          onGoToScout={() => setTab('scout')}
        />
      )}

      {tab === 'clone' && (
        <SparringArena
          username={username}
          mode="clone"
          scout={scout}
          diagnosis={data.userDiagnosis}
          initialFen={initialFen}
          initialColor={initialColor}
          onClearScenario={() => navigate({ name: 'rivals', username, tab: 'clone' })}
          onGoToScout={() => setTab('scout')}
        />
      )}
    </div>
  )
}

function FrequentList({
  rivals,
  onPick,
}: {
  rivals: RivalSummary[]
  onPick: (r: RivalSummary) => void
}) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 p-5">
      <h2 className="text-base font-bold text-slate-100">{t('rivals.frequent.title')}</h2>
      {rivals.length === 0 ? (
        <p className="text-sm text-slate-400">{t('rivals.frequent.empty')}</p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {rivals.slice(0, 9).map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="flex h-full w-full flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-left transition-colors hover:border-fuchsia-500/60"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold text-slate-100">@{r.username}</span>
                  <span className="font-mono text-xs text-slate-400">{r.latestRating}</span>
                </span>
                <span className="text-xs text-slate-300">
                  {t('rivals.frequent.record', {
                    wins: r.wins,
                    draws: r.draws,
                    losses: r.losses,
                    games: r.games,
                  })}
                </span>
                <div className="flex h-2 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="bg-emerald-500"
                    style={{ width: `${(r.wins / r.games) * 100}%` }}
                  />
                  <div
                    className="bg-slate-500"
                    style={{ width: `${(r.draws / r.games) * 100}%` }}
                  />
                  <div
                    className="bg-rose-500"
                    style={{ width: `${(r.losses / r.games) * 100}%` }}
                  />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs text-slate-300">
        <span>{label}</span>
        <span className="font-mono">{Math.round(value)}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${tone}`}
          style={{ width: `${Math.max(4, value)}%` }}
        />
      </div>
    </div>
  )
}

function ScoutReport({
  username,
  scout,
  h2h,
  plan,
  myStats,
  rivalStats,
  rivalSite,
  statsLoading,
  onClone,
}: {
  username: string
  scout: ScoutProfile
  h2h: HeadToHeadReport | null
  plan: ReturnType<typeof buildBattlePlan>
  myStats: PlayerStatsSummary | null
  rivalStats: PlayerStatsSummary | null
  rivalSite: Source
  statsLoading: boolean
  onClone: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      {/* Hero */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-fuchsia-500/40 bg-fuchsia-950/20 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-bold text-white">
            @{scout.username} · {t(`rivals.archetype.${scout.archetype}`)}
          </h2>
          <p className="text-xs text-slate-300">
            {t('rivals.hero.rating', { rating: scout.avgRating, games: scout.games })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onClone}
            className="min-h-10 rounded-xl bg-fuchsia-600 px-4 text-sm font-semibold text-white hover:bg-fuchsia-500"
          >
            {t('rivals.hero.playClone')}
          </button>
          {h2h && h2h.analyzedGames > 0 && (
            <a
              href={routeHref({ name: 'puzzles', username, focus: `vs:${scout.username}` })}
              className="inline-flex min-h-10 items-center rounded-xl border border-fuchsia-400/60 px-4 text-sm font-semibold text-fuchsia-200 hover:bg-fuchsia-500/15"
            >
              {t('rivals.hero.solveMistakes')}
            </a>
          )}
        </div>
      </section>

      {/* Chess.com Strength & Puzzle Comparison */}
      <StatsCompareCard
        myName={accountName(username)}
        rivalName={scout.username}
        myStats={myStats}
        rivalStats={rivalStats}
        loading={statsLoading}
        canCompare={sourceOf(username) === 'chesscom' || rivalSite === 'chesscom'}
      />

      {/* Head-to-Head Share Card (PNG & Copy Summary) */}
      <RivalShareCard myName={accountName(username)} scout={scout} h2h={h2h} />

      {/* Match plan */}
      {plan.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 border-t-[3px] border-t-amber-400 bg-slate-900/95 p-5">
          <h3 className="text-base font-bold text-slate-100">🧭 {t('rivals.plan.title')}</h3>
          <ol className="flex flex-col gap-2.5">
            {plan.map((item, idx) => (
              <li
                key={idx}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-slate-100">
                  <span className="mr-2 font-mono font-bold text-amber-300">{idx + 1}.</span>
                  {t(`rivals.plan.${item.kind}`, {
                    ...item.params,
                    piece:
                      typeof item.params.piece === 'string'
                        ? t(`diagnosis.piece.${item.params.piece}` as 'diagnosis.piece.n')
                        : '',
                    range:
                      typeof item.params.range === 'string'
                        ? t(
                            `diagnosis.collapse.range.${item.params.range}` as 'diagnosis.collapse.range.1-5',
                          )
                        : '',
                  })}
                </p>
                {item.guideId && item.lineId && (
                  <a
                    href={routeHref({
                      name: 'openings',
                      username,
                      guide: item.guideId,
                      line: item.lineId,
                    })}
                    className="shrink-0 rounded-lg bg-teal-500/20 px-3 py-1.5 text-xs font-semibold text-teal-200 ring-1 ring-teal-500/40 hover:bg-teal-500/30"
                  >
                    {t('rivals.dna.drill')}
                  </a>
                )}
                {item.actionRoute && (
                  <a
                    href={routeHref({ name: item.actionRoute, username })}
                    className="shrink-0 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
                  >
                    {t('rivals.dna.drill')}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* DNA */}
        <section className="flex flex-col gap-3.5 rounded-2xl border border-slate-800 border-t-[3px] border-t-sky-400 bg-slate-900/95 p-5">
          <h3 className="text-base font-bold text-slate-100">🧬 {t('rivals.dna.title')}</h3>
          <Meter label={t('rivals.dna.aggression')} value={scout.aggression} tone="bg-rose-400" />
          <Meter
            label={t('rivals.dna.earlyQueen')}
            value={scout.earlyQueenRate * 100}
            tone="bg-fuchsia-400"
          />
          <Meter label={t('rivals.dna.trade')} value={scout.tradeRate} tone="bg-sky-400" />
          <p className="text-xs text-slate-400">
            {t('rivals.dna.avgMoves', { moves: scout.avgMoves })} · {formatPercent(scout.winRate)}
          </p>

          <HabitList
            title={t('rivals.dna.openingsWhite')}
            habits={scout.whiteFirstMoves}
            prefix="1."
          />
          <HabitList title={t('rivals.dna.openingsBlack')} habits={scout.blackVsE4} prefix="1…" />

          {scout.weaknesses.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
              <p className="text-xs font-bold text-emerald-300">{t('rivals.dna.weaknesses')}</p>
              <ul className="flex flex-col gap-1 text-sm text-slate-100">
                {scout.weaknesses.map((w) => (
                  <li key={w}>• {t(`rivals.weakness.${w}`)}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Head to head */}
        {h2h && (
          <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 border-t-[3px] border-t-rose-400 bg-slate-900/95 p-5">
            <h3 className="text-base font-bold text-slate-100">⚔️ {t('rivals.h2h.title')}</h3>
            <p className="text-lg font-bold text-white">
              {t('rivals.h2h.score', {
                wins: h2h.wins,
                losses: h2h.losses,
                draws: h2h.draws,
                rival: `@${h2h.username}`,
              })}
            </p>
            <p className="text-xs text-slate-300">
              {t('rivals.h2h.white', {
                wins: h2h.asWhite.wins,
                games: h2h.asWhite.games,
                rate: formatPercent(h2h.asWhite.winRate),
              })}
            </p>
            <p className="text-xs text-slate-300">
              {t('rivals.h2h.black', {
                wins: h2h.asBlack.wins,
                games: h2h.asBlack.games,
                rate: formatPercent(h2h.asBlack.winRate),
              })}
            </p>

            {h2h.analyzedGames === 0 ? (
              <p className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-100">
                {t('rivals.h2h.noAnalysis', { games: h2h.games })}
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-bold text-slate-200">{t('rivals.h2h.hungTitle')}</p>
                  {h2h.diagnosis.hungPieces.length === 0 ? (
                    <p className="text-xs text-emerald-300">{t('rivals.h2h.hungEmpty')}</p>
                  ) : (
                    <p className="text-sm text-rose-200">
                      {h2h.diagnosis.hungPieces
                        .map(
                          (p) =>
                            `${PIECE_ICONS[p.piece]} ${t(`diagnosis.piece.${p.piece}`)} ×${p.count}`,
                        )
                        .join('  ·  ')}
                    </p>
                  )}
                  {h2h.diagnosis.worstBucket && (
                    <p className="text-xs text-amber-200">
                      {t('rivals.h2h.collapseVerdict', {
                        range: t(`diagnosis.collapse.range.${h2h.diagnosis.worstBucket}`),
                      })}
                    </p>
                  )}
                </div>
                {h2h.criticalMoments.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-bold text-slate-200">
                      {t('rivals.h2h.momentsTitle')}
                    </p>
                    <ul className="flex flex-wrap gap-2">
                      {h2h.criticalMoments.map((m) => (
                        <li key={`${m.gameId}:${m.ply}`}>
                          <a
                            href={routeHref({ name: 'game', username, id: m.gameId, ply: m.ply })}
                            className="inline-block rounded-lg border border-rose-500/40 bg-rose-950/25 px-2.5 py-1 font-mono text-xs text-rose-200 hover:bg-rose-900/40"
                          >
                            {t('rivals.h2h.momentItem', {
                              move: m.moveNumber,
                              san: m.san,
                              loss: Math.round(m.loss),
                            })}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

function RivalShareCard({
  myName,
  scout,
  h2h,
}: {
  myName: string
  scout: ScoutProfile
  h2h: HeadToHeadReport | null
}) {
  const [copied, setCopied] = useState(false)
  const [sharingPng, setSharingPng] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  const sharingPngRef = useRef(false)

  const topErrorLabel = h2h?.topMotifs[0]
    ? `${t(`motif.${h2h.topMotifs[0].motif}`)} (${h2h.topMotifs[0].count})`
    : h2h?.diagnosis.worstPiece
      ? `${t(`diagnosis.piece.${h2h.diagnosis.worstPiece}`)} (${h2h.diagnosis.hungPieces[0]?.count ?? 0})`
      : scout.weaknesses[0]
        ? t(`rivals.weakness.${scout.weaknesses[0]}`)
        : t('rivals.share.noMistake')

  const shareData: RivalShareData = {
    myName,
    rivalName: scout.username,
    rivalRating: scout.avgRating,
    archetypeLabel: t(`rivals.archetype.${scout.archetype}`),
    wins: h2h?.wins ?? 0,
    draws: h2h?.draws ?? 0,
    losses: h2h?.losses ?? 0,
    games: h2h?.games ?? 0,
    myAccuracy: h2h?.myAccuracy ?? null,
    rivalAccuracy: h2h?.rivalAccuracy ?? null,
    topErrorLabel,
  }

  async function onCopy() {
    const scoreText =
      shareData.games > 0
        ? t('rivals.frequent.record', {
            wins: shareData.wins,
            draws: shareData.draws,
            losses: shareData.losses,
            games: shareData.games,
          })
        : t('rivals.share.noGames')
    const accText =
      shareData.myAccuracy !== null && shareData.rivalAccuracy !== null
        ? `${t('rivals.share.accuracyLabel')}: ${formatNumber(shareData.myAccuracy, 1)}% vs ${formatNumber(shareData.rivalAccuracy, 1)}%`
        : ''
    const text = buildRivalShareText(shareData, {
      header: `♞ ${t('app.title')}: @${shareData.myName} vs @${shareData.rivalName} (~${shareData.rivalRating})`,
      scoreLine: `⚔️ ${t('rivals.share.scoreLabel')}: ${scoreText}`,
      accuracyLine: accText ? `🎯 ${accText}` : '',
      mistakeLine: `⚠️ ${t('rivals.share.mistakeLabel')}: ${shareData.topErrorLabel}`,
      footer: t('rivals.share.footer'),
    })
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  async function onDownloadPng() {
    if (sharingPngRef.current) return
    sharingPngRef.current = true
    setSharingPng(true)
    setShareError(null)
    try {
      await downloadRivalSharePng(shareData)
    } catch (error) {
      setShareError(error instanceof Error ? error.message : String(error))
    } finally {
      sharingPngRef.current = false
      setSharingPng(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-fuchsia-500/35 bg-gradient-to-br from-slate-900 via-slate-900 to-fuchsia-950/30 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] font-semibold tracking-wider text-fuchsia-400 uppercase">
            {t('rivals.share.kicker')}
          </p>
          <h3 className="text-base font-bold text-slate-100">📣 {t('rivals.share.title')}</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sharingPng}
            onClick={() => void onDownloadPng()}
            className="min-h-9 rounded-xl bg-fuchsia-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-fuchsia-500 disabled:opacity-50"
          >
            🖼 {t('rivals.share.downloadPng')}
          </button>
          <button
            type="button"
            onClick={() => void onCopy()}
            className="min-h-9 rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-fuchsia-400 hover:text-white"
          >
            {copied ? `✓ ${t('rivals.share.copied')}` : `📋 ${t('rivals.share.copyText')}`}
          </button>
        </div>
      </div>

      {shareError && (
        <p className="text-xs text-rose-400" role="alert">
          {shareError}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('rivals.share.scoreLabel')}
          </span>
          <span className="font-mono text-2xl font-bold text-white tabular-nums">
            {shareData.games > 0 ? `${shareData.wins} – ${shareData.losses}` : '0 – 0'}
          </span>
          <span className="text-xs text-slate-400">
            {shareData.games > 0
              ? t('rivals.frequent.record', {
                  wins: shareData.wins,
                  draws: shareData.draws,
                  losses: shareData.losses,
                  games: shareData.games,
                })
              : t('rivals.share.noGames')}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('rivals.share.accuracyLabel')}
          </span>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate text-slate-300">@{shareData.myName}</span>
            <span className="font-mono font-bold text-emerald-300 tabular-nums">
              {shareData.myAccuracy !== null ? `${formatNumber(shareData.myAccuracy, 1)}%` : '—'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate text-slate-300">@{shareData.rivalName}</span>
            <span className="font-mono font-bold text-fuchsia-300 tabular-nums">
              {shareData.rivalAccuracy !== null
                ? `${formatNumber(shareData.rivalAccuracy, 1)}%`
                : '—'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            {t('rivals.share.mistakeLabel')}
          </span>
          <span className="break-words text-sm font-semibold text-amber-200">
            {shareData.topErrorLabel}
          </span>
        </div>
      </div>
    </section>
  )
}

function StatsCompareCard({
  myName,
  rivalName,
  myStats,
  rivalStats,
  loading,
  canCompare,
}: {
  myName: string
  rivalName: string
  myStats: PlayerStatsSummary | null
  rivalStats: PlayerStatsSummary | null
  loading: boolean
  canCompare: boolean
}) {
  const rows: {
    key: 'blitz' | 'rapid' | 'tactics' | 'puzzleRush'
    mine: number | null
    theirs: number | null
  }[] = [
    { key: 'blitz', mine: myStats?.blitz ?? null, theirs: rivalStats?.blitz ?? null },
    { key: 'rapid', mine: myStats?.rapid ?? null, theirs: rivalStats?.rapid ?? null },
    {
      key: 'tactics',
      mine: myStats?.tacticsHighest ?? null,
      theirs: rivalStats?.tacticsHighest ?? null,
    },
    {
      key: 'puzzleRush',
      mine: myStats?.puzzleRushBest ?? null,
      theirs: rivalStats?.puzzleRushBest ?? null,
    },
  ]

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 border-t-[3px] border-t-emerald-400 bg-slate-900/95 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-slate-100">🧩 {t('rivals.compare.title')}</h3>
        {loading && <span className="text-xs text-slate-400">{t('rivals.compare.loading')}</span>}
      </div>
      {!canCompare ? (
        <p className="text-xs text-slate-400">{t('rivals.compare.unavailable')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-2 pr-3 font-semibold">{t('rivals.compare.metric')}</th>
                <th className="px-3 py-2 font-semibold text-emerald-300">
                  {t('rivals.compare.you', { name: myName })}
                </th>
                <th className="py-2 pl-3 font-semibold text-fuchsia-300">
                  {t('rivals.compare.rival', { name: rivalName })}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rows.map((row) => {
                const iLead = row.mine !== null && row.theirs !== null && row.mine > row.theirs
                const theyLead = row.mine !== null && row.theirs !== null && row.theirs > row.mine
                return (
                  <tr key={row.key}>
                    <td className="py-2 pr-3 font-medium text-slate-200">
                      {t(`rivals.compare.${row.key}`)}
                    </td>
                    <td
                      className={`px-3 py-2 font-mono tabular-nums ${
                        iLead ? 'font-bold text-emerald-300' : 'text-slate-300'
                      }`}
                    >
                      {row.mine !== null ? row.mine : '—'}
                    </td>
                    <td
                      className={`py-2 pl-3 font-mono tabular-nums ${
                        theyLead ? 'font-bold text-fuchsia-300' : 'text-slate-300'
                      }`}
                    >
                      {row.theirs !== null ? row.theirs : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function HabitList({
  title,
  habits,
  prefix,
}: {
  title: string
  habits: ScoutProfile['whiteFirstMoves']
  prefix: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-bold text-slate-200">{title}</p>
      {habits.length === 0 ? (
        <p className="text-xs text-slate-500">{t('rivals.dna.noOpenings')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {habits.map((h) => (
            <li
              key={h.san}
              className="rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1 font-mono text-xs text-slate-100"
            >
              {prefix}
              {h.san} <span className="text-slate-400">{Math.round(h.share * 100)}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
