import { Suspense, useEffect } from 'react'
import { t } from '../i18n'
import { startBackgroundWork } from './background'
import {
  DashboardPage,
  EndgamesPage,
  GamePage,
  HangingPage,
  ImportPage,
  OpeningsPage,
  preloadAllPagesIdle,
  PuzzlePage,
  RivalsPage,
  TacticsPage,
} from './lazyPages'
import { BottomNav, DesktopSidebar, MobileTopBar } from './Nav'
import { activeSection, SECTION_STYLES } from './sections'
import { GamesPage } from './pages/GamesPage'
import { HomePage } from './pages/HomePage'
import { OverviewPage } from './pages/OverviewPage'
import { useRoute } from './router'

export default function App() {
  const route = useRoute()
  const routeUsername = route.name !== 'import' && 'username' in route ? route.username : null

  useEffect(() => preloadAllPagesIdle(), [])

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
    if (route.name === 'import') return
    startBackgroundWork(routeUsername)
    // Runs once per app start (guarded inside), with the user on screen at that moment.
  }, [route.name, routeUsername])

  if (!routeUsername) {
    return (
      <div className="min-h-dvh text-slate-100">
        <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-6 sm:py-10">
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

  const section = activeSection(route)
  const sectionGlow = section ? SECTION_STYLES[section].pageGlow : undefined

  return (
    <div className="min-h-dvh text-slate-100 lg:flex">
      <DesktopSidebar route={route} username={routeUsername} />

      <div
        className="flex min-w-0 flex-1 flex-col transition-[background-image] duration-300"
        style={
          sectionGlow
            ? {
                backgroundImage: `radial-gradient(ellipse 75% 42% at 32% -8%, ${sectionGlow}, transparent 70%)`,
              }
            : undefined
        }
      >
        <MobileTopBar username={routeUsername} />

        <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-4 pb-24 sm:px-6 sm:py-5 lg:px-10 lg:pb-6">
          <Suspense fallback={<p className="text-slate-400">{t('app.loading')}</p>}>
            {route.name === 'overview' && (
              <OverviewPage key={route.username} username={route.username} />
            )}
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
            {route.name === 'tactics' && (
              <TacticsPage
                key={`${route.username}:${route.guide ?? ''}:${route.line ?? ''}`}
                username={route.username}
                initialGuideId={route.guide ?? null}
                initialLineId={route.line ?? null}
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

          <footer className="mt-auto pt-4 text-xs text-slate-500">
            {t('footer.license', { name: t('app.title') })}
          </footer>
        </main>
      </div>

      <BottomNav route={route} username={routeUsername} />
    </div>
  )
}
