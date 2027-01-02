import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { analysisRunner } from '../engine/runner'
import { t } from '../i18n'
import { useAnalysisRunner } from './analysisStyles'
import { accountLabel } from './format'
import { LanguageSwitch } from './LanguageSwitch'
import { preloadSection } from './lazyPages'
import {
  groupBadge,
  groupForRoute,
  NAV_GROUPS,
  resolveGroupSection,
  type NavBadgeCounts,
  type NavGroup,
  type NavGroupIcon,
} from './navGroups'
import { routeHref, type Route } from './router'
import { SECTION_STYLES } from './sections'
import { isSoundEnabled, playSound, setSoundEnabled, subscribeSound } from './sound'
import { ThemeSwitch } from './ThemeSwitch'

const GROUP_ICONS: Record<NavGroupIcon, (className: string) => React.ReactNode> = {
  today: (c) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} className={c}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  ),
  games: (c) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} className={c}>
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
    </svg>
  ),
  training: (c) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} className={c}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path strokeLinecap="round" d="M12 2v3m0 14v3M2 12h3m14 0h3" />
    </svg>
  ),
  lessons: (c) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} className={c}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5Zm16 0A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2V5.5Z"
      />
    </svg>
  ),
}

function groupHref(group: NavGroup, username: string): string {
  return routeHref({ name: resolveGroupSection(group), username })
}

function preloadGroup(group: NavGroup): void {
  for (const section of group.sections) preloadSection(section)
}

export function SoundToggle() {
  const on = useSyncExternalStore(subscribeSound, isSoundEnabled, isSoundEnabled)
  const label = on ? t('nav.soundOn') : t('nav.soundOff')
  return (
    <button
      type="button"
      onClick={() => {
        const next = !on
        setSoundEnabled(next)
        if (next) playSound('move')
      }}
      aria-pressed={on}
      aria-label={label}
      title={label}
      className="grid size-9 place-items-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition-colors hover:border-slate-600 hover:text-white"
    >
      {on ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          className="size-4"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"
          />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          className="size-4"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11 5 6 9H3v6h3l5 4V5Zm5 4 5 6m0-6-5 6"
          />
        </svg>
      )}
    </button>
  )
}

async function clearPwaCacheAndReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister()))
    }
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
  } finally {
    window.location.reload()
  }
}

