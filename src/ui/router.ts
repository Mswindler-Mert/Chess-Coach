import { useEffect, useState } from 'react'
import type { Color } from '../core/games/model'
import { isVideoId } from '../core/lessons/schema'
import type { LessonRole } from '../core/lessons/types'
import { PACK_THEMES } from '../core/pack/types'

// Hash routes work on GitHub Pages without any server-side fallback.
export type Route =
  | { name: 'home' }
  | { name: 'overview'; username: string }
  | { name: 'games'; username: string }
  | {
      name: 'rivals'
      username: string
      rival?: string
      tab?: 'scout' | 'nemesis' | 'clone'
      fen?: string
      color?: Color
    }
  | { name: 'game'; username: string; id: string; ply?: number; analyze?: boolean }
  | {
      name: 'import'
      gameId?: string
      url?: string
      username?: string
      pgn?: string
      tcn?: string
      headers?: string
      timestamps?: string
      analyze?: boolean
    }
  /** `focus` preselects a puzzle filter, e.g. a phase ("endgame") from the dashboard. */
  | { name: 'puzzles'; username: string; focus?: string }
  | { name: 'pack'; username: string; theme?: string }
  | { name: 'dashboard'; username: string }
  /** Optional `guide` and `line` jump directly into an interactive opening variation. */
  | { name: 'openings'; username: string; guide?: string; line?: string }
  | { name: 'hanging'; username: string; mode?: 'drills' | 'reflex' | 'check' }
  | { name: 'mates'; username: string }
  | { name: 'vision'; username: string }
  /** Interactive middlegame tactical mini-lessons. */
  | { name: 'tactics'; username: string; guide?: string; line?: string }
  /** Trap lessons: the list (`request`: with this video filled in to ask for), or one in a role. */
  | { name: 'videos'; username: string; lesson?: string; role?: LessonRole; request?: string }
  /** Phone view only: earlier games, or one of them. */
  | { name: 'history'; username: string; id?: string }
  /** Phone view only: links to every other section. */
  | { name: 'more'; username: string }
  /** Phone view only. */
  | { name: 'settings'; username: string }
  /** Without `lesson`: the list; with it, a curriculum id or an own drill id (`gameId:ply`). */
  | { name: 'endgames'; username: string; lesson?: string }
  /** Kids mode, without a user name. No `view`: its title screen. */
  | { name: 'kids'; view?: 'start' | 'map' | 'review' }
  | { name: 'kids'; view: 'stop' | 'star' | 'game'; id: string }
  /** The card of a piece on the table: how it moves. */
  | { name: 'kids'; view: 'piece'; id: string }
  /** One question from the grown-up's page, by its code; nothing is recorded there. */
  | { name: 'kids'; view: 'look'; id: string }
  /** Questions somebody picked for the child: the ones that wait, or new ones by their code. */
  | { name: 'kids'; view: 'challenge'; id?: string }
  /** How the kids mode is going, for the grown-up. */
  | { name: 'journey' }

