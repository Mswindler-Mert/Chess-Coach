import { describe, expect, it } from 'vitest'
import {
  GROUP_SECTION_STORAGE_PREFIX,
  groupBadge,
  groupForRoute,
  groupForSection,
  hasCompletedOnboarding,
  markOnboardingCompleted,
  NAV_GROUPS,
  ONBOARDED_STORAGE_KEY,
  rememberGroupSection,
  resolveGroupSection,
  sectionBadge,
  type NavBadgeCounts,
  type NavGroup,
  type NavGroupId,
  type StorageLike,
} from './navGroups'
import { SECTION_STYLES, type Section } from './sections'

function requireGroup(id: NavGroupId): NavGroup {
  const group = NAV_GROUPS.find((g) => g.id === id)
  if (!group) throw new Error(`Missing nav group: ${id}`)
  return group
}

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Map<string, string>
} {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
  }
}

const throwingStorage: StorageLike = {
  getItem() {
    throw new Error('blocked')
  },
  setItem() {
    throw new Error('blocked')
  },
}

describe('NAV_GROUPS', () => {
  it('defines exactly 4 groups covering every section once', () => {
    expect(NAV_GROUPS.map((g) => g.id)).toEqual(['today', 'games', 'training', 'lessons'])

    const allGrouped = NAV_GROUPS.flatMap((g) => g.sections)
    const uniqueGrouped = new Set(allGrouped)
    const allSections = Object.keys(SECTION_STYLES) as Section[]

    expect(uniqueGrouped.size).toBe(allGrouped.length)
    expect(uniqueGrouped).toEqual(new Set(allSections))
  })
})

describe('groupForRoute & groupForSection', () => {
  it('maps routes to their active navigation group', () => {
    expect(groupForRoute({ name: 'overview', username: 'alice' })?.id).toBe('today')
    expect(groupForRoute({ name: 'games', username: 'alice' })?.id).toBe('games')
    expect(groupForRoute({ name: 'game', username: 'alice', id: 'g1' })?.id).toBe('games')
    expect(groupForRoute({ name: 'dashboard', username: 'alice' })?.id).toBe('games')
    expect(groupForRoute({ name: 'rivals', username: 'alice' })?.id).toBe('games')
    expect(groupForRoute({ name: 'puzzles', username: 'alice' })?.id).toBe('training')
    expect(groupForRoute({ name: 'pack', username: 'alice' })?.id).toBe('training')
    expect(groupForRoute({ name: 'pack', username: 'alice', theme: 'fork' })?.id).toBe('training')
    expect(groupForRoute({ name: 'hanging', username: 'alice' })?.id).toBe('training')
    expect(groupForRoute({ name: 'mates', username: 'alice' })?.id).toBe('training')
    expect(groupForRoute({ name: 'vision', username: 'alice' })?.id).toBe('training')
    expect(groupForRoute({ name: 'openings', username: 'alice' })?.id).toBe('lessons')
    expect(groupForRoute({ name: 'tactics', username: 'alice' })?.id).toBe('lessons')
    expect(groupForRoute({ name: 'videos', username: 'alice' })?.id).toBe('lessons')
    expect(groupForRoute({ name: 'endgames', username: 'alice' })?.id).toBe('lessons')
  })

  it('returns null for routes outside the user shell', () => {
    expect(groupForRoute({ name: 'home' })).toBeNull()
    expect(groupForRoute({ name: 'import' })).toBeNull()
    expect(groupForSection(null)).toBeNull()
  })
})

