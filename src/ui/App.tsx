import { Suspense, useCallback, useEffect, useState } from 'react'
import { OPENING_LINES_TOTAL, TACTIC_LINES_TOTAL } from '../core/openings/counts'
import { isAbortError } from '../core/util/chunked'
import { loadDailyPlan } from '../db/daily'
import { getGameFilter } from '../db/games'
import { getGuideProgress, getOpeningProgress, TACTIC_PROGRESS_KEY } from '../db/openings'
import { trainingResolver } from '../db/training'
import { analysisRunner } from '../engine/runner'
import { t } from '../i18n'
import { startBackgroundWork } from './background'
import {
  DashboardPage,
  EndgamesPage,
  GamePage,
  GamesPage,
  HangingPage,
  ImportPage,
  JourneyPage,
  KidsApp,
  MatesPage,
  OpeningsPage,
  OverviewPage,
  PackPage,
  PhoneApp,
  preloadAllPagesIdle,
  PuzzlePage,
  RivalsPage,
  TacticsPage,
  VideosPage,
  VisionPage,
} from './lazyPages'
import { BottomNav, DesktopSidebar, MobileTopBar } from './Nav'
import {
  hasCompletedOnboarding,
  markOnboardingCompleted,
  rememberGroupSection,
  type NavBadgeCounts,
} from './navGroups'
import { Onboarding } from './Onboarding'
import { rememberKids } from './kids/profile'
import { HomePage } from './pages/HomePage'
import { usePhoneLayout } from './phone/phoneLayout'
import { desktopRoute, useRoute } from './router'
import { activeSection, SECTION_STYLES } from './sections'
import { SectionTabs } from './SectionTabs'

function useNavCounts(username: string | null): NavBadgeCounts {
  const [counts, setCounts] = useState<NavBadgeCounts>({
    puzzles: 0,
    hanging: 0,
    openingsDone: 0,
    openingsTotal: OPENING_LINES_TOTAL,
    tacticsDone: 0,
    tacticsTotal: TACTIC_LINES_TOTAL,
  })

  useEffect(() => {
    if (!username) return
    const controller = new AbortController()
    let inFlight = false
    let pending = false

    const loadOnce = async () => {
      const [filter, opProg, tacProg] = await Promise.all([
        getGameFilter(),
        getOpeningProgress(),
        getGuideProgress(TACTIC_PROGRESS_KEY),
      ])
      if (controller.signal.aborted) return
      // Read-only: count stored training data, never compute it here. Otherwise, on a first fill,
      // the badges would compete with the page for the main thread (P7).
      const daily = await loadDailyPlan(username, Date.now(), filter, {
        signal: controller.signal,
        mode: 'read-only',
      })
      if (controller.signal.aborted) return
      const puzzleItem = daily.plan.find((i) => i.kind === 'puzzles')
      const hangingItem = daily.plan.find((i) => i.kind === 'hanging')
      const openingsDone = Object.values(opProg).filter(Boolean).length
      const tacticsDone = Object.values(tacProg).filter(Boolean).length
      setCounts({
        puzzles: puzzleItem?.kind === 'puzzles' ? puzzleItem.count : 0,
        hanging: hangingItem?.kind === 'hanging' ? hangingItem.count : 0,
        openingsDone,
        openingsTotal: OPENING_LINES_TOTAL,
        tacticsDone,
        tacticsTotal: TACTIC_LINES_TOTAL,
      })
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
        } while (pending && !controller.signal.aborted)
      } catch (error) {
        if (!isAbortError(error)) {
          // Ignore transient db errors in navigation badges.
        }
      } finally {
        inFlight = false
      }
    }

    void scheduleLoad()
    const unsubscribe = analysisRunner.onSavedThrottled(() => void scheduleLoad())
    const unsubscribeTraining = trainingResolver.subscribe(() => void scheduleLoad())
    return () => {
      controller.abort()
      unsubscribe()
      unsubscribeTraining()
    }
  }, [username])

  return counts
}

