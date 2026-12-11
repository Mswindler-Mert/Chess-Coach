import type { GameFilter } from '../core/games/filter'
import { createResultCache } from '../core/util/resultCache'
import type { DashboardData } from '../db/dashboard'
import type { RivalsLocalData } from '../db/rivals'
import type { OverviewBundle } from './pages/OverviewPage'

export const overviewPageCache = createResultCache<OverviewBundle>(8)
export const dashboardPageCache = createResultCache<DashboardData>(8)
export const rivalsPageCache = createResultCache<RivalsLocalData>(8)

export function filterCacheKey(username: string, filter: GameFilter): string {
  return `${username}|${filter.timeClasses.join(',')}|${filter.dateRange}`
}

export function clearPageCaches(): void {
  overviewPageCache.clear()
  dashboardPageCache.clear()
  rivalsPageCache.clear()
}
