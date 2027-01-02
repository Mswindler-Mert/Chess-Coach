import { readFile, writeFile } from 'node:fs/promises'
import { isVideoId } from '../../src/core/lessons/schema'

/**
 * What the pipeline did with each video, kept between runs in the Actions cache. Without it a video
 * that gave no lesson leaves no trace, and a daily run would read it again for two weeks.
 */
export type ReadLog = Record<string, VideoRecord>

export interface VideoRecord {
  /** "YYYY-MM-DD" (UTC) of the last try. */
  day: string
  /** Times the models were asked about it. */
  tries: number
  /** Both readings came back, so asking again would only repeat the answer. */
  done: boolean
}

/** UTC day ("YYYY-MM-DD") when each model last hit HTTP 429. */
export type QuotaDays = Record<string, string>

/** A video that could not be read (busy service, timeout) gets this many chances. */
export const MAX_TRIES = 2
/** Far longer than `maxAgeDays`, after which a video is not looked at anyway. */
export const KEEP_DAYS = 400

const DAY_MS = 24 * 60 * 60 * 1000
const QUOTA_KEY = 'quota'
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const MODEL_RE = /^[\w.-]+$/
export const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10)

const isRecord = (value: unknown): value is VideoRecord => {
  const v = value as Partial<VideoRecord> | null
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.day === 'string' &&
    DAY_RE.test(v.day) &&
    Number.isInteger(v.tries) &&
    typeof v.done === 'boolean'
  )
}

/** Entries that do not look right are dropped; a missing or broken file is an empty log. */
export function parseReadLog(text: string): ReadLog {
  let input: unknown
  try {
    input = JSON.parse(text)
  } catch {
    return {}
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {}
  return Object.fromEntries(
    Object.entries(input).flatMap(([id, value]) =>
      isVideoId(id) && isRecord(value)
        ? [[id, { day: value.day, tries: value.tries, done: value.done }]]
        : [],
    ),
  )
}

/** Models that hit HTTP 429, keyed by model name to their UTC day; invalid entries are dropped. */
export function parseQuotaDays(text: string): QuotaDays {
  let input: unknown
  try {
    input = JSON.parse(text)
  } catch {
    return {}
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {}
  const raw = (input as Record<string, unknown>)[QUOTA_KEY]
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).flatMap(([model, day]) =>
      MODEL_RE.test(model) && typeof day === 'string' && DAY_RE.test(day) ? [[model, day]] : [],
    ),
  )
}

export async function loadReadLog(path: string): Promise<ReadLog> {
  try {
    return parseReadLog(await readFile(path, 'utf8'))
  } catch {
    return {}
  }
}

export async function loadQuotaDays(path: string): Promise<QuotaDays> {
  try {
    return parseQuotaDays(await readFile(path, 'utf8'))
  } catch {
    return {}
  }
}

/** The log after one more try; entries older than `KEEP_DAYS` are dropped. */
export function addTry(log: ReadLog, id: string, done: boolean, now: number): ReadLog {
  const oldest = utcDay(now - KEEP_DAYS * DAY_MS)
  const kept = Object.entries(log).filter(([, record]) => record.day >= oldest)
  const before = log[id]
  return {
    ...Object.fromEntries(kept),
    [id]: {
      day: utcDay(now),
      tries: (before?.tries ?? 0) + 1,
      done: done || (before?.done ?? false),
    },
  }
}

/** Records a model's HTTP 429 for the UTC day of `now`, keeping only entries from that day. */
export function markQuotaDay(quota: QuotaDays, model: string, now: number): QuotaDays {
  const today = utcDay(now)
  const kept = Object.entries(quota).filter(([, day]) => day === today)
  return { ...Object.fromEntries(kept), [model]: today }
}

/** The first configured reader that already hit HTTP 429 on the UTC day of `now`, if any. */
export const exhaustedReader = (
  quota: QuotaDays,
  readers: readonly string[],
  now: number,
): string | null => {
  const today = utcDay(now)
  return readers.find((model) => quota[model] === today) ?? null
}

export const saveReadLog = (path: string, log: ReadLog, quota?: QuotaDays): Promise<void> => {
  const data = quota && Object.keys(quota).length > 0 ? { ...log, [QUOTA_KEY]: quota } : log
  return writeFile(path, `${JSON.stringify(data, null, 2)}\n`)
}

/** Videos the daily look at the channels must leave alone. */
export const finishedIds = (log: ReadLog): string[] =>
  Object.entries(log).flatMap(([id, r]) => (r.done || r.tries >= MAX_TRIES ? [id] : []))

/** Videos read on the day of `now`, whoever asked for them. */
export const readToday = (log: ReadLog, now: number): number =>
  Object.values(log).filter((record) => record.day === utcDay(now)).length
