import { isVideoId } from './schema'
import type { LessonVideo } from './types'

export interface CurationConfig {
  /** How many videos the look at the channels may read in a day; pasted links come on top. */
  maxVideosPerDay: number
  maxAgeDays: number
  /** Only this much of a video is read; keeps one long video from using up the quota. */
  maxVideoSeconds: number
  /** Models for the two independent readings. */
  readers: [string, string]
  /** A title must name one of these to be read… */
  openings: { name: string; keywords: string[] }[]
  /** …and none of these: games and tournaments mention openings too, but teach none. */
  skip: string[]
  channels: { name: string; channelId: string; enabled: boolean }[]
}

export const CHANNEL_ID = /^UC[\w-]{22}$/
const DAY_MS = 24 * 60 * 60 * 1000

/** Reads `config/video-lessons.json`. Throws, since a person wrote it and should see the problem. */
export function readCurationConfig(input: unknown): CurationConfig {
  const c = input as CurationConfig
  const count = (n: unknown, max: number) =>
    typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= max
  if (!count(c.maxVideosPerDay, 10)) throw new Error('config: maxVideosPerDay must be 1–10')
  if (!count(c.maxAgeDays, 365)) throw new Error('config: maxAgeDays must be 1–365')
  if (!count(c.maxVideoSeconds, 3600)) throw new Error('config: maxVideoSeconds must be 1–3600')
  if (c.readers?.length !== 2 || !c.readers.every((m) => /^[\w.-]+$/.test(m))) {
    throw new Error('config: readers must be two model names')
  }
  if (!c.openings?.length || !c.openings.every((o) => o.keywords?.length > 0)) {
    throw new Error('config: every opening needs keywords')
  }
  if (!Array.isArray(c.skip) || !c.skip.every((word) => typeof word === 'string' && word.trim())) {
    throw new Error('config: skip must be a list of words')
  }
  for (const channel of c.channels) {
    if (channel.enabled && !CHANNEL_ID.test(channel.channelId)) {
      throw new Error(`config: ${channel.name} has no real channel id; fill it in or disable it`)
    }
  }
  return c
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const decodeXml = (text: string): string =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    const code = dec ? Number(dec) : hex ? Number.parseInt(hex, 16) : null
    if (code !== null) return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    return ENTITIES[name as string] ?? all
  })

/** Titles and names come from strangers: one line of plain text, no markup, no links. */
export function plainTitle(text: string, max = 200): string {
  const plain = text
    .replace(/https?:\/\/\S*|www\.\S*/gi, '')
    .replace(/[<>\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return [...plain].slice(0, max).join('') || 'YouTube'
}

/** Videos of a YouTube feed. Entries that do not look right are left out. */
export function parseFeed(xml: string, channel: string): LessonVideo[] {
  const videos: LessonVideo[] = []
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const tag = (name: string) => entry!.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]
    const id = tag('yt:videoId')
    const publishedAt = tag('published')?.slice(0, 10)
    if (!isVideoId(id) || !publishedAt || !/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) continue
    videos.push({
      id,
      title: plainTitle(decodeXml(tag('title') ?? '')),
      channel: plainTitle(channel, 90),
      publishedAt,
    })
  }
  return videos
}

const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('ı', 'i')
    .replaceAll('’', "'")
const TRAP_WORDS = /\b(traps?|tuzak\w*|tricks?|gambits?|gambit\w*|checkmate|mat|punish\w*|cheapo)\b/

/**
 * Picks the videos worth reading: new, about one of the openings, not seen before. Titles that
 * mention a trap come first, then the newest.
 */
export function selectVideos(
  videos: readonly LessonVideo[],
  config: CurationConfig,
  known: ReadonlySet<string>,
  now: number,
  limit = config.maxVideosPerDay,
): LessonVideo[] {
  const keywords = config.openings.flatMap((o) => o.keywords.map(fold))
  const skip = config.skip.map(fold)
  const oldest = new Date(now - config.maxAgeDays * DAY_MS).toISOString().slice(0, 10)
  const seen = new Set(known)
  return videos
    .filter((video) => {
      if (seen.has(video.id) || !video.publishedAt || video.publishedAt < oldest) return false
      const title = fold(video.title)
      if (!keywords.some((k) => title.includes(k))) return false
      if (skip.some((word) => title.includes(word))) return false
      seen.add(video.id)
      return true
    })
    .map((video) => ({ video, trap: TRAP_WORDS.test(fold(video.title)) }))
    .sort(
      (a, b) =>
        Number(b.trap) - Number(a.trap) || b.video.publishedAt!.localeCompare(a.video.publishedAt!),
    )
    .slice(0, Math.max(0, limit))
    .map(({ video }) => video)
}

/** Video id from a pasted YouTube link (or a bare id). Null for anything else. */
export function videoIdFromLink(input: string): string | null {
  const text = input.trim()
  if (isVideoId(text)) return text
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  const host = url.hostname.replace(/^(www|m)\./, '')
  const id =
    host === 'youtu.be'
      ? url.pathname.slice(1)
      : host === 'youtube.com'
        ? url.pathname === '/watch'
          ? url.searchParams.get('v')
          : url.pathname.match(/^\/(?:live|embed|shorts)\/([\w-]+)$/)?.[1]
        : null
  return isVideoId(id) ? id : null
}

/**
 * Video id in what Android's share sheet sends (`share_target` in `vite.config.ts`): YouTube puts
 * the link into `text`, sometimes after the title.
 */
export function sharedVideoId(search: string): string | null {
  const params = new URLSearchParams(search)
  for (const name of ['url', 'text', 'title']) {
    for (const word of (params.get(name) ?? '').split(/\s+/)) {
      const id = word.startsWith('https://') ? videoIdFromLink(word) : null
      if (id) return id
    }
  }
  return null
}

/** Title the workflow looks for; see `.github/workflows/video-lessons.yml`. */
export const LESSON_REQUEST_TITLE = 'Video dersi:'

/** Prefilled GitHub issue that asks for a lesson from this video. The user still has to send it. */
export function lessonRequestUrl(videoId: string): string {
  const query = new URLSearchParams({
    title: `${LESSON_REQUEST_TITLE} ${videoId}`,
    body: `https://youtu.be/${videoId}`,
  })
  return `https://github.com/Mswindler-Mert/Chess-Coach/issues/new?${query.toString()}`
}

export const BRANCH_PREFIX = 'video-ders/'

/** Branch name that carries its video ids, so later runs know what is already waiting in a PR. */
export const branchFor = (ids: readonly string[], run: string): string =>
  `${BRANCH_PREFIX}${ids.join('_')}/${run}`

/** Video ids in a list of branch names (e.g. the output of `git ls-remote --heads`). */
export function idsInBranches(text: string): Set<string> {
  const ids = new Set<string>()
  for (const [, group] of text.matchAll(/video-ders\/([\w-]+)\//g)) {
    for (let i = 0; i < group!.length; i += 12) {
      const id = group!.slice(i, i + 11)
      if (isVideoId(id)) ids.add(id)
    }
  }
  return ids
}