/** Roomier fixed left desktop sidebar with 4 colour-coded navigation groups. */
export function DesktopSidebar({
  route,
  username,
  counts,
  onShowOnboarding,
}: {
  route: Route
  username: string
  counts: NavBadgeCounts
  onShowOnboarding: () => void
}) {
  const activeGroup = groupForRoute(route)
  const runner = useAnalysisRunner()
  const running = runner.status === 'running' && runner.username === username

  return (
    <aside className="app-chrome sticky top-0 hidden h-dvh w-72 shrink-0 flex-col gap-4 border-r border-slate-800/90 bg-slate-950/95 p-5 pt-[calc(1.25rem_+_env(safe-area-inset-top))] lg:flex">
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-1 py-0.5">
        <a
          href={routeHref({ name: 'overview', username })}
          className="flex min-w-0 items-center gap-3 text-slate-100 hover:text-white"
        >
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-emerald-500/40 bg-emerald-600/20 text-lg text-emerald-300"
          >
            ♞
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-mono text-sm font-bold tracking-wider uppercase">
              {t('app.title')}
            </span>
            <span className="font-mono text-[11px] text-emerald-400/90">v2.8</span>
          </div>
        </a>
        <button
          type="button"
          title={t('app.clearCache')}
          onClick={() => void clearPwaCacheAndReload()}
          className="shrink-0 rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1 font-mono text-[10px] font-semibold text-slate-400 transition-colors hover:border-emerald-500/50 hover:text-emerald-300"
        >
          ↻ {t('app.clearCacheShort')}
        </button>
      </div>

      {/* Two-tone theme selector */}
      <ThemeSwitch showLabel />

      {/* Live account & engine status widget */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`size-2.5 shrink-0 rounded-full ${
              running ? 'animate-pulse bg-emerald-400' : 'bg-rose-400/80'
            }`}
          />
          <span className="truncate font-mono text-sm font-semibold text-slate-100">
            {accountLabel(username)}
          </span>
        </div>
        <p className="text-xs text-slate-400">
          {running
            ? t('overview.sidebar.engineWorking', { remaining: runner.remaining })
            : t('overview.sidebar.engineIdle')}
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {running ? (
            <button
              type="button"
              onClick={() => analysisRunner.pause()}
              className="min-h-9 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500"
            >
              {t('analysis.pause')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => analysisRunner.start(username)}
              className="min-h-9 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-emerald-500/60 hover:text-emerald-200"
            >
              {t('analysis.start')}
            </button>
          )}
          <a
            href={routeHref({ name: 'home' })}
            className="grid min-h-9 place-items-center rounded-lg border border-slate-800 bg-slate-950/40 px-2.5 text-xs font-medium text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-100"
          >
            {t('nav.changeUser')}
          </a>
          <a
            href={routeHref({ name: 'kids' })}
            className="grid min-h-9 place-items-center rounded-lg border border-slate-800 bg-slate-950/40 px-2.5 text-xs font-medium text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-100"
          >
            {t('kids.entry')}
          </a>
        </div>
      </div>

      {/* 4 grouped primary navigation items */}
      <nav aria-label={t('app.title')} className="flex flex-1 flex-col gap-1.5 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const active = activeGroup?.id === group.id
          const style = SECTION_STYLES[group.sections[0]]
          const badge = groupBadge(group, counts)
          return (
            <a
              key={group.id}
              href={groupHref(group, username)}
              aria-current={active ? 'page' : undefined}
              onPointerEnter={() => preloadGroup(group)}
              onFocus={() => preloadGroup(group)}
              className={`flex items-center justify-between gap-2.5 rounded-xl border-l-[3px] px-3 py-2.5 text-[15px] font-medium transition-all ${
                active
                  ? `${style.activeBg} ${style.activeBorder} font-semibold shadow-sm`
                  : 'border-l-transparent text-slate-300 hover:bg-slate-900/90 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`grid size-8 shrink-0 place-items-center rounded-lg ${style.iconBg} ${style.iconText}`}
                >
                  {GROUP_ICONS[group.icon]('size-4')}
                </span>
                <span>{t(group.label)}</span>
              </span>
              {badge && (
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${style.badgeBg}`}
                >
                  {badge}
                </span>
              )}
            </a>
          )
        })}
      </nav>

      {/* Footer utility controls */}
      <div className="flex flex-col gap-2.5 border-t border-slate-800/80 pt-3">
        <button
          type="button"
          onClick={onShowOnboarding}
          className="flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-800/90 bg-slate-900/60 px-3 text-xs font-medium text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-100"
        >
          <span aria-hidden="true">?</span>
          <span>{t('nav.showOnboarding')}</span>
        </button>
        <div className="flex items-center justify-between gap-2">
          <SoundToggle />
          <LanguageSwitch />
        </div>
      </div>
    </aside>
  )
}

