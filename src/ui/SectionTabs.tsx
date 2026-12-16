import { t } from '../i18n'
import { preloadSection } from './lazyPages'
import { groupForSection, sectionBadge, type NavBadgeCounts } from './navGroups'
import { routeHref, type Route } from './router'
import { activeSection, SECTION_LABELS, SECTION_STYLES } from './sections'

/**
 * Horizontal sub-navigation bar rendered above pages belonging to a multi-section group.
 * Horizontally scrollable on narrow viewports with per-section badges and chunk preloading.
 */
export function SectionTabs({
  route,
  username,
  counts,
}: {
  route: Route
  username: string
  counts: NavBadgeCounts
}) {
  if (route.name === 'game') return null
  const current = activeSection(route)
  const group = groupForSection(current)
  if (!group || group.sections.length <= 1) return null

  return (
    <nav
      aria-label={t(group.label)}
      className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-800/90 bg-slate-900/80 p-1.5"
    >
      {group.sections.map((section) => {
        const active = current === section
        const style = SECTION_STYLES[section]
        const badge = sectionBadge(section, counts)
        return (
          <a
            key={section}
            href={routeHref({ name: section, username })}
            aria-current={active ? 'page' : undefined}
            onPointerEnter={() => preloadSection(section)}
            onFocus={() => preloadSection(section)}
            className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
              active
                ? `${style.activeBg} font-semibold shadow-sm ring-1 ring-white/10`
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
            }`}
          >
            <span>{t(SECTION_LABELS[section])}</span>
            {badge && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                  active ? style.badgeBg : 'bg-slate-800 text-slate-300'
                }`}
              >
                {badge}
              </span>
            )}
          </a>
        )
      })}
    </nav>
  )
}
