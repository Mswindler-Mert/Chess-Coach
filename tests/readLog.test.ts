import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findVideos, READ_LOG, readTwice } from '../scripts/lib/curation'
import { mockFetch } from '../scripts/lib/mockFetch'
import {
  addTry,
  exhaustedReader,
  finishedIds,
  KEEP_DAYS,
  loadReadLog,
  markQuotaDay,
  MAX_TRIES,
  parseQuotaDays,
  parseReadLog,
  readToday,
  type ReadLog,
} from '../scripts/lib/readLog'
import { readCurationConfig } from '../src/core/lessons/videos'

const MOCK = 'tests/fixtures/curation'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-24T00:00:00Z')
const quiet = () => {}
const sleep = async () => {}

describe('read log', () => {
  it('finishes a video after a reading, or after too many failed tries', () => {
    let log: ReadLog = addTry({}, 'elephantAAA', true, NOW)
    log = addTry(log, 'disagreeBBB', false, NOW)
    expect(finishedIds(log)).toEqual(['elephantAAA'])
    for (let i = 1; i < MAX_TRIES; i++) log = addTry(log, 'disagreeBBB', false, NOW + i * DAY)
    expect(finishedIds(log)).toEqual(['elephantAAA', 'disagreeBBB'])
  })

  it('counts one day at a time and forgets very old videos', () => {
    const log = addTry(addTry({}, 'elephantAAA', true, NOW), 'disagreeBBB', false, NOW)
    expect(readToday(log, NOW + DAY - 1)).toBe(2)
    expect(readToday(log, NOW + DAY)).toBe(0)
    const later = addTry(log, 'inventedCCC', true, NOW + (KEEP_DAYS + 1) * DAY)
    expect(Object.keys(later)).toEqual(['inventedCCC'])
  })

  it('reads a damaged file as far as it makes sense', () => {
    const good = { day: '2026-12-24', tries: 1, done: true }
    expect(parseReadLog('not json')).toEqual({})
    expect(parseReadLog('[]')).toEqual({})
    expect(
      parseReadLog(
        JSON.stringify({ elephantAAA: good, 'not an id': good, disagreeBBB: { tries: 1 } }),
      ),
    ).toEqual({ elephantAAA: good })
    expect(
      parseQuotaDays(
        JSON.stringify({
          elephantAAA: good,
          quota: { 'reader-two': '2026-12-24', 'bad model': '2026-12-24', ok: 'not-a-day' },
        }),
      ),
    ).toEqual({ 'reader-two': '2026-12-24' })
  })

  it('tracks exhausted readers per UTC day', () => {
    const quota = markQuotaDay({}, 'reader-two', NOW)
    expect(exhaustedReader(quota, ['reader-one', 'reader-two'], NOW)).toBe('reader-two')
    expect(exhaustedReader(quota, ['reader-one', 'reader-two'], NOW + DAY)).toBeNull()
  })
})

describe('looking at the channels every day', async () => {
  const config = readCurationConfig(JSON.parse(await readFile(join(MOCK, 'config.json'), 'utf8')))
  let root: string
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'read-log-'))
  })
  afterAll(() => rm(root, { recursive: true }))

  const setup = async (calls: string[] = []) => {
    const work = await mkdtemp(join(root, 'run-'))
    return { work, config, fetch: mockFetch(MOCK, calls), log: quiet }
  }
  const asked = (calls: string[]) => calls.filter((url) => url.includes('generativelanguage'))

  it('never reads a video a second time, with or without a lesson', async () => {
    const calls: string[] = []
    const run = await setup(calls)
    expect(await findVideos({ ...run, now: NOW })).toHaveLength(3)
    await readTwice({ ...run, apiKey: 'k', sleep, clock: () => NOW })
    expect(asked(calls)).toHaveLength(6)
    const next = await findVideos({ ...run, now: NOW + DAY })
    expect(next.map((v) => v.id)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/elephantAAA|disagreeBBB|inventedCCC/)]),
    )
  })

  it('reads three videos a day at most, also over several runs', async () => {
    const run = await setup()
    const log = addTry(addTry({}, 'aaaaaaaaaaa', true, NOW), 'bbbbbbbbbbb', false, NOW)
    await writeFile(join(run.work, READ_LOG), JSON.stringify(log))
    expect(await findVideos({ ...run, now: NOW })).toHaveLength(1)
    await writeFile(join(run.work, READ_LOG), JSON.stringify(addTry(log, 'ccccccccccc', true, NOW)))
    expect(await findVideos({ ...run, now: NOW })).toEqual([])
  })

  it('leaves a video alone while its pull request is open, also when asked for it', async () => {
    const run = await setup()
    const openBranches = 'feat/x\nvideo-ders/notrapDDDDD/5'
    const link = 'https://youtu.be/notrapDDDDD'
    await expect(findVideos({ ...run, now: NOW, link, openBranches })).rejects.toThrow('waits')
    expect(await findVideos({ ...run, now: NOW, link })).toHaveLength(1)
  })

  it('does not blame a video for a used-up quota and stops before trying the rest', async () => {
    const run = await setup()
    const videos = await findVideos({ ...run, now: NOW })
    expect(videos).toHaveLength(3)
    const calls: string[] = []
    const full = (async (input: string | URL | Request) => {
      calls.push(String(input instanceof Request ? input.url : input))
      return new Response('{}', { status: 429 })
    }) as typeof fetch
    expect(await readTwice({ ...run, fetch: full, apiKey: 'k', sleep, clock: () => NOW })).toBe(0)
    // Only the first video's first reader is retried (1 + 2 retries); the other videos are skipped.
    expect(calls).toHaveLength(3)
    // Every video still gets a reads file and no tries are recorded in the read log.
    for (const video of videos) {
      const text = await readFile(join(run.work, `reads-${video.id}.json`), 'utf8')
      const saved = JSON.parse(text) as { error?: string }
      expect(saved.error).toContain('HTTP 429')
    }
    expect(await loadReadLog(join(run.work, READ_LOG))).toEqual({})
    expect(await findVideos({ ...run, now: NOW + DAY })).toHaveLength(3)
  })

  it('skips the first reader on the same day after the second hits HTTP 429', async () => {
    const run = await setup()
    const videos = await findVideos({ ...run, now: NOW })
    expect(videos).toHaveLength(3)
    const parts = [{ text: '{}' }]
    const ok = () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts } }] })
    const calls: string[] = []
    const partialQuota = (async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input)
      calls.push(url)
      if (url.includes('reader-two')) return new Response('{}', { status: 429 })
      return ok()
    }) as typeof fetch

    expect(
      await readTwice({ ...run, fetch: partialQuota, apiKey: 'k', sleep, clock: () => NOW }),
    ).toBe(0)
    // Video 1 called reader-one once and retried reader-two three times; the rest were skipped.
    expect(calls.filter((u) => u.includes('reader-one'))).toHaveLength(1)
    expect(calls.filter((u) => u.includes('reader-two'))).toHaveLength(3)
    expect(await loadReadLog(join(run.work, READ_LOG))).toEqual({})

    // Another readTwice on the same UTC day stops immediately without touching reader-one.
    calls.length = 0
    expect(
      await readTwice({ ...run, fetch: partialQuota, apiKey: 'k', sleep, clock: () => NOW }),
    ).toBe(0)
    expect(calls).toHaveLength(0)

    // Same-day channel scan also stands down; the next UTC day resumes with all 3 videos.
    expect(await findVideos({ ...run, now: NOW })).toEqual([])
    expect(await findVideos({ ...run, now: NOW + DAY })).toHaveLength(3)
  })
})