/** Compact top header shown only on mobile / tablet screens. */
export function MobileTopBar({
  username,
  onShowOnboarding,
}: {
  username: string
  onShowOnboarding: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const runner = useAnalysisRunner()
  const showAnalysis =
    runner.status === 'running' && runner.username !== null && runner.remaining > 0

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  return (
    <header className="app-chrome sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/92 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex items-center justify-between gap-2 px-3 py-2">
        <a
          href={routeHref({ name: 'overview', username })}
          className="flex min-w-0 items-center gap-2 font-semibold text-slate-100"
        >
          <span
            aria-hidden="true"
            className="grid size-7 shrink-0 place-items-center rounded-md border border-emerald-500/40 bg-emerald-600/20 text-sm text-emerald-300"
          >
            ♞
          </span>
          <span className="truncate font-mono text-xs font-bold tracking-wider uppercase">
            {t('app.title')}
          </span>
        </a>

        <div className="flex shrink-0 items-center gap-2">
          {showAnalysis && runner.username && (
            <a
              href={routeHref({ name: 'games', username: runner.username })}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-emerald-300 hover:text-emerald-200"
              title={t('analysis.badgeTitle')}
              role="status"
            >
              <span
                aria-hidden="true"
                className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-400"
              />
              <span className="sm:hidden">
                {t('analysis.badgeShort', { remaining: runner.remaining })}
              </span>
              <span className="hidden sm:inline">
                {t('analysis.badge', { remaining: runner.remaining })}
              </span>
            </a>
          )}

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={t('nav.settings')}
              aria-expanded={menuOpen}
              aria-haspopup="true"
              title={t('nav.settings')}
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300 transition-colors hover:border-slate-600 hover:text-white"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                className="size-5"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.066 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065Z"
                />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>

            {menuOpen && (
              <div
                role="region"
                aria-label={t('nav.settings')}
                className="absolute top-full right-0 z-40 mt-2 flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-3 rounded-2xl border border-slate-700/90 bg-slate-900 p-3.5 shadow-2xl shadow-black/70"
              >
                <div className="flex flex-col gap-1.5">
                  <span className="px-0.5 font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    {t('nav.theme')}
                  </span>
                  <ThemeSwitch showLabel />
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                  <SoundToggle />
                  <LanguageSwitch />
                </div>

                <div className="flex flex-col gap-2 border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onShowOnboarding()
                    }}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-slate-600 hover:text-white"
                  >
                    <span aria-hidden="true">?</span>
                    <span>{t('nav.showOnboarding')}</span>
                  </button>
                  <a
                    href={routeHref({ name: 'home' })}
                    onClick={() => setMenuOpen(false)}
                    className="grid min-h-11 place-items-center rounded-xl border border-slate-800 bg-slate-950/40 px-3 text-sm font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white"
                  >
                    {t('nav.changeUser')}
                  </a>
                  <a
                    href={routeHref({ name: 'kids' })}
                    onClick={() => setMenuOpen(false)}
                    className="grid min-h-11 place-items-center rounded-xl border border-slate-800 bg-slate-950/40 px-3 text-sm font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white"
                  >
                    {t('kids.entry')}
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

/** Fixed bottom tab bar on mobile screens showing the exact same 4 navigation groups. */
export function BottomNav({
  route,
  username,
  counts,
}: {
  route: Route
  username: string
  counts: NavBadgeCounts
}) {
  const activeGroup = groupForRoute(route)
  return (
    <nav
      aria-label={t('app.title')}
      className="app-chrome fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <div className="grid grid-cols-4">
        {NAV_GROUPS.map((group) => {
          const active = activeGroup?.id === group.id
          const style = SECTION_STYLES[group.sections[0]]
          const badge = groupBadge(group, counts)
          return (
            <a
              key={group.id}
              href={groupHref(group, username)}
              aria-current={active ? 'page' : undefined}
              onPointerEnter={() => preloadGroup(group)}
              onFocus={() => preloadGroup(group)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] leading-tight font-medium transition-colors ${
                active ? style.mobileText : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span
                className="inline-flex h-5 items-center justify-center gap-1"
                aria-hidden="true"
              >
                {GROUP_ICONS[group.icon]('size-5 shrink-0')}
                {badge && (
                  <span
                    className={`rounded-full px-1.5 py-px font-mono text-[10px] leading-tight font-bold whitespace-nowrap ring-1 ring-inset ring-current/20 ${style.badgeBg}`}
                  >
                    {badge}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate px-1">{t(group.label)}</span>
            </a>
          )
        })}
      </div>
    </nav>
  )
}