export function parseRoute(hash: string): Route {
  const clean = hash.replace(/^#\/?/, '')
  const qIndex = clean.indexOf('?')
  const pathStr = qIndex >= 0 ? clean.slice(0, qIndex) : clean
  const queryStr = qIndex >= 0 ? clean.slice(qIndex + 1) : ''
  let parts: string[]
  try {
    parts = pathStr
      .split('/')
      .filter(Boolean)
      .map((p) => decodeURIComponent(p))
  } catch {
    // A malformed percent-escape must not take the whole app down.
    return { name: 'home' }
  }
  if (parts[0] === 'import') {
    const params = new URLSearchParams(queryStr)
    const gameId = params.get('gameId')?.trim() || undefined
    const url = params.get('url')?.trim() || undefined
    const username = params.get('username')?.trim() || undefined
    const pgn = params.get('pgn')?.trim() || undefined
    const tcn = params.get('tcn')?.trim() || undefined
    const headers = params.get('headers')?.trim() || undefined
    const timestamps = params.get('timestamps')?.trim() || undefined
    const analyze = params.get('analyze') !== '0'
    return {
      name: 'import',
      ...(gameId ? { gameId } : {}),
      ...(url ? { url } : {}),
      ...(username ? { username } : {}),
      ...(pgn ? { pgn } : {}),
      ...(tcn ? { tcn } : {}),
      ...(headers ? { headers } : {}),
      ...(timestamps ? { timestamps } : {}),
      analyze,
    }
  }
  if (parts[0] === 'journey') return { name: 'journey' }
  if (parts[0] === 'kids') {
    const [, view, id] = parts
    if (view === 'start' || view === 'map' || view === 'review') return { name: 'kids', view }
    const named = ['stop', 'star', 'game', 'look', 'piece'] as const
    const known = named.find((name) => name === view)
    if (known && id) {
      return { name: 'kids', view: known, id }
    }
    if (view === 'challenge') return { name: 'kids', view, ...(id ? { id } : {}) }
    return { name: 'kids' }
  }
  if (parts[0] === 'u' && parts[1]) {
    if (parts[2] === 'game' && parts[3]) {
      const ply = Number(parts[4])
      const params = new URLSearchParams(queryStr)
      const analyze = params.get('analyze') === '1'
      return {
        name: 'game',
        username: parts[1],
        id: parts[3],
        ...(Number.isInteger(ply) && ply > 0 ? { ply } : {}),
        ...(analyze ? { analyze: true } : {}),
      }
    }
    if (parts[2] === 'puzzles') {
      return parts[3]
        ? { name: 'puzzles', username: parts[1], focus: parts[3] }
        : { name: 'puzzles', username: parts[1] }
    }
    if (parts[2] === 'pack') {
      const theme =
        parts[3] && (PACK_THEMES as readonly string[]).includes(parts[3]) ? parts[3] : undefined
      return theme
        ? { name: 'pack', username: parts[1], theme }
        : { name: 'pack', username: parts[1] }
    }
    if (parts[2] === 'games') return { name: 'games', username: parts[1] }
    if (parts[2] === 'history') {
      return parts[3]
        ? { name: 'history', username: parts[1], id: parts[3] }
        : { name: 'history', username: parts[1] }
    }
    if (parts[2] === 'more') return { name: 'more', username: parts[1] }
    if (parts[2] === 'settings') return { name: 'settings', username: parts[1] }
    if (parts[2] === 'rivals') {
      const params = new URLSearchParams(queryStr)
      const tabParam = params.get('tab')
      const tab =
        tabParam === 'scout' || tabParam === 'nemesis' || tabParam === 'clone'
          ? tabParam
          : undefined
      const fen = params.get('fen') || undefined
      const colorParam = params.get('color')
      const color: Color | undefined =
        colorParam === 'white' || colorParam === 'black' ? colorParam : undefined
      return {
        name: 'rivals',
        username: parts[1],
        ...(parts[3] ? { rival: parts[3] } : {}),
        ...(tab ? { tab } : {}),
        ...(fen ? { fen } : {}),
        ...(color ? { color } : {}),
      }
    }
    if (parts[2] === 'dashboard') return { name: 'dashboard', username: parts[1] }
    if (parts[2] === 'openings') {
      if (parts[3] && parts[4]) {
        return { name: 'openings', username: parts[1], guide: parts[3], line: parts[4] }
      }
      if (parts[3]) return { name: 'openings', username: parts[1], guide: parts[3] }
      return { name: 'openings', username: parts[1] }
    }
    if (parts[2] === 'hanging') {
      if (parts[3] === 'reflex') return { name: 'hanging', username: parts[1], mode: 'reflex' }
      if (parts[3] === 'check') return { name: 'hanging', username: parts[1], mode: 'check' }
      return { name: 'hanging', username: parts[1] }
    }
    if (parts[2] === 'mates') return { name: 'mates', username: parts[1] }
    if (parts[2] === 'vision') return { name: 'vision', username: parts[1] }
    if (parts[2] === 'tactics') {
      if (parts[3] && parts[4]) {
        return { name: 'tactics', username: parts[1], guide: parts[3], line: parts[4] }
      }
      if (parts[3]) return { name: 'tactics', username: parts[1], guide: parts[3] }
      return { name: 'tactics', username: parts[1] }
    }
    if (parts[2] === 'videos') {
      const role = parts[4] === 'attack' || parts[4] === 'refute' ? parts[4] : undefined
      const request = new URLSearchParams(queryStr).get('request')
      return {
        name: 'videos',
        username: parts[1],
        ...(parts[3] ? { lesson: parts[3] } : {}),
        ...(role ? { role } : {}),
        ...(!parts[3] && isVideoId(request) ? { request } : {}),
      }
    }
    if (parts[2] === 'endgames') {
      return parts[3]
        ? { name: 'endgames', username: parts[1], lesson: parts[3] }
        : { name: 'endgames', username: parts[1] }
    }
    return { name: 'overview', username: parts[1] }
  }
  return { name: 'home' }
}

export function routeHref(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/'
    case 'overview':
      return `#/u/${encodeURIComponent(route.username)}`
    case 'games':
      return `#/u/${encodeURIComponent(route.username)}/games`
    case 'rivals': {
      const base = `#/u/${encodeURIComponent(route.username)}/rivals${
        route.rival ? `/${encodeURIComponent(route.rival)}` : ''
      }`
      const params = new URLSearchParams()
      if (route.tab) params.set('tab', route.tab)
      if (route.fen) params.set('fen', route.fen)
      if (route.color) params.set('color', route.color)
      const q = params.toString()
      return q ? `${base}?${q}` : base
    }
    case 'game': {
      const base = `#/u/${encodeURIComponent(route.username)}/game/${encodeURIComponent(route.id)}${
        route.ply ? `/${route.ply}` : ''
      }`
      return route.analyze ? `${base}?analyze=1` : base
    }
    case 'import': {
      const params = new URLSearchParams()
      if (route.gameId) params.set('gameId', route.gameId)
      if (route.url) params.set('url', route.url)
      if (route.username) params.set('username', route.username)
      if (route.pgn) params.set('pgn', route.pgn)
      if (route.tcn) params.set('tcn', route.tcn)
      if (route.headers) params.set('headers', route.headers)
      if (route.timestamps) params.set('timestamps', route.timestamps)
      if (route.analyze === false) params.set('analyze', '0')
      const q = params.toString()
      return q ? `#/import?${q}` : '#/import'
    }
    case 'puzzles':
      return `#/u/${encodeURIComponent(route.username)}/puzzles${
        route.focus ? `/${encodeURIComponent(route.focus)}` : ''
      }`
    case 'pack':
      return `#/u/${encodeURIComponent(route.username)}/pack${
        route.theme ? `/${encodeURIComponent(route.theme)}` : ''
      }`
    case 'history':
      return `#/u/${encodeURIComponent(route.username)}/history${
        route.id ? `/${encodeURIComponent(route.id)}` : ''
      }`
    case 'more':
      return `#/u/${encodeURIComponent(route.username)}/more`
    case 'settings':
      return `#/u/${encodeURIComponent(route.username)}/settings`
    case 'dashboard':
      return `#/u/${encodeURIComponent(route.username)}/dashboard`
    case 'openings': {
      const base = `#/u/${encodeURIComponent(route.username)}/openings`
      if (route.guide && route.line) {
        return `${base}/${encodeURIComponent(route.guide)}/${encodeURIComponent(route.line)}`
      }
      return route.guide ? `${base}/${encodeURIComponent(route.guide)}` : base
    }
    case 'hanging':
      if (route.mode === 'reflex') return `#/u/${encodeURIComponent(route.username)}/hanging/reflex`
      if (route.mode === 'check') return `#/u/${encodeURIComponent(route.username)}/hanging/check`
      return `#/u/${encodeURIComponent(route.username)}/hanging`
    case 'mates':
      return `#/u/${encodeURIComponent(route.username)}/mates`
    case 'vision':
      return `#/u/${encodeURIComponent(route.username)}/vision`
    case 'tactics': {
      const base = `#/u/${encodeURIComponent(route.username)}/tactics`
      if (route.guide && route.line) {
        return `${base}/${encodeURIComponent(route.guide)}/${encodeURIComponent(route.line)}`
      }
      return route.guide ? `${base}/${encodeURIComponent(route.guide)}` : base
    }
    case 'videos': {
      const base = `#/u/${encodeURIComponent(route.username)}/videos`
      if (!route.lesson) return route.request ? `${base}?request=${route.request}` : base
      return `${base}/${encodeURIComponent(route.lesson)}${route.role ? `/${route.role}` : ''}`
    }
    case 'endgames':
      return `#/u/${encodeURIComponent(route.username)}/endgames${
        route.lesson ? `/${encodeURIComponent(route.lesson)}` : ''
      }`
    case 'journey':
      return '#/journey'
    case 'kids':
      return ['#/kids', route.view, 'id' in route && route.id && encodeURIComponent(route.id)]
        .filter(Boolean)
        .join('/')
  }
}

