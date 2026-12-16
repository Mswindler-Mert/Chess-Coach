import { lazyPage } from './lazyPage'
import type { Section } from './sections'

// The first screens load with the app; the rest (board, charts) load when opened or preloaded.
export const GamePage = lazyPage(() => import('./pages/GamePage').then((m) => m.GamePage))
export const PuzzlePage = lazyPage(() => import('./pages/PuzzlePage').then((m) => m.PuzzlePage))
export const EndgamesPage = lazyPage(() =>
  import('./pages/EndgamesPage').then((m) => m.EndgamesPage),
)
export const OpeningsPage = lazyPage(() =>
  import('./pages/OpeningsPage').then((m) => m.OpeningsPage),
)
export const TacticsPage = lazyPage(() => import('./pages/TacticsPage').then((m) => m.TacticsPage))
export const HangingPage = lazyPage(() => import('./pages/HangingPage').then((m) => m.HangingPage))
export const MatesPage = lazyPage(() => import('./pages/MatesPage').then((m) => m.MatesPage))
export const VisionPage = lazyPage(() => import('./pages/VisionPage').then((m) => m.VisionPage))
export const DashboardPage = lazyPage(() =>
  import('./pages/DashboardPage').then((m) => m.DashboardPage),
)
export const RivalsPage = lazyPage(() => import('./pages/RivalsPage').then((m) => m.RivalsPage))
export const ImportPage = lazyPage(() => import('./pages/ImportPage').then((m) => m.ImportPage))

type Preloadable = { preload: () => Promise<unknown> }

const SECTION_PAGES: Partial<Record<Section, Preloadable>> = {
  puzzles: PuzzlePage,
  endgames: EndgamesPage,
  openings: OpeningsPage,
  tactics: TacticsPage,
  hanging: HangingPage,
  mates: MatesPage,
  vision: VisionPage,
  dashboard: DashboardPage,
  rivals: RivalsPage,
}

const IDLE_PRELOAD_QUEUE: readonly Preloadable[] = [
  GamePage,
  PuzzlePage,
  HangingPage,
  MatesPage,
  VisionPage,
  OpeningsPage,
  TacticsPage,
  EndgamesPage,
  DashboardPage,
  RivalsPage,
  ImportPage,
]

export function preloadSection(section: Section): void {
  void SECTION_PAGES[section]?.preload()
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void) => number
  cancelIdleCallback?: (id: number) => void
}

/** Preloads all lazy page chunks sequentially while the browser is idle. */
export function preloadAllPagesIdle(): () => void {
  let cancelled = false
  let handle: number | null = null
  const win = window as IdleWindow
  const useIdle = typeof win.requestIdleCallback === 'function'

  const scheduleNext = (index: number) => {
    if (cancelled || index >= IDLE_PRELOAD_QUEUE.length) return
    const run = () => {
      handle = null
      if (cancelled) return
      const page = IDLE_PRELOAD_QUEUE[index]
      if (!page) return
      void page.preload().finally(() => {
        if (!cancelled) scheduleNext(index + 1)
      })
    }
    handle = useIdle ? win.requestIdleCallback!(run) : window.setTimeout(run, 2000)
  }

  scheduleNext(0)

  return () => {
    cancelled = true
    if (handle !== null) {
      if (useIdle && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(handle)
      } else {
        window.clearTimeout(handle)
      }
      handle = null
    }
  }
}
