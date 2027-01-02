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

/** A video that could not be read (busy service, timeout) gets this many chances. */
export const MAX_TRIES = 2
/** Far longer than `maxAgeDays`, after which a video is not looked at anyway. */
export const KEEP_DAYS = 400

const DAY_MS = 24 * 60 * 60 * 1000
export const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10)

const isRecord = (value: unknown): value is VideoRecord => {
  const v = value as Partial<VideoRecord> | null
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.day === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(v.day) &&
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

export async function loadReadLog(path: string): Promise<ReadLog> {
  try {
    return parseReadLog(await readFile(path, 'utf8'))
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

export const saveReadLog = (path: string, log: ReadLog): Promise<void> =>
  writeFile(path, `${JSON.stringify(log, null, 2)}\n`)

/** Videos the daily look at the channels must leave alone. */
export const finishedIds = (log: ReadLog): string[] =>
  Object.entries(log).flatMap(([id, r]) => (r.done || r.tries >= MAX_TRIES ? [id] : []))

/** Videos read on the day of `now`, whoever asked for them. */
export const readToday = (log: ReadLog, now: number): number =>
  Object.values(log).filter((record) => record.day === utcDay(now)).length