/** The whole address, for a message to another phone. */
export const fullAddress = (route: Route): string =>
  new URL(import.meta.env.BASE_URL + routeHref(route), window.location.origin).href

/** The route a wide screen shows instead of a screen that only the phone view has. */
export function desktopRoute(route: Route): Route {
  switch (route.name) {
    case 'history':
      return route.id
        ? { name: 'game', username: route.username, id: route.id }
        : { name: 'games', username: route.username }
    case 'more':
    case 'settings':
      return { name: 'overview', username: route.username }
    default:
      return route
  }
}

let marked = false

/** Marks the page the app was opened on; the mark stays with that place in the history. */
function markEntry(): void {
  if (marked) return
  marked = true
  window.history.replaceState({ entry: true }, '')
}

/** Whether "back" stays inside the app: it does not on the page the app was opened on. */
export const canGoBack = (): boolean =>
  (window.history.state as { entry?: boolean } | null)?.entry !== true

export function navigate(route: Route): void {
  window.location.hash = routeHref(route)
}

/**
 * Sends on from a page that cannot be shown. It takes that page's place in the history, so "back"
 * does not run into it again and again.
 */
export function redirect(route: Route): void {
  const { state } = window.history
  window.location.replace(routeHref(route))
  // The new page takes over the old one's place, and with it the mark of the first page.
  window.history.replaceState(state, '')
}

export function useRoute(): Route {
  const [state, setState] = useState(() => {
    markEntry()
    const hash = window.location.hash
    return { hash, route: parseRoute(hash) }
  })
  useEffect(() => {
    const sync = (scroll: boolean) => {
      const hash = window.location.hash
      setState((prev) => (prev.hash === hash ? prev : { hash, route: parseRoute(hash) }))
      if (scroll) window.scrollTo(0, 0)
    }
    const onChange = () => sync(true)
    window.addEventListener('hashchange', onChange)
    // Catch a hash change that fired between the first render and attaching the listener.
    sync(false)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return state.route
}
