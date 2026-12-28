import type { MessageKey } from '../i18n'
import type { Route } from './router'
import { activeSection, type Section } from './sections'

export type NavGroupId = 'today' | 'games' | 'training' | 'lessons'
export type NavGroupIcon = 'today' | 'games' | 'training' | 'lessons'

export interface NavGroup {
  readonly id: NavGroupId
  readonly label: MessageKey
  readonly icon: NavGroupIcon
  readonly sections: readonly [Section, ...Section[]]
}

/**
 * Single source of truth for the 4 primary navigation groups.
 * Adding a new training exercise or lesson only requires appending its Section id here.
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'today',
    label: 'nav.group.today',
    icon: 'today',
    sections: ['overview'],
  },
  {
    id: 'games',
    label: 'nav.group.games',
    icon: 'games',
    sections: ['games', 'dashboard', 'rivals'],
  },
  {
    id: 'training',
    label: 'nav.group.training',
    icon: 'training',
    sections: ['puzzles', 'pack', 'hanging', 'mates', 'vision'],
  },
  {
    id: 'lessons',
    label: 'nav.group.lessons',
    icon: 'lessons',
    sections: ['openings', 'videos', 'tactics', 'endgames'],
  },
]

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface NavBadgeCounts {
  puzzles: number
  hanging: number
  openingsDone: number
  openingsTotal: number
  tacticsDone: number
  tacticsTotal: number
}

export const GROUP_SECTION_STORAGE_PREFIX = 'chess-coach:group-section:'
export const ONBOARDED_STORAGE_KEY = 'chess-coach:onboarded'

function defaultSessionStorage(): StorageLike | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

function defaultLocalStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** Finds the navigation group containing `section`, or `null` when outside any group. */
export function groupForSection(section: Section | null): NavGroup | null {
  if (!section) return null
  return NAV_GROUPS.find((group) => group.sections.includes(section)) ?? null
}

/** Maps any app route to its active navigation group (e.g. `game` → `games` group). */
export function groupForRoute(route: Route): NavGroup | null {
  return groupForSection(activeSection(route))
}

/** Remembers the most recently opened sub-section for multi-section groups. */
export function rememberGroupSection(
  section: Section,
  storage: StorageLike | null = defaultSessionStorage(),
): void {
  const group = groupForSection(section)
  if (!group || group.sections.length <= 1 || !storage) return
  try {
    storage.setItem(`${GROUP_SECTION_STORAGE_PREFIX}${group.id}`, section)
  } catch {
    // Ignore blocked storage (e.g. private browsing).
  }
}

/** Returns the last visited sub-section in `group`, falling back to its first section. */
export function resolveGroupSection(
  group: NavGroup,
  storage: StorageLike | null = defaultSessionStorage(),
): Section {
  if (group.sections.length === 1 || !storage) return group.sections[0]
  try {
    const saved = storage.getItem(`${GROUP_SECTION_STORAGE_PREFIX}${group.id}`)
    if (saved && (group.sections as readonly string[]).includes(saved)) {
      return saved as Section
    }
  } catch {
    // Ignore blocked storage.
  }
  return group.sections[0]
}

/** Formats the individual badge for a sub-tab section. */
export function sectionBadge(section: Section, counts: NavBadgeCounts): string | null {
  if (section === 'puzzles') return counts.puzzles > 0 ? String(counts.puzzles) : null
  if (section === 'hanging') return counts.hanging > 0 ? String(counts.hanging) : null
  if (section === 'openings') {
    return counts.openingsDone < counts.openingsTotal
      ? `${counts.openingsDone}/${counts.openingsTotal}`
      : null
  }
  if (section === 'tactics') {
    return counts.tacticsDone < counts.tacticsTotal
      ? `${counts.tacticsDone}/${counts.tacticsTotal}`
      : null
  }
  return null
}

/** Aggregates section badges at the navigation group level. */
export function groupBadge(group: NavGroup, counts: NavBadgeCounts): string | null {
  let pending = 0
  let hasPendingSection = false
  let done = 0
  let total = 0

  for (const section of group.sections) {
    if (section === 'puzzles') {
      hasPendingSection = true
      pending += Math.max(0, counts.puzzles)
    } else if (section === 'hanging') {
      hasPendingSection = true
      pending += Math.max(0, counts.hanging)
    } else if (section === 'openings') {
      done += Math.max(0, counts.openingsDone)
      total += Math.max(0, counts.openingsTotal)
    } else if (section === 'tactics') {
      done += Math.max(0, counts.tacticsDone)
      total += Math.max(0, counts.tacticsTotal)
    }
  }

  if (hasPendingSection && pending > 0) return String(pending)
  if (total > 0 && done < total) return `${done}/${total}`
  return null
}

/** Returns true if onboarding has already been completed or dismissed on this device. */
export function hasCompletedOnboarding(
  storage: StorageLike | null = defaultLocalStorage(),
): boolean {
  if (!storage) return false
  try {
    return storage.getItem(ONBOARDED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** Marks onboarding as seen on this device so it won't auto-open again. */
export function markOnboardingCompleted(storage: StorageLike | null = defaultLocalStorage()): void {
  if (!storage) return
  try {
    storage.setItem(ONBOARDED_STORAGE_KEY, '1')
  } catch {
    // Ignore blocked storage.
  }
}
