import { useEffect, useSyncExternalStore } from 'react'
import { nextWords, recordingsOf, type Heard, type Shown } from '../../core/kids/spoken'
import type { KidLine } from '../../core/kids/types'
import { getLanguage, t, type Language } from '../../i18n'
import { duckSounds } from './sounds'
import { VoicePlayer } from './voicePlayer'

/**
 * The fox reads what it says. The recordings are in `public/voice/<language>` (see `npm run voice`);
 * a sentence without one is only written. Nothing here is loaded before the kids mode opens: then
 * the list comes first, each sound when it is needed, and the rest quietly in the background, so
 * that the voice also works offline.
 */
const LANGUAGES: readonly Language[] = ['tr']
const CACHE = 'kid-voice'
const STORAGE_KEY = 'chess-coach:kid-voice'
/** Between two sounds fetched ahead, to leave room for everything else. */
const PAUSE_MS = 200

const folder = () => `${import.meta.env.BASE_URL}voice/${getLanguage()}/`

function readSaved(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

interface VoiceState {
  on: boolean
  /** Sound files by the text they read. */
  files: ReadonlyMap<string, string>
}
let state: VoiceState = { on: readSaved(), files: new Map() }
const listeners = new Set<() => void>()

function setState(next: Partial<VoiceState>): void {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

export const useVoice = (): VoiceState =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )

/** Missing on a plain http address and in some private windows; then every sound is fetched again. */
const openCache = async (): Promise<Cache | null> => {
  try {
    return await caches.open(CACHE)
  } catch {
    return null
  }
}

/** A sound from this device, or else from the server. */
async function soundOf(
  file: string,
  signal?: AbortSignal,
  /** Told when the device would not keep the sound. */
  notKept?: () => void,
): Promise<Blob | null> {
  const url = folder() + file
  const cache = await openCache()
  const known = await cache?.match(url)
  if (known) return known.blob()
  const response = await fetch(url, signal ? { signal } : {})
  // A server for single-page apps answers a missing file with the page itself.
  if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) return null
  // A full disk is no reason to stay silent.
  await cache?.put(url, response.clone()).catch(() => notKept?.())
  return response.blob()
}

/** An address for every sound that was played. It stays: an old one may still be on its way. */
const sources = new Map<string, string>()
let player: VoicePlayer | null = null

const getPlayer = (): VoicePlayer =>
  (player ??= new VoicePlayer(
    new Audio(),
    async (line) => {
      const file = state.files.get(t(line))
      if (!file) return null
      const known = sources.get(folder() + file)
      if (known) return known
      const sound = await soundOf(file)
      if (!sound) return null
      const source = URL.createObjectURL(sound)
      sources.set(folder() + file, source)
      return source
    },
    duckSounds,
  ))

let heard: Heard | null = null
let leaving: number | undefined

const say = (lines: readonly KidLine[]) => {
  if (state.on && state.files.size > 0 && lines.length > 0) getPlayer().say(lines)
}

/** Reads what is on the screen once more, or for the first time. */
const sayAll = ({ title, lines }: Shown) => say([title, ...lines])

/** Reads what is new on the screen; the fox falls silent when the screen goes away. */
export function useReading({ title, turn, lines }: Shown): void {
  const key = lines.join()
  useEffect(() => {
    window.clearTimeout(leaving)
    const now = { title, turn, lines: key.split(',').filter(Boolean) as KidLine[] }
    const next = nextWords(heard, now)
    heard = next.heard
    say(next.words)
  }, [title, turn, key])
  useEffect(
    () => () => {
      // The next screen of the same lesson comes at once and goes on from here.
      leaving = window.setTimeout(() => {
        heard = null
        player?.stop()
      }, 0)
    },
    [],
  )
}

export const repeat = (): void => {
  if (heard) sayAll(heard.shown)
}