export default function App() {
  const phone = usePhoneLayout()
  const requested = useRoute()
  const route = phone ? requested : desktopRoute(requested)
  const routeUsername = route.name !== 'import' && 'username' in route ? route.username : null
  const section = activeSection(route)
  const counts = useNavCounts(phone ? null : routeUsername)

  // Auto-open once for a first-time user; afterwards only via the "show tour again" link.
  const [onboardingState, setOnboardingState] = useState<'auto' | 'open' | 'closed'>('auto')
  const onboardingOpen =
    onboardingState === 'open' ||
    (onboardingState === 'auto' && routeUsername !== null && !hasCompletedOnboarding())

  const kids = route.name === 'kids'
  useEffect(() => (kids ? undefined : preloadAllPagesIdle()), [kids])

  useEffect(() => {
    if (section) rememberGroupSection(section)
  }, [section])

  const openOnboarding = useCallback(() => setOnboardingState('open'), [])
  const closeOnboarding = useCallback(() => {
    markOnboardingCompleted()
    setOnboardingState('closed')
  }, [])

  useEffect(() => {
    // Allow deep links arriving via `?gameId=...` / `?pgn=...` search params to route to `#/import`.
    if (route.name === 'home' && window.location.search) {
      const searchParams = new URLSearchParams(window.location.search)
      if (
        searchParams.has('gameId') ||
        searchParams.has('pgn') ||
        searchParams.has('tcn') ||
        searchParams.has('url')
      ) {
        window.location.hash = `#/import?${searchParams.toString()}`
        return
      }
    }
    if (route.name === 'import' || route.name === 'kids') return
    // Somebody is at their own games: the next plain start is not for the child.
    if (routeUsername) rememberKids(false)
    startBackgroundWork(routeUsername)
    // Runs once per app start (guarded inside), with the user on screen at that moment.
  }, [route.name, routeUsername])

  if (route.name === 'kids') {
    return (
      <Suspense fallback={<p className="p-5 text-slate-300">{t('app.loading')}</p>}>
        <KidsApp route={route} />
      </Suspense>
    )
  }

  if (!routeUsername) {
    return (
      <div className="min-h-dvh max-w-full min-w-0 text-slate-100">
        <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-8 px-4 py-6 sm:py-10">
          {route.name === 'import' ? (
            <Suspense fallback={<p className="text-slate-400">{t('app.loading')}</p>}>
              <ImportPage
                gameId={route.gameId}
                url={route.url}
                username={route.username}
                pgn={route.pgn}
                tcn={route.tcn}
                headers={route.headers}
                timestamps={route.timestamps}
                analyze={route.analyze}
              />
            </Suspense>
          ) : route.name === 'journey' ? (
            <Suspense fallback={<p className="text-slate-400">{t('app.loading')}</p>}>
              <JourneyPage />
            </Suspense>
          ) : (
            <HomePage />
          )}
          <footer className="text-xs text-slate-500">
            {t('footer.license', { name: t('app.title') })}
          </footer>
        </main>
      </div>
    )
  }

  const page = (
    <Suspense fallback={<p className="text-slate-400">{t('app.loading')}</p>}>
      {route.name === 'overview' && <OverviewPage key={route.username} username={route.username} />}
      {route.name === 'games' && <GamesPage key={route.username} username={route.username} />}
      {route.name === 'game' && (
        <GamePage
          key={`${route.id}:${route.ply ?? 0}:${route.analyze ? 1 : 0}`}
          username={route.username}
          id={route.id}
          initialPly={route.ply ?? 0}
          autoAnalyze={Boolean(route.analyze)}
        />
      )}
      {route.name === 'puzzles' && (
        <PuzzlePage
          key={`${route.username}:${route.focus ?? ''}`}
          username={route.username}
          focus={route.focus}
        />
      )}
      {route.name === 'pack' && (
        <PackPage
          key={`${route.username}/${route.theme ?? ''}`}
          username={route.username}
          initialTheme={route.theme}
        />
      )}
      {route.name === 'endgames' && (
        <EndgamesPage
          key={`${route.username}:${route.lesson ?? ''}`}
          username={route.username}
          lesson={route.lesson}
        />
      )}
      {route.name === 'hanging' && (
        <HangingPage
          key={`${route.username}:${route.mode ?? 'drills'}`}
          username={route.username}
          initialMode={route.mode ?? 'drills'}
        />
      )}
      {route.name === 'mates' && <MatesPage key={route.username} username={route.username} />}
      {route.name === 'vision' && <VisionPage key={route.username} username={route.username} />}
      {route.name === 'tactics' && (
        <TacticsPage
          key={`${route.username}:${route.guide ?? ''}:${route.line ?? ''}`}
          username={route.username}
          initialGuideId={route.guide ?? null}
          initialLineId={route.line ?? null}
        />
      )}
      {route.name === 'videos' && (
        <VideosPage
          key={`${route.username}:${route.lesson ?? ''}`}
          username={route.username}
          lessonId={route.lesson ?? null}
          role={route.role ?? null}
        />
      )}
      {route.name === 'openings' && (
        <OpeningsPage
          key={`${route.username}:${route.guide ?? ''}:${route.line ?? ''}`}
          username={route.username}
          initialGuideId={route.guide ?? null}
          initialLineId={route.line ?? null}
        />
      )}
      {route.name === 'rivals' && (
        <RivalsPage
          key={`${route.username}:${route.rival ?? ''}:${route.tab ?? ''}:${route.fen ?? ''}`}
          username={route.username}
          initialRival={route.rival}
          initialTab={route.tab}
          initialFen={route.fen}
          initialColor={route.color}
        />
      )}
      {route.name === 'dashboard' && (
        <DashboardPage key={route.username} username={route.username} />
      )}
    </Suspense>
  )

  if (phone) {
    return (
      <Suspense fallback={<p className="p-5 text-slate-300">{t('app.loading')}</p>}>
        <PhoneApp route={route} username={routeUsername}>
          {page}
        </PhoneApp>
      </Suspense>
    )
  }

  const sectionGlow = section ? SECTION_STYLES[section].pageGlow : undefined

  return (
    <div className="min-h-dvh max-w-full min-w-0 text-slate-100 lg:flex">
      <DesktopSidebar
        route={route}
        username={routeUsername}
        counts={counts}
        onShowOnboarding={openOnboarding}
      />

      <div
        className="flex max-w-full min-w-0 flex-1 flex-col transition-[background-image] duration-300"
        style={
          sectionGlow
            ? {
                backgroundImage: `radial-gradient(ellipse 75% 42% at 32% -8%, ${sectionGlow}, transparent 70%)`,
              }
            : undefined
        }
      >
        <MobileTopBar username={routeUsername} onShowOnboarding={openOnboarding} />

        <main className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 px-4 py-4 pb-24 sm:px-6 sm:py-5 lg:px-10 lg:pb-6">
          <SectionTabs route={route} username={routeUsername} counts={counts} />

          {page}

          <footer className="mt-auto pt-4 text-xs text-slate-500">
            {t('footer.license', { name: t('app.title') })}
          </footer>
        </main>
      </div>

      <BottomNav route={route} username={routeUsername} counts={counts} />

      {onboardingOpen && <Onboarding onClose={closeOnboarding} />}
    </div>
  )
}