describe('rememberGroupSection & resolveGroupSection', () => {
  const gamesGroup = requireGroup('games')
  const todayGroup = requireGroup('today')
  const trainingGroup = requireGroup('training')

  it('defaults to the first section when nothing is stored', () => {
    const storage = memoryStorage()
    expect(resolveGroupSection(gamesGroup, storage)).toBe('games')
    expect(resolveGroupSection(trainingGroup, storage)).toBe('puzzles')
    expect(resolveGroupSection(todayGroup, storage)).toBe('overview')
  })

  it('remembers and restores the last visited sub-section in a group', () => {
    const storage = memoryStorage()
    rememberGroupSection('rivals', storage)
    rememberGroupSection('hanging', storage)

    expect(resolveGroupSection(gamesGroup, storage)).toBe('rivals')
    expect(resolveGroupSection(trainingGroup, storage)).toBe('hanging')
    expect(storage.data.get(`${GROUP_SECTION_STORAGE_PREFIX}games`)).toBe('rivals')
  })

  it('falls back to the first section when the stored value is invalid', () => {
    const storage = memoryStorage({
      [`${GROUP_SECTION_STORAGE_PREFIX}games`]: 'hanging',
      [`${GROUP_SECTION_STORAGE_PREFIX}training`]: 'not-a-section',
    })
    expect(resolveGroupSection(gamesGroup, storage)).toBe('games')
    expect(resolveGroupSection(trainingGroup, storage)).toBe('puzzles')
  })

  it('skips storage for single-section groups and handles blocked storage', () => {
    const storage = memoryStorage()
    rememberGroupSection('overview', storage)
    expect(storage.data.size).toBe(0)

    expect(() => rememberGroupSection('rivals', throwingStorage)).not.toThrow()
    expect(resolveGroupSection(gamesGroup, throwingStorage)).toBe('games')
    expect(resolveGroupSection(gamesGroup, null)).toBe('games')
  })
})

describe('sectionBadge & groupBadge', () => {
  const baseCounts: NavBadgeCounts = {
    puzzles: 5,
    hanging: 3,
    openingsDone: 2,
    openingsTotal: 10,
    tacticsDone: 1,
    tacticsTotal: 6,
  }

  it('formats individual section badges', () => {
    expect(sectionBadge('puzzles', baseCounts)).toBe('5')
    expect(sectionBadge('hanging', baseCounts)).toBe('3')
    expect(sectionBadge('openings', baseCounts)).toBe('2/10')
    expect(sectionBadge('tactics', baseCounts)).toBe('1/6')
    expect(sectionBadge('endgames', baseCounts)).toBeNull()
    expect(sectionBadge('pack', baseCounts)).toBeNull()
    expect(sectionBadge('mates', baseCounts)).toBeNull()
    expect(sectionBadge('vision', baseCounts)).toBeNull()
    expect(sectionBadge('games', baseCounts)).toBeNull()
  })

  it('aggregates pending and progress badges at the group level', () => {
    const today = requireGroup('today')
    const games = requireGroup('games')
    const training = requireGroup('training')
    const lessons = requireGroup('lessons')

    expect(groupBadge(today, baseCounts)).toBeNull()
    expect(groupBadge(games, baseCounts)).toBeNull()
    expect(groupBadge(training, baseCounts)).toBe('8')
    expect(groupBadge(lessons, baseCounts)).toBe('3/16')
  })

  it('hides badges when pending counts are zero or all lessons are completed', () => {
    const doneCounts: NavBadgeCounts = {
      puzzles: 0,
      hanging: 0,
      openingsDone: 10,
      openingsTotal: 10,
      tacticsDone: 6,
      tacticsTotal: 6,
    }
    const training = requireGroup('training')
    const lessons = requireGroup('lessons')

    expect(sectionBadge('puzzles', doneCounts)).toBeNull()
    expect(sectionBadge('hanging', doneCounts)).toBeNull()
    expect(sectionBadge('openings', doneCounts)).toBeNull()
    expect(sectionBadge('tactics', doneCounts)).toBeNull()
    expect(groupBadge(training, doneCounts)).toBeNull()
    expect(groupBadge(lessons, doneCounts)).toBeNull()
  })
})

describe('onboarding completion storage', () => {
  it('tracks completion via the expected localStorage key and tolerates blocked storage', () => {
    const storage = memoryStorage()
    expect(hasCompletedOnboarding(storage)).toBe(false)

    markOnboardingCompleted(storage)
    expect(storage.data.get(ONBOARDED_STORAGE_KEY)).toBe('1')
    expect(hasCompletedOnboarding(storage)).toBe(true)

    expect(hasCompletedOnboarding(null)).toBe(false)
    expect(hasCompletedOnboarding(throwingStorage)).toBe(false)
    expect(() => markOnboardingCompleted(throwingStorage)).not.toThrow()
  })
})