export const canRead = ({ on, files }: VoiceState, lines: readonly KidLine[]): boolean =>
  on && lines.some((line) => files.has(t(line)))

export function setVoice(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    // Not remembered; still applies until the page is closed.
  }
  if (!on) player?.stop()
  setState({ on })
}

/** Waits until the fox has finished its sentence, but not for ever. */
export const whenQuiet = (longest: number): Promise<unknown> =>
  Promise.race([
    player?.quiet() ?? Promise.resolve(),
    new Promise((resolve) => setTimeout(resolve, longest)),
  ])

/** The list from the server, or the last one when offline. */
async function loadIndex(signal: AbortSignal): Promise<unknown> {
  const url = `${folder()}index.json`
  const cache = await openCache()
  try {
    const response = await fetch(url, { cache: 'no-cache', signal })
    // A server that is down is the same as no network: the last list still holds.
    if (!response.ok) throw new Error(`no list: ${response.status}`)
    const copy = response.clone()
    const index: unknown = await response.json()
    await cache?.put(url, copy).catch(() => undefined)
    return index
  } catch {
    return (await cache?.match(url))?.json() ?? null
  }
}

type Connection = { saveData?: boolean; type?: string }

/** Several megabytes: not over a mobile connection, and not when the device asks to save data. */
const mayFetchAhead = (): boolean => {
  const { connection } = navigator as Navigator & { connection?: Connection }
  return !connection?.saveData && connection?.type !== 'cellular'
}

/** Throws away old versions, then fetches what is missing, one sound at a time. */
async function fetchAhead(files: readonly string[], signal: AbortSignal): Promise<void> {
  const cache = await openCache()
  if (!cache) return
  const wanted = new Set(
    [...files, 'index.json'].map((file) => new URL(folder() + file, window.location.href).href),
  )
  const kept = new Set<string>()
  for (const { url } of await cache.keys()) {
    if (wanted.has(url)) kept.add(url)
    else if (url.includes(folder())) await cache.delete(url)
  }
  if (!mayFetchAhead()) return
  for (const file of files) {
    if (kept.has(new URL(folder() + file, window.location.href).href)) continue
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    if (signal.aborted) return
    let full = false
    await soundOf(file, signal, () => (full = true))
    // No room: fetching the rest would only use up data, today and on every visit.
    if (full) return
  }
}

/** Whether the fox has a voice in this language. */
export const hasRecordings = async (signal: AbortSignal): Promise<boolean> =>
  LANGUAGES.includes(getLanguage()) && recordingsOf(await loadIndex(signal)).size > 0

/** The voice for as long as the kids mode is open; `ahead` also fetches what may come later. */
export function useVoiceFiles(ahead: boolean): void {
  const { on, files } = useVoice()

  useEffect(() => {
    if (!LANGUAGES.includes(getLanguage())) return
    const leave = new AbortController()
    void (async () => {
      const found = recordingsOf(await loadIndex(leave.signal))
      if (leave.signal.aborted || found.size === 0) return
      const first = state.files.size === 0
      setState({ files: found })
      // A task was open before the list arrived. Later visits have the list from the start.
      if (first && heard) sayAll(heard.shown)
    })()
    return () => leave.abort()
  }, [])

  useEffect(() => {
    if (!ahead || !on || files.size === 0) return
    const leave = new AbortController()
    // Offline, or the page is closing: the next visit goes on from there.
    void fetchAhead([...files.values()], leave.signal).catch(() => undefined)
    return () => leave.abort()
  }, [ahead, on, files])

  useEffect(() => {
    const tapped = () => {
      if (state.on && state.files.size > 0) getPlayer().tapped()
    }
    const hidden = () => {
      if (document.visibilityState === 'hidden') player?.stop()
    }
    // What counts as a tap differs from browser to browser.
    const taps = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const
    for (const kind of taps) document.addEventListener(kind, tapped, true)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      for (const kind of taps) document.removeEventListener(kind, tapped, true)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])
}
