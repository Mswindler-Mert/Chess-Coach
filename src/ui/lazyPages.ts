import { lazyPage } from './lazyPage'
import type { Section } from './sections'

// HomePage loads eagerly on `#/`; all user sections load on demand or after idle settle.
export const OverviewPage = lazyPage(() =>
  import('./pages/OverviewPage').then((m) => m.OverviewPage),
)
export const GamesPage = lazyPage(() => import('./pages/GamesPage').then((m) => m.GamesPage))
export const GamePage = lazyPage(() => import('./pages/GamePage').then((m) => m.GamePage))
export const PuzzlePage = lazyPage(() => import('./pages/PuzzlePage').then((m) => m.PuzzlePage))
export const PackPage = lazyPage(() => import('./pages/PackPage').then((m) => m.PackPage))
export const EndgamesPage = lazyPage(() =>
  import('./pages/EndgamesPage').then((m) => m.EndgamesPage),
)
export const OpeningsPage = lazyPage(() =>
  import('./pages/OpeningsPage').then((m) => m.OpeningsPage),
)
export const TacticsPage = lazyPage(() => import('./pages/TacticsPage').then((m) => m.TacticsPage))
export const VideosPage = lazyPage(() => import('./pages/VideosPage').then((m) => m.VideosPage))
export const HangingPage = lazyPage(() => import('./pages/HangingPage').then((m) => m.HangingPage))
export const MatesPage = lazyPage(() => import('./pages/MatesPage').then((m) => m.MatesPage))
export const VisionPage = lazyPage(() => import('./pages/VisionPage').then((m) => m.VisionPage))
export const DashboardPage = lazyPage(() =>
  import('./pages/DashboardPage').then((m) => m.DashboardPage),
)
export const RivalsPage = lazyPage(() => import('./pages/RivalsPage').then((m) => m.RivalsPage))
export const ImportPage = lazyPage(() => import('./pages/ImportPage').then((m) => m.ImportPage))

/** Kids mode; grown-ups never load it. */
export const KidsApp = lazyPage(() => import('./kids/KidsApp').then((m) => m.KidsApp))

/** How the kids mode is going, for the grown-up. */
export const JourneyPage = lazyPage(() => import('./pages/JourneyPage').then((m) => m.JourneyPage))

/** The phone view; wide screens never load it. */
export const PhoneApp = lazyPage(() => import('./phone/PhoneApp').then((m) => m.PhoneApp))

export type Preloadable = { preload: () => Promise<unknown> }

const SECTION_PAGES: Record<Section, Preloadable> = {
  overview: OverviewPage,
  games: GamesPage,
  puzzles: PuzzlePage,
  pack: PackPage,
  endgames: EndgamesPage,
  openings: OpeningsPage,
  tactics: TacticsPage,
  videos: VideosPage,
  hanging: HangingPage,
  mates: MatesPage,
  vision: VisionPage,
  dashboard: DashboardPage,
  rivals: RivalsPage,
}

const IDLE_PRELOAD_QUEUE: readonly Preloadable[] = [
  OverviewPage,
  GamesPage,
  GamePage,
  PuzzlePage,
  PackPage,
  HangingPage,
  MatesPage,
  VisionPage,
  OpeningsPage,
  TacticsPage,
  VideosPage,
  EndgamesPage,
  DashboardPage,
  RivalsPage,
  ImportPage,
]

export const IDLE_PRELOAD_SETTLE_MS = 1200

export function preloadSection(section: Section): void {
  void SECTION_PAGES[section]?.preload()
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void) => number
  cancelIdleCallback?: (id: number) => void
}

/**
 * Preloads all lazy page chunks sequentially while the browser is idle, waiting for an initial
 * settling delay so cold-start rendering and IndexedDB hydration never compete with chunk fetches.
 */
export function preloadAllPagesIdle(
  queue: readonly Preloadable[] = IDLE_PRELOAD_QUEUE,
  settleDelayMs = IDLE_PRELOAD_SETTLE_MS,
): () => void {
  let cancelled = false
  let settleHandle: number | null = null
  let idleHandle: number | null = null
  const win = window as IdleWindow
  const useIdle = typeof win.requestIdleCallback === 'function'

  const scheduleNext = (index: number) => {
    if (cancelled || index >= queue.length) return
    const run = () => {
      idleHandle = null
      if (cancelled) return
      const page = queue[index]
      if (!page) return
      void page.preload().finally(() => {
        if (!cancelled) scheduleNext(index + 1)
      })
    }
    idleHandle = useIdle ? win.requestIdleCallback!(run) : window.setTimeout(run, 2000)
  }

  settleHandle = window.setTimeout(() => {
    settleHandle = null
    if (!cancelled) scheduleNext(0)
  }, settleDelayMs)

  return () => {
    cancelled = true
    if (settleHandle !== null) {
      window.clearTimeout(settleHandle)
      settleHandle = null
    }
    if (idleHandle !== null) {
      if (useIdle && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle)
      } else {
        window.clearTimeout(idleHandle)
      }
      idleHandle = null
    }
  }
}
