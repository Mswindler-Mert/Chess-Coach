import '@fontsource-variable/baloo-2'
import './phone.css'
import { useEffect, type ReactNode } from 'react'
import { normalizeUsername } from '../../core/api/username'
import { t } from '../../i18n'
import { routeHref, type Route } from '../router'
import { GameScreen } from './GameScreen'
import { HistoryScreen } from './HistoryScreen'
import { MoreScreen } from './MoreScreen'
import { BackButton, Notice, TabBar, type Tab } from './parts'
import { SettingsScreen } from './SettingsScreen'
import { gameFromFocus } from '../puzzleFocus'
import { puzzleFromFocus } from './solveText'
import { SolveScreen } from './SolveScreen'
import { TodayScreen } from './TodayScreen'
import { useGameSync } from './useGameSync'

/** Screens that others are opened from; "back" and "finish" lead to the last one of them. */
const HUBS: ReadonlySet<Route['name']> = new Set(['overview', 'games', 'history', 'more'])

let lastHub: { username: string; href: string } | null = null

/**
 * The phone's own view: few words, big buttons, three tabs. Its five screens replace the full
 * pages; every other section opens as the same page as on a wide screen (`children`).
 */
export function PhoneApp({
  route,
  username: rawUsername,
  children,
}: {
  route: Route
  username: string
  children: ReactNode
}) {
  const username = normalizeUsername(rawUsername)
  if (!username) {
    return (
      <div className="ph ph-font">
        <Notice
          title={t('home.username.invalid')}
          action={
            <a href={routeHref({ name: 'home' })} className="ph-btn ph-btn-main">
              {t('nav.changeUser')}
            </a>
          }
        />
      </div>
    )
  }
  return (
    <PhoneScreens key={username} route={route} username={username}>
      {children}
    </PhoneScreens>
  )
}

function PhoneScreens({
  route,
  username,
  children,
}: {
  route: Route
  username: string
  children: ReactNode
}) {
  const sync = useGameSync(username)

  useEffect(() => {
    if (HUBS.has(route.name)) lastHub = { username, href: routeHref(route) }
  }, [route, username])
  const hubHref =
    lastHub?.username === username ? lastHub.href : routeHref({ name: 'overview', username })

  const screen = (content: ReactNode, tab: Tab | null) => (
    <div className="ph">
      <div className="ph-font ph-col flex flex-1 flex-col">{content}</div>
      <TabBar username={username} active={tab} />
    </div>
  )

  switch (route.name) {
    case 'overview':
      return screen(<TodayScreen username={username} sync={sync} />, 'today')
    case 'games':
      return screen(<GameScreen key="last" username={username} sync={sync} />, 'games')
    case 'history':
      return screen(
        route.id ? (
          <GameScreen key={route.id} username={username} gameId={route.id} sync={sync} />
        ) : (
          <HistoryScreen username={username} sync={sync} />
        ),
        'games',
      )
    case 'more':
      return screen(<MoreScreen username={username} />, null)
    case 'settings':
      return screen(<SettingsScreen username={username} />, null)
    case 'puzzles': {
      const gameId = gameFromFocus(route.focus)
      return (
        <div className="ph ph-font">
          <div className="ph-col flex flex-1 flex-col">
            <SolveScreen
              key={route.focus ?? ''}
              username={username}
              puzzleId={puzzleFromFocus(route.focus)}
              gameId={gameId}
              backHref={gameId ? routeHref({ name: 'game', username, id: gameId }) : hubHref}
            />
          </div>
        </div>
      )
    }
    default:
      return (
        <div className="ph">
          <div className="px-4 pt-4">
            <BackButton href={hubHref} />
          </div>
          <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 pt-4 pb-6">{children}</main>
          <TabBar username={username} active={null} />
        </div>
      )
  }
}
