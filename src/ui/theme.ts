import { useSyncExternalStore } from 'react'

export type ThemeId = 'carbon' | 'walnut' | 'night' | 'sunset' | 'aurora' | 'ocean' | 'navy'

export interface ThemeMeta {
  id: ThemeId
  /** A painted scene behind the app (glows, silhouette); flat themes only have the grid. */
  scene: boolean
  /** Small preview for the picker (CSS background). */
  preview: string
  /** Browser status bar / PWA theme-color. */
  metaColor: string
  /** Muted, eye-friendly chessboard square colours. */
  boardDark: string
  boardLight: string
}

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'carbon',
    scene: false,
    preview: 'linear-gradient(135deg, #17191e 55%, #e85d35 55%)',
    metaColor: '#0c0d10',
    boardDark: '#5e6a78',
    boardLight: '#cfd6de',
  },
  {
    id: 'walnut',
    scene: false,
    preview: 'linear-gradient(135deg, #1e1915 55%, #cfa057 55%)',
    metaColor: '#14110f',
    boardDark: '#9d7250',
    boardLight: '#decab0',
  },
  {
    id: 'night',
    scene: true,
    preview:
      'radial-gradient(circle at 78% 28%, #f3e9c6 0 9%, transparent 11%), radial-gradient(circle at 20% 25%, rgba(98,108,222,.8), transparent 60%), linear-gradient(to top, #120f26 0 26%, transparent 26%), linear-gradient(160deg, #0a0c1c, #150b20)',
    metaColor: '#080a14',
    boardDark: '#5c6590',
    boardLight: '#d8dbec',
  },
  {
    id: 'sunset',
    scene: true,
    preview:
      'radial-gradient(circle at 55% 72%, #ffd29a 0 14%, transparent 16%), radial-gradient(circle at 55% 80%, rgba(250,140,62,.9), transparent 62%), linear-gradient(to top, #2a0f22 0 26%, transparent 26%), linear-gradient(170deg, #2b1030, #4a1820)',
    metaColor: '#160a12',
    boardDark: '#9b6a72',
    boardLight: '#efd9cc',
  },
  {
    id: 'aurora',
    scene: true,
    preview:
      'linear-gradient(115deg, transparent 25%, rgba(30,200,135,.75) 40%, rgba(40,200,230,.45) 55%, transparent 70%), linear-gradient(to top, #08201c 0 26%, transparent 26%), linear-gradient(160deg, #03110f, #0a1020)',
    metaColor: '#04100f',
    boardDark: '#4f7e70',
    boardLight: '#d4e5da',
  },
  {
    id: 'ocean',
    scene: true,
    preview:
      'linear-gradient(170deg, transparent 38%, rgba(255,243,196,.35) 44%, transparent 52%), radial-gradient(circle at 30% 20%, rgba(56,120,240,.85), transparent 62%), linear-gradient(to top, #0a2448 0 26%, transparent 26%), linear-gradient(160deg, #020617, #0b1a3a)',
    metaColor: '#030817',
    boardDark: '#4f6b8e',
    boardLight: '#d1deea',
  },
]

/** The phone view's own default. Wide screens do not offer it. */
const NAVY: ThemeMeta = {
  id: 'navy',
  scene: false,
  preview: 'linear-gradient(135deg, #12305a 0 50%, #ffcf3f 50% 68%, #5b8fc9 68%)',
  metaColor: '#12305a',
  boardDark: '#5b8fc9',
  boardLight: '#e6effa',
}

/** The phone view has its own, separately saved choice between these. */
export const PHONE_THEMES: readonly ThemeMeta[] = [NAVY, THEMES.find((t) => t.id === 'carbon')!]

const THEME_MAP = Object.fromEntries([...THEMES, NAVY].map((t) => [t.id, t])) as Record<
  ThemeId,
  ThemeMeta
>

/** Themes that were removed, mapped to the closest new one so a saved choice still means something. */
const RENAMED: Record<string, ThemeId> = { forest: 'aurora', amber: 'sunset', obsidian: 'ocean' }

const STORAGE_KEY = 'chess-coach:theme'
const PHONE_STORAGE_KEY = 'chess-coach:phone-theme'
const listeners = new Set<() => void>()

function isThemeId(value: string | null): value is ThemeId {
  return THEMES.some((t) => t.id === value)
}

export function themeFromSaved(raw: string | null): ThemeId {
  if (isThemeId(raw)) return raw
  return raw && Object.hasOwn(RENAMED, raw) ? RENAMED[raw]! : 'carbon'
}

export function phoneThemeFromSaved(raw: string | null): ThemeId {
  return PHONE_THEMES.find((t) => t.id === raw)?.id ?? 'navy'
}

function readSaved(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null
  } catch {
    return null
  }
}

let current: ThemeId = themeFromSaved(readSaved(STORAGE_KEY))
let currentPhone: ThemeId = phoneThemeFromSaved(readSaved(PHONE_STORAGE_KEY))
let phoneMode = false

/** The theme on screen: the phone view and wide screens each keep their own choice. */
export function getTheme(): ThemeId {
  return phoneMode ? currentPhone : current
}

/** Switches between the phone view's theme and the wide-screen one. */
export function setPhoneMode(on: boolean): void {
  if (on === phoneMode) return
  phoneMode = on
  applyTheme()
  listeners.forEach((fn) => fn())
}

export function useThemeChoices(): readonly ThemeMeta[] {
  return useSyncExternalStore(subscribeTheme, themeChoices, themeChoices)
}

const themeChoices = () => (phoneMode ? PHONE_THEMES : THEMES)

export function applyTheme(id: ThemeId = getTheme()): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = id
  if (THEME_MAP[id].scene) root.dataset.scene = ''
  else delete root.dataset.scene
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_MAP[id].metaColor)
}

export function setTheme(next: ThemeId): void {
  if (next === getTheme()) return
  if (phoneMode) currentPhone = next
  else current = next
  try {
    globalThis.localStorage?.setItem(phoneMode ? PHONE_STORAGE_KEY : STORAGE_KEY, next)
  } catch {
    // Storage unavailable; still applies for this session.
  }
  applyTheme(next)
  listeners.forEach((fn) => fn())
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme(): ThemeId {
  return useSyncExternalStore(subscribeTheme, getTheme, getTheme)
}

export function useBoardColors(): {
  darkSquareStyle: { backgroundColor: string }
  lightSquareStyle: { backgroundColor: string }
} {
  const id = useTheme()
  const meta = THEME_MAP[id]
  return {
    darkSquareStyle: { backgroundColor: meta.boardDark },
    lightSquareStyle: { backgroundColor: meta.boardLight },
  }
}

export function isSceneTheme(id: ThemeId): boolean {
  return THEME_MAP[id].scene
}
