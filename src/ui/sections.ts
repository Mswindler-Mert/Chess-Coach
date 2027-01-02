import type { MessageKey } from '../i18n'
import type { Route } from './router'

export type Section =
  | 'overview'
  | 'games'
  | 'rivals'
  | 'puzzles'
  | 'pack'
  | 'hanging'
  | 'mates'
  | 'vision'
  | 'openings'
  | 'tactics'
  | 'videos'
  | 'endgames'
  | 'dashboard'

export const SECTION_LABELS: Record<Section, MessageKey> = {
  overview: 'nav.overview',
  games: 'nav.games',
  rivals: 'nav.rivals',
  puzzles: 'nav.puzzles',
  pack: 'nav.pack',
  hanging: 'nav.hanging',
  mates: 'nav.mates',
  vision: 'nav.vision',
  openings: 'nav.openings',
  tactics: 'nav.tactics',
  videos: 'nav.videos',
  endgames: 'nav.endgames',
  dashboard: 'nav.dashboard',
}

export interface SectionStyle {
  /** Subtle ambient background tint for the active page. */
  pageGlow: string
  /** Accent classes for sidebar icon box, active item, and mobile highlight. */
  iconBg: string
  iconText: string
  activeBg: string
  activeBorder: string
  badgeBg: string
  mobileText: string
}

export const SECTION_STYLES: Record<Section, SectionStyle> = {
  overview: {
    pageGlow: 'rgba(234, 179, 8, 0.11)',
    iconBg: 'bg-amber-500/15',
    iconText: 'text-amber-400',
    activeBg: 'bg-amber-500/18 text-amber-100',
    activeBorder: 'border-l-amber-400',
    badgeBg: 'bg-amber-500 text-slate-950',
    mobileText: 'text-amber-400',
  },
  games: {
    pageGlow: 'rgba(56, 189, 248, 0.10)',
    iconBg: 'bg-sky-500/15',
    iconText: 'text-sky-400',
    activeBg: 'bg-sky-500/18 text-sky-100',
    activeBorder: 'border-l-sky-400',
    badgeBg: 'bg-sky-500 text-slate-950',
    mobileText: 'text-sky-400',
  },
  rivals: {
    pageGlow: 'rgba(232, 121, 249, 0.11)',
    iconBg: 'bg-fuchsia-500/15',
    iconText: 'text-fuchsia-400',
    activeBg: 'bg-fuchsia-500/18 text-fuchsia-100',
    activeBorder: 'border-l-fuchsia-400',
    badgeBg: 'bg-fuchsia-500 text-white',
    mobileText: 'text-fuchsia-400',
  },
  puzzles: {
    pageGlow: 'rgba(249, 115, 22, 0.11)',
    iconBg: 'bg-orange-500/15',
    iconText: 'text-orange-400',
    activeBg: 'bg-orange-500/18 text-orange-100',
    activeBorder: 'border-l-orange-400',
    badgeBg: 'bg-orange-500 text-white',
    mobileText: 'text-orange-400',
  },
  pack: {
    pageGlow: 'rgba(234, 179, 8, 0.11)',
    iconBg: 'bg-yellow-500/15',
    iconText: 'text-yellow-400',
    activeBg: 'bg-yellow-500/18 text-yellow-100',
    activeBorder: 'border-l-yellow-400',
    badgeBg: 'bg-yellow-500 text-slate-950',
    mobileText: 'text-yellow-400',
  },
  hanging: {
    pageGlow: 'rgba(244, 63, 94, 0.11)',
    iconBg: 'bg-rose-500/15',
    iconText: 'text-rose-400',
    activeBg: 'bg-rose-500/18 text-rose-100',
    activeBorder: 'border-l-rose-400',
    badgeBg: 'bg-rose-500 text-white',
    mobileText: 'text-rose-400',
  },
  mates: {
    pageGlow: 'rgba(132, 204, 22, 0.11)',
    iconBg: 'bg-lime-500/15',
    iconText: 'text-lime-400',
    activeBg: 'bg-lime-500/18 text-lime-100',
    activeBorder: 'border-l-lime-400',
    badgeBg: 'bg-lime-500 text-slate-950',
    mobileText: 'text-lime-400',
  },
  vision: {
    pageGlow: 'rgba(16, 185, 129, 0.11)',
    iconBg: 'bg-emerald-500/15',
    iconText: 'text-emerald-400',
    activeBg: 'bg-emerald-500/18 text-emerald-100',
    activeBorder: 'border-l-emerald-400',
    badgeBg: 'bg-emerald-500 text-slate-950',
    mobileText: 'text-emerald-400',
  },
  openings: {
    pageGlow: 'rgba(16, 185, 129, 0.11)',
    iconBg: 'bg-teal-500/15',
    iconText: 'text-teal-400',
    activeBg: 'bg-teal-500/18 text-teal-100',
    activeBorder: 'border-l-teal-400',
    badgeBg: 'bg-teal-500/25 text-teal-200',
    mobileText: 'text-teal-400',
  },
  tactics: {
    pageGlow: 'rgba(99, 102, 241, 0.11)',
    iconBg: 'bg-indigo-500/15',
    iconText: 'text-indigo-400',
    activeBg: 'bg-indigo-500/18 text-indigo-100',
    activeBorder: 'border-l-indigo-400',
    badgeBg: 'bg-indigo-500/25 text-indigo-200',
    mobileText: 'text-indigo-400',
  },
  videos: {
    pageGlow: 'rgba(239, 68, 68, 0.10)',
    iconBg: 'bg-red-500/15',
    iconText: 'text-red-400',
    activeBg: 'bg-red-500/18 text-red-100',
    activeBorder: 'border-l-red-400',
    badgeBg: 'bg-red-500 text-white',
    mobileText: 'text-red-400',
  },
  endgames: {
    pageGlow: 'rgba(168, 85, 247, 0.11)',
    iconBg: 'bg-violet-500/15',
    iconText: 'text-violet-400',
    activeBg: 'bg-violet-500/18 text-violet-100',
    activeBorder: 'border-l-violet-400',
    badgeBg: 'bg-violet-500 text-white',
    mobileText: 'text-violet-400',
  },
  dashboard: {
    pageGlow: 'rgba(6, 182, 212, 0.10)',
    iconBg: 'bg-cyan-500/15',
    iconText: 'text-cyan-400',
    activeBg: 'bg-cyan-500/18 text-cyan-100',
    activeBorder: 'border-l-cyan-400',
    badgeBg: 'bg-cyan-500 text-slate-950',
    mobileText: 'text-cyan-400',
  },
}

export function activeSection(route: Route): Section | null {
  if (route.name === 'home' || route.name === 'import') return null
  if (route.name === 'kids' || route.name === 'journey') return null
  if (route.name === 'game' || route.name === 'history') return 'games'
  if (route.name === 'more' || route.name === 'settings') return null
  return route.name
}
